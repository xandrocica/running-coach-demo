import { formatPace } from '../formatters';
import { getLocalDateStr } from '../dateUtils';

/**
 * Algoritmo di Valutazione Fattibilità Obiettivo a Breve Termine
 * Protocollo Scientifico di Self-Coaching (Volume, Ritmo, Settimane di Preparazione)
 */

/**
 * Calcola la soglia minima e consigliata di volume settimanale V0 in km per distanza
 * @param {number} distanceKm 
 * @returns {{ minV0: number, recommendedV0: number, recommendedLongKm: number }}
 */
export function getVolumeRequirements(distanceKm) {
  if (distanceKm <= 5.5) {
    return { minV0: 15, recommendedV0: 20, recommendedLongKm: 7 };
  }
  if (distanceKm <= 12) {
    return { minV0: 25, recommendedV0: 30, recommendedLongKm: 10 };
  }
  if (distanceKm <= 23) {
    return { minV0: 35, recommendedV0: 42, recommendedLongKm: 16 };
  }
  // Maratona o distanze superiori
  return { minV0: 55, recommendedV0: 65, recommendedLongKm: 28 };
}

/**
 * Formatta secondi al km in stringa mm:ss
 * @param {number} sec 
 * @returns {string}
 */
function formatSecPace(sec) {
  return formatPace(Number(sec));
}

/**
 * Formatta tempo totale in hh:mm:ss o mm:ss
 * @param {number} totalSec 
 * @returns {string}
 */
function formatTotalTime(totalSec) {
  if (!totalSec || isNaN(totalSec)) return '--:--';
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = Math.round(totalSec % 60);
  if (h > 0) {
    return `${h}h ${m < 10 ? '0' : ''}${m}m ${s < 10 ? '0' : ''}${s}s`;
  }
  return `${m}m ${s < 10 ? '0' : ''}${s}s`;
}

/**
 * Valuta la fattibilità fisiologica e temporale di un obiettivo di gara.
 * È un algoritmo consultivo e NON BLOCCANTE: non impedisce il salvataggio ma fornisce
 * evidenze trasparenti, semaforo ('safe' | 'warning' | 'alert') e suggerimenti di adattamento.
 * 
 * @param {object} params
 * @param {string} params.targetDate - Data della gara 'YYYY-MM-DD'
 * @param {number} params.distanceKm - Distanza target in km (es. 10 o 21.1)
 * @param {number} [params.targetTimeSec] - Tempo obiettivo in secondi
 * @param {number} [params.currentV0] - Volume medio settimanale di base (km/settimana)
 * @param {number} [params.currentPace] - Passo medio attuale o di riferimento (s/km)
 * @param {number} [params.recentLongestKm] - Lungo più lungo corso nelle ultime 4-6 settimane
 * @param {string} [params.currentDate] - Data odierna di riferimento (default: oggi)
 * 
 * @returns {{
 *   isFeasible: boolean,
 *   level: 'safe' | 'warning' | 'alert',
 *   score: number,
 *   title: string,
 *   weeksAvailable: number,
 *   reasons: string[],
 *   recommendations: string[],
 *   suggestedAdjustments: Array<{ type: string, label: string, value: any, description: string }>
 * }}
 */
