import { DEFAULT_PROTOCOL_TEMPLATE_V1 } from './defaultTemplate';

/**
 * Calcola l'esponente di fatica di Riegel parametrizzato sul volume consolidato V0 dell'atleta.
 * Sostituisce l'esponente fisso 1.06 per riflettere la reale capacità di tenuta aerobica:
 * - V0 < 35 km: fatigueFactor = 1.10 (deperimento aerobico più rapido)
 * - V0 in [35, 55] km: fatigueFactor = 1.07 (intermedio)
 * - V0 > 55 km: fatigueFactor = 1.06 (alta efficienza lipidica/aerobica)
 * 
 * @param {number|null} v0Km - Volume consolidato settimanale in km
 * @returns {number} Esponente k
 */
export function getParametricRiegelExponent(v0Km = null) {
  if (v0Km == null || isNaN(v0Km)) {
    return 1.07;
  }
  const v = Number(v0Km);
  if (v < 35) return 1.10;
  if (v <= 55) return 1.07;
  return 1.06;
}

/**
 * Calcola il tempo equivalente tra due distanze usando la formula di Riegel
 * T2 = T1 * (D2 / D1)^k
 * 
 * Se k non è esplicitato ma viene fornito v0Km (o kOrOptions), k viene calcolato
 * parametricamente tramite getParametricRiegelExponent(v0Km).
 * 
 * Include inoltre un cap di sicurezza per prevenire proiezioni irrealistiche
 * quando la distanza target raddoppia o più (ratio >= 2.0) in atleti con base volumetrica ridotta (V0 < 35 km).
 * 
 * @param {number} refTimeS - Tempo di riferimento in secondi
 * @param {number} refDistM - Distanza di riferimento in metri
 * @param {number} targetDistM - Distanza target in metri
 * @param {number|object} [kOrOptions=null] - Esponente esplicito oppure oggetto { k, v0Km }
 * @param {number} [maybeV0Km=null] - Volume consolidato V0 in km (se kOrOptions non è un oggetto)
 * @returns {number} Tempo equivalente stimato in secondi (arrotondato)
 */
export function equivalentTime(refTimeS, refDistM, targetDistM, kOrOptions = null, maybeV0Km = null) {
  if (!refTimeS || !refDistM || !targetDistM || refDistM <= 0 || targetDistM <= 0) {
    return 0;
  }

  let k = null;
  let v0Km = maybeV0Km;

  if (typeof kOrOptions === 'object' && kOrOptions !== null) {
    k = kOrOptions.k ?? null;
    v0Km = kOrOptions.v0Km ?? maybeV0Km;
  } else if (typeof kOrOptions === 'number') {
    k = kOrOptions;
  }

  // Risoluzione esponente: se k non è esplicito numericamente, calcola da V0
  if (k === null || k === undefined) {
    k = v0Km != null ? getParametricRiegelExponent(v0Km) : 1.06;
  }

  const ratio = targetDistM / refDistM;
  let timeS = refTimeS * Math.pow(ratio, k);

  // Cap di sicurezza fisiologico per evitare proiezioni illusorie su atleti a basso volume:
  // Se la distanza target è almeno il doppio del riferimento (es. 10k -> Mezza o Mezza -> Maratona)
  // e l'atleta non possiede un volume di base adeguato (V0 < 35 km), la deplezione precoce
  // del glicogeno impone un ricarico prudenziale minimo del +5%
  if (ratio >= 2.0 && v0Km != null && Number(v0Km) < 35) {
    timeS = timeS * 1.05;
  }

  return Math.round(timeS);
}

/**
 * Classifica una previsione cronometrica rispetto al risultato effettivo
 * H1: Previsione troppo ottimista (risultato effettivo peggiore di oltre il bandPct)
 * H2: Previsione sostanzialmente corretta (entro +/- bandPct)
 * H3: Previsione conservativa (risultato effettivo migliore di oltre il bandPct)
 * 
 * @param {number} predictedS - Tempo previsto in secondi
 * @param {number} actualS - Tempo effettivo realizzato in secondi
 * @param {number} [bandPct=2.0] - Tolleranza percentuale (default 2%)
 * @returns {'H1'|'H2'|'H3'}
 */
export function classifyPrediction(predictedS, actualS, bandPct = 2.0) {
  if (!predictedS || !actualS || predictedS <= 0 || actualS <= 0) {
    return 'H2';
  }

  // Delta percentuale: (actual - predicted) / predicted * 100
  // Se actual > predicted (più lento) -> delta > 0
  const deltaPct = ((actualS - predictedS) / predictedS) * 100;

  if (deltaPct > bandPct) {
    return 'H1'; // Troppo ottimista: hai corso più lento di oltre il 2%
  } else if (deltaPct < -bandPct) {
    return 'H3'; // Conservativa: hai corso più veloce di oltre il 2%
  } else {
    return 'H2'; // Corretta: entro +/- bandPct
  }
}

