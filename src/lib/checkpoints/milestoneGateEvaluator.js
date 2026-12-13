/**
 * Valutatore Deterministico dei Milestone Checkpoint Gates (Soluzione 2)
 * Analizza i dati fisiologici al termine di ogni blocco di allenamento (ogni 3-4 settimane)
 * e genera, se necessario, una proposta di riallineamento proattiva a 1-tap.
 * 
 * Riferimento: Protocollo Scientifico Athena Coach
 */

import { QUALITY_ARCHETYPE_KEYS, QUALITY_ARCHETYPES } from '../archetypes/qualityArchetypes';

/**
 * Valuta lo stato di avanzamento al checkpoint e produce l'esito del Gate fisiologico
 * 
 * @param {object} params
 * @param {number} [params.blockNumber=1] - Numero del blocco completato (es. 1 a fine W4)
 * @param {string} [params.currentArchetype='SUB_THRESHOLD_DENSITY'] - Archetipo attualmente impostato
 * @param {object} [params.goal={}] - Obiettivo di gara (distance_m, race_date)
 * @param {Array<object>} [params.sentinelsHistory=[]] - Storico rilevazioni sentinelle A e C
 * @param {Array<object>} [params.sessionLogs=[]] - Storico delle sedute completate nelle ultime 3-4 settimane
 * @param {Array<object>} [params.dailyLogs=[]] - Storico del diario rapido (S3, S5)
 * @param {Array<object>} [params.wellnessHistory=[]] - Storico wellness HRV e RHR (S1, S2)
 * @returns {{
 *   status: 'on_track' | 'advisory' | 'adaptation_recommended',
 *   requiresAdaptation: boolean,
 *   urgency: 'none' | 'low' | 'moderate' | 'high',
 *   title: string,
 *   summaryMessage: string,
 *   metrics: {
 *     decouplingPct: number | null,
 *     rpeSpikeCount: number,
 *     painOccurrences: number,
 *     efficiencyTrend: 'improving' | 'stable' | 'declining'
 *   },
 *   proposedAdaptation: {
 *     newArchetypeId: string | null,
 *     newArchetypeName: string | null,
 *     longRunRecommendation: string | null,
 *     actionLabel: string
 *   } | null
 * }}
 */