export function evaluateGoalFeasibility(params = {}, maybeCurrentV0 = null) {
  const reasons = [];
  const recommendations = [];
  const suggestedAdjustments = [];

  const targetDate = params.targetDate || params.race_date;
  const dist = Number(params.distanceKm != null ? params.distanceKm : (params.distance_m ? params.distance_m / 1000 : 10)) || 10;
  const targetTimeSec = params.targetTimeSec != null 
    ? params.targetTimeSec 
    : (params.target_time_s != null 
        ? params.target_time_s 
        : (params.target_time_min ? Number(params.target_time_min) * 60 + Number(params.target_time_sec || 0) : null));
  const v0 = Number(params.currentV0 != null ? params.currentV0 : (maybeCurrentV0 != null ? maybeCurrentV0 : (params.currentWeeklyVolumeKm || 0))) || 0;
  const currentPace = params.currentPace;
  const longest = Number(params.recentLongestKm) || 0;
  const currentDate = params.currentDate || getLocalDateStr();

  if (!targetDate) {
    return {
      isFeasible: true,
      level: 'safe',
      score: 100,
      title: 'Obiettivo',
      message: 'Data dell\'evento non impostata.',
      weeksAvailable: 12,
      reasons: [],
      recommendations: [],
      suggestedAdjustments: [],
      isBlocking: false
    };
  }

  // 1. Calcolo settimane disponibili
  const tDate = new Date(targetDate);
  const cDate = new Date(currentDate);
  const diffTime = tDate.getTime() - cDate.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  const weeksAvailable = Math.max(0, Number((diffDays / 7).toFixed(1)));

  // Target Pace
  const targetPace = targetTimeSec && dist > 0 ? Math.round(targetTimeSec / dist) : null;
  const paceGap = (currentPace && targetPace) ? (currentPace - targetPace) : 0;

  let score = 100;
  const requirements = getVolumeRequirements(dist);

  // ----------------------------------------------------
  // REGOLE TEMPORALI (Settimane disponibili)
  // Standard minimo raccomandato dal protocollo: 8 settimane
  // ----------------------------------------------------
  if (weeksAvailable < 4) {
    const isPaceAligned = paceGap <= 5;
    const isVolumeAligned = v0 >= requirements.recommendedV0;

    if (isPaceAligned && isVolumeAligned && longest >= requirements.recommendedLongKm) {
      score -= 20;
      reasons.push(`Finestra ultra-breve (${weeksAvailable} sett.), ma volume e passo sono già allineati alla distanza.`);
      recommendations.push(`Focalizzati sulla rifinitura e scarico (tapering), evitando sovraccarichi improvvisi.`);
    } else {
      score -= 50;
      reasons.push(`Tempo residuo critico: meno di 4 settimane (${weeksAvailable} sett.) non consentono adattamenti fisiologici strutturali.`);
      recommendations.push(`Sconsigliata la preparazione specifica aggressiva: considera di posticipare l'obiettivo di almeno 4-6 settimane o correre a ritmo conservativo.`);
    }
  } else if (weeksAvailable < 6) {
    if (dist >= 20) {
      score -= 35;
      reasons.push(`Finestra breve per mezza/maratona (${weeksAvailable} sett.): rischio elevato di sovraccarico o infortunio nei lunghi.`);
      recommendations.push(`Priorità assoluta a completare i lunghi chiave in Z2 senza forzare i ritmi di gara.`);
    } else {
      score -= 20;
      reasons.push(`Finestra di sole ${weeksAvailable} settimane (standard minimo consigliato: 8 settimane).`);
      recommendations.push(`Mantieni la progressione del volume molto graduale (max +5-10% a settimana).`);
    }
  } else if (weeksAvailable < 8) {
    score -= 10;
    reasons.push(`Tempo disponibile moderatamente compatto (${weeksAvailable} sett. rispetto alle 8 settimane ideali).`);
    recommendations.push(`Consolida subito la routine settimanale per sfruttare ogni microciclo utile.`);
  }

  // ----------------------------------------------------
  // REGOLE DI VOLUME (Volume readiness V0)
  // ----------------------------------------------------
  if (v0 < requirements.minV0) {
    score -= 25;
    reasons.push(`Volume attuale (${v0} km/sett.) inferiore al minimo raccomandato per i ${dist}k (${requirements.minV0} km/sett.).`);
    recommendations.push(`Costruisci prioritariamente volume aerobico a bassa intensità (Z2) prima di inserire sedute di qualità intensa.`);
  } else if (v0 < requirements.recommendedV0) {
    score -= 10;
    reasons.push(`Volume attuale (${v0} km/sett.) adeguato al minimo ma inferiore al volume ottimale (${requirements.recommendedV0} km/sett.).`);
  }

  // ----------------------------------------------------
  // REGOLE SUL LUNGO RECENTE (Endurance readiness)
  // ----------------------------------------------------
  if (longest > 0 && longest < requirements.recommendedLongKm * 0.75) {
    score -= 15;
    reasons.push(`Lungo recente più lungo (${longest} km) sensibilmente inferiore alla distanza di sicurezza raccomandata (${requirements.recommendedLongKm} km).`);
    recommendations.push(`Programma incrementi graduali del lungo della domenica (non oltre +2-3 km a seduta).`);
  }

  // ----------------------------------------------------
  // REGOLE SUL GAP DI RITMO (Pace gap)
  // ----------------------------------------------------
  if (targetPace && currentPace) {
    if (paceGap > 35) {
      score -= 30;
      reasons.push(`Gap di passo molto elevato: il target (${formatSecPace(targetPace)}/km) è più veloce di ${paceGap}s/km rispetto al tuo passo attuale (${formatSecPace(currentPace)}/km).`);
      recommendations.push(`Ricalibra il target time su un ritmo più vicino alla tua soglia attuale per prevenire crolli metabolici in gara.`);
    } else if (paceGap > 20) {
      if (weeksAvailable < 8) {
        score -= 20;
        reasons.push(`Gap di ritmo sensibile (+${paceGap}s/km) con solo ${weeksAvailable} settimane a disposizione.`);
      } else {
        score -= 10;
        reasons.push(`Gap di ritmo di ${paceGap}s/km: richiede un ciclo di qualità specifico ben strutturato.`);
      }
    } else if (paceGap < -10) {
      // Target più prudente del passo attuale
      reasons.push(`Target cronometrico conservativo: il passo previsto (${formatSecPace(targetPace)}/km) è ampiamente alla tua portata.`);
    }
  }

  // Normalizzazione punteggio
  score = Math.max(10, Math.min(100, Math.round(score)));

  // Determinazione del livello semaforico
  let level = 'safe';
  let title = 'Obiettivo Realistico e Sostenibile';

  if (score < 50 || (weeksAvailable < 4 && paceGap > 20) || (weeksAvailable < 6 && dist >= 20 && v0 < requirements.minV0)) {
    level = 'alert';
    title = 'Rischio Elevato: Preparazione o Tempi Ristretti';
  } else if (score < 75 || weeksAvailable < 8 || v0 < requirements.recommendedV0 || paceGap > 15) {
    level = 'warning';
    title = 'Attenzione: Richiede Disciplina e Cautela';
  }

  const isFeasible = level !== 'alert';

  // ----------------------------------------------------
  // PROPOSTE DI ADATTAMENTO SUGGERITE (Non bloccanti)
  // ----------------------------------------------------
  // 1. Suggerimento data alternativa (+4 o +6 settimane)
  if (weeksAvailable < 8) {
    const idealWeeks = dist >= 20 ? 12 : 8;
    const additionalWeeks = Math.max(2, Math.ceil(idealWeeks - weeksAvailable));
    const targetDtObj = new Date(targetDate);
    targetDtObj.setDate(targetDtObj.getDate() + additionalWeeks * 7);
    const suggestedDate = getLocalDateStr(targetDtObj);

    suggestedAdjustments.push({
      type: 'date',
      label: `Posticipa a ${suggestedDate}`,
      value: suggestedDate,
      description: `Aggiunge ${additionalWeeks} settimane per consentire una periodizzazione completa con taper regolare.`
    });
  }

  // 2. Suggerimento tempo realistico se c'è un gap elevato
  if (targetPace && currentPace && paceGap > 15) {
    // Proponi un ritmo intermedio: miglioramento di max 10 s/km rispetto al passo attuale
    const realisticPaceSec = Math.max(targetPace, currentPace - 10);
    const realisticTargetSec = Math.round(realisticPaceSec * dist);

    suggestedAdjustments.push({
      type: 'time',
      label: `Target prudente: ${formatTotalTime(realisticTargetSec)} (${formatSecPace(realisticPaceSec)}/km)`,
      value: realisticTargetSec,
      description: `Riduce il rischio di crisi aerobica limitando il differenziale di passo a -10s/km.`
    });
  }

  // 3. Suggerimento volume minimo da raggiungere
  if (v0 < requirements.recommendedV0) {
    suggestedAdjustments.push({
      type: 'volume',
      label: `Target Volume: ${requirements.recommendedV0} km/sett.`,
      value: requirements.recommendedV0,
      description: `Volume settimanale consigliato per arrivare alla partenza con riserve energetiche adeguate.`
    });
  }

  return {
    isFeasible,
    level,
    score,
    title,
    message: reasons[0] || 'Verifica la congruenza del piano con il tuo volume attuale.',
    weeksAvailable,
    reasons,
    recommendations,
    suggestedAdjustments,
    isBlocking: false
  };
}