/**
 * Calcola l'errore percentuale tra tempo previsto e tempo effettivo
 * @param {number} predictedS 
 * @param {number} actualS 
 * @returns {number} Errore percentuale arrotondato a 1 decimale
 */
export function calculatePredictionErrorPct(predictedS, actualS) {
  if (!predictedS || !actualS) return 0;
  return Number((((actualS - predictedS) / predictedS) * 100).toFixed(1));
}

/**
 * Esegue la verifica di fattibilità di un obiettivo (feasibility_check)
 * Senza prescrivere nulla, calcola:
 * - Passo obiettivo (min/km);
 * - Confronto con risultati passati (Riegel), test 30' e stime Pacer/Runalyze;
 * - Classificazione: 'coerente' | 'ambizioso' | 'molto ambizioso'.
 * 
 * @param {object} goal - Oggetto goal con distance_m, target_time_s, race_date
 * @param {Array} references - Risultati passati (race_results)
 * @param {Array} tests - Test 30' svolti
 * @param {object} [template] - Template del protocollo
 * @returns {{ classification: string, targetPaceS: number, sources: object, warnings: string[] }}
 */
export function feasibilityCheck(goal, references = [], tests = [], template = DEFAULT_PROTOCOL_TEMPLATE_V1, athleteV0Km = null) {
  if (!goal || !goal.distance_m || !goal.target_time_s) {
    return {
      classification: 'non_valutabile',
      targetPaceS: 0,
      sources: {},
      warnings: ['Tempo target o distanza del goal non definiti.']
    };
  }

  const v0 = athleteV0Km != null ? athleteV0Km : (goal.v0Km || goal.currentV0 || null);
  const k = template.riegel_exponent_k != null 
    ? template.riegel_exponent_k 
    : (v0 != null ? getParametricRiegelExponent(v0) : 1.06);
  const targetKm = goal.distance_m / 1000;
  const targetPaceS = Math.round(goal.target_time_s / targetKm);

  const sources = {};
  const warnings = [];

  // 1. Stima da risultato passato più rilevante (Riegel con esponente parametrico)
  if (references && references.length > 0) {
    const sortedRefs = [...references].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const latestRef = sortedRefs[0];
    if (latestRef.official_time_s && latestRef.distance_m) {
      const riegelEstimateS = equivalentTime(latestRef.official_time_s, latestRef.distance_m, goal.distance_m, k, v0);
      sources.riegel_from_reference = {
        ref_name: latestRef.notes || 'Gara precedente',
        ref_date: latestRef.date,
        ref_time_s: latestRef.official_time_s,
        estimated_target_time_s: riegelEstimateS,
        estimated_pace_s: Math.round(riegelEstimateS / targetKm),
        delta_pct: Number((((goal.target_time_s - riegelEstimateS) / riegelEstimateS) * 100).toFixed(1)),
        riegel_k_used: k
      };
    }
  }

  // 2. Stima da ultimo Test 30' se disponibile
  if (tests && tests.length > 0) {
    const latestTest = tests[0];
    if (latestTest.avg_pace_s_km) {
      sources.internal_test = {
        test_pace_s: latestTest.avg_pace_s_km,
        date: latestTest.date
      };
    }
  }

  // 3. Classificazione indicativa
  let classification = 'coerente';
  if (sources.riegel_from_reference) {
    const delta = sources.riegel_from_reference.delta_pct;
    // Se il target_time è notevolmente più veloce di Riegel (delta < -5%) -> molto ambizioso
    if (delta <= -7.0) {
      classification = 'molto_ambizioso';
      warnings.push(`Il target è più veloce del ${Math.abs(delta)}% rispetto all'equivalente teorico della gara di riferimento.`);
    } else if (delta < -2.0) {
      classification = 'ambizioso';
      warnings.push(`Il target richiede un miglioramento stimato del ${Math.abs(delta)}% rispetto all'ultimo riferimento.`);
    } else {
      classification = 'coerente';
    }
  } else {
    warnings.push('Nessuna gara di riferimento recente per calcolare la stima Riegel.');
  }

  return {
    classification,
    targetPaceS,
    targetTimeS: goal.target_time_s,
    distanceM: goal.distance_m,
    sources,
    warnings
  };
}