export function evaluateMilestoneCheckpoint({
  blockNumber = 1,
  currentArchetype = QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY,
  goal = {},
  sentinelsHistory = [],
  sessionLogs = [],
  dailyLogs = [],
  wellnessHistory: _wellnessHistory = []
} = {}) {
  const isMarathon = (goal.distance_m || 0) >= 40000;
  const isHalfMarathon = (goal.distance_m || 0) >= 20000 && (goal.distance_m || 0) < 40000;
  const isLongRace = isMarathon || isHalfMarathon;

  // 1. ANALISI DECOUPLING (Deriva cardiaca nella Sentinella C - Lungo)
  let latestDecoupling = null;
  let isHillyLongRun = false;
  const sentinelCs = sentinelsHistory.filter(s => s.sentinel_tag === 'C' || s.sentinel_type === 'C' || s.type === 'lungo');
  if (sentinelCs.length > 0) {
    const latestC = sentinelCs[sentinelCs.length - 1];
    if (latestC.is_terrain_adapted || latestC.terrain_mode === 'hilly' || (latestC.elevation_gain_m != null && latestC.elevation_gain_m >= 150)) {
      isHillyLongRun = true;
    }
    if (latestC.aerobic_decoupling_pct != null) {
      latestDecoupling = Number(latestC.aerobic_decoupling_pct);
    } else if (latestC.decoupling_pct != null) {
      latestDecoupling = Number(latestC.decoupling_pct);
    }
  }

  // Soglia di deriva cardiaca fisiologica: 7% su asfalto piatto, 10% se il percorso era collinare/ondulato
  const decouplingThreshold = isHillyLongRun ? 10.0 : 7.0;

  // 2. ANALISI RPE DRIFT (S4 nelle sessioni completate)
  let rpeSpikeCount = 0;
  sessionLogs.forEach(s => {
    if (s.rpe != null && s.expected_rpe != null) {
      if (Number(s.rpe) - Number(s.expected_rpe) >= 2) {
        rpeSpikeCount++;
      }
    }
  });

  // 3. ANALISI DOLORE E FASTIDI (S5 nel diario)
  let painOccurrences = 0;
  let maxPainScore = 0;
  dailyLogs.forEach(d => {
    if (d.s5_active || (d.pain_level != null && d.pain_level >= 3) || (d.pain_score != null && d.pain_score >= 3)) {
      painOccurrences++;
      const p = Number(d.pain_level || d.pain_score || 0);
      if (p > maxPainScore) maxPainScore = p;
    }
  });

  // 4. TREND EFFICIENZA AEROBICA (Sentinella A)
  let efficiencyTrend = 'stable';
  const sentinelAs = sentinelsHistory.filter(s => s.sentinel_tag === 'A' || s.sentinel_type === 'A' || s.type === 'facile');
  if (sentinelAs.length >= 2) {
    const prev = Number(sentinelAs[sentinelAs.length - 2].aerobic_efficiency || sentinelAs[sentinelAs.length - 2].ef || 0);
    const curr = Number(sentinelAs[sentinelAs.length - 1].aerobic_efficiency || sentinelAs[sentinelAs.length - 1].ef || 0);
    if (curr > prev * 1.02) efficiencyTrend = 'improving';
    else if (curr < prev * 0.98) efficiencyTrend = 'declining';
  }

  // =========================================================================
  // VALUTAZIONE DEL GATE E GENERAZIONE DELLA PROPOSTA DI ADATTAMENTO
  // =========================================================================

  // SCENARIO 1: POLARIZED_HIIT CON DERIVA CARDIACA ELEVATA O RPE SPIKE IN GARA LUNGA
  if (
    currentArchetype === QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT &&
    isLongRace &&
    ((latestDecoupling !== null && latestDecoupling >= decouplingThreshold) || rpeSpikeCount >= 2)
  ) {
    const decouplingStr = latestDecoupling !== null ? `${latestDecoupling.toFixed(1)}%` : 'elevata';
    return {
      status: 'adaptation_recommended',
      requiresAdaptation: true,
      urgency: 'high',
      title: `Checkpoint Blocco ${blockNumber}: Consigliata Transizione Metodologica`,
      summaryMessage: `Nei lunghi domenicali è stata rilevata una deriva cardiaca del ${decouplingStr} e uno sforzo RPE superiore al previsto${isHillyLongRun ? ' (valutato con tolleranza per dislivello collinare)' : ''}. Il metodo Polarizzato puro sta limitando la tua tenuta a ritmo gara. Ti consigliamo di passare a Sub-Soglia Controllata per stabilizzare il consumo lipidico.`,
      metrics: {
        decouplingPct: latestDecoupling,
        isHillyLongRun,
        decouplingThresholdUsed: decouplingThreshold,
        rpeSpikeCount,
        painOccurrences,
        efficiencyTrend
      },
      proposedAdaptation: {
        newArchetypeId: QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY,
        newArchetypeName: QUALITY_ARCHETYPES[QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY].shortName,
        longRunRecommendation: "Inserire gli ultimi 6-8 km dei lunghi in progressione verso il ritmo maratona.",
        actionLabel: "Adatta Piano a Sub-Soglia (Consigliato)"
      }
    };
  }

  // SCENARIO 2: DOLORE MUSCOLO-SCHELETRICO (S5) ATTIVO O RIPETUTO
  if (painOccurrences >= 2 || maxPainScore >= 3) {
    if (currentArchetype !== QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY) {
      return {
        status: 'adaptation_recommended',
        requiresAdaptation: true,
        urgency: 'high',
        title: `Checkpoint Blocco ${blockNumber}: Protezione Articolare Necessaria`,
        summaryMessage: `Nelle ultime 3 settimane hai registrato ${painOccurrences} segnalazioni di dolore muscolo-scheletrico (picco ${maxPainScore}/10). Le sedute attuali ad alto impatto rischiano di trasformare il fastidio in infortunio. Ti proponiamo di passare a Sub-Soglia per dimezzare l'impatto articolare.`,
        metrics: {
          decouplingPct: latestDecoupling,
          isHillyLongRun,
          decouplingThresholdUsed: decouplingThreshold,
          rpeSpikeCount,
          painOccurrences,
          efficiencyTrend
        },
        proposedAdaptation: {
          newArchetypeId: QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY,
          newArchetypeName: QUALITY_ARCHETYPES[QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY].shortName,
          longRunRecommendation: "Mantenere i lunghi a ritmo Z2 confortevole senza cambi di ritmo aggressivi.",
          actionLabel: "Proteggi Articolazioni: Passa a Sub-Soglia"
        }
      };
    }
  }

  // SCENARIO 3: METODO CLASSICO CON AFFATICAMENTO PROGRESSIVO (RPE DRIFT >= 3)
  if (currentArchetype === QUALITY_ARCHETYPE_KEYS.CLASSIC_CRITICAL_PACE && rpeSpikeCount >= 3) {
    return {
      status: 'advisory',
      requiresAdaptation: true,
      urgency: 'moderate',
      title: `Checkpoint Blocco ${blockNumber}: Affaticamento Cumulativo nei Medi`,
      summaryMessage: `Le sedute di medio continuativo e ripetute lunghe hanno generato uno sforzo RPE superiore al target in ${rpeSpikeCount} uscite. Per prevenire un sovraccarico, consigliamo di alternare il lavoro continuo con frazioni controllate a recupero breve.`,
      metrics: {
        decouplingPct: latestDecoupling,
        isHillyLongRun,
        decouplingThresholdUsed: decouplingThreshold,
        rpeSpikeCount,
        painOccurrences,
        efficiencyTrend
      },
      proposedAdaptation: {
        newArchetypeId: QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY,
        newArchetypeName: QUALITY_ARCHETYPES[QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY].shortName,
        longRunRecommendation: "Alleggerire il blocco a ritmo gara nel prossimo lungo da 16 a 10 km.",
        actionLabel: "Adotta Frazioni Controllate"
      }
    };
  }

  // SCENARIO 4: TUTTO OTTIMALE (ON TRACK)
  return {
    status: 'on_track',
    requiresAdaptation: false,
    urgency: 'none',
    title: `Checkpoint Blocco ${blockNumber}: Fisiologia Perfettamente Allineata`,
    summaryMessage: `I dati confermano un'eccellente risposta: l'efficienza aerobica è ${efficiencyTrend === 'improving' ? 'in crescita' : 'stabile'}, la deriva cardiaca nel lungo è sotto controllo e non si rilevano sovraccarichi. Puoi procedere al blocco successivo mantenendo la configurazione attuale.`,
    metrics: {
      decouplingPct: latestDecoupling,
      isHillyLongRun,
      decouplingThresholdUsed: decouplingThreshold,
      rpeSpikeCount,
      painOccurrences,
      efficiencyTrend
    },
    proposedAdaptation: null
  };
}
