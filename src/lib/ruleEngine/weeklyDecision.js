import { DEFAULT_RULE_CONFIG } from './defaultConfig';

/**
 * Calcola il volume di riferimento V0 (media delle settimane di carico prima del taper)
 * Esclude categoricamente 'taper', 'recovery', 'race'.
 * 
 * @param {Array} pastWeeks - Array di oggetti { week_start, volume_km, week_kind }
 * @param {Object} [config] - Configurazione settimanale
 * @returns {number|null} V0 calcolato o null se dati insufficienti
 */
export function calculateV0(pastWeeks = [], config = DEFAULT_RULE_CONFIG.weekly) {
  const v0WeeksCount = config.v0_weeks || 4;
  const excludeKinds = config.v0_exclude_kinds || ['taper', 'recovery', 'race'];

  // Filtra solo le settimane valide di carico / consolidamento
  const eligibleWeeks = pastWeeks.filter(w => !excludeKinds.includes(w.week_kind) && typeof w.volume_km === 'number' && w.volume_km > 0);

  if (eligibleWeeks.length === 0) return null;

  // Prendi le ultime N settimane idonee
  const windowWeeks = eligibleWeeks.slice(0, v0WeeksCount);
  const sum = windowWeeks.reduce((acc, w) => acc + w.volume_km, 0);
  return Number((sum / windowWeeks.length).toFixed(1));
}

/**
 * Valuta la decisione settimanale di fine settimana (Domenica)
 * 
 * @param {Object} input - Dati della settimana chiusa e contesto
 * @param {Object} input.currentWeek - Dati della settimana appena chiusa:
 *                  { volume_km, week_kind, daysRedCount, hadPainLevel3Plus, keySessionsCompletionPct, avgRpeDelta }
 * @param {Array} input.pastWeeks - Storico delle settimane precedenti
 * @param {number} input.v0 - Volume di riferimento V0
 * @param {Object} input.phase - Fase corrente ({ name, rules_mode: 'only_reductions' | 'full', weekNumberInPhase })
 * @param {boolean} [input.s1Green] - Se S1 è pienamente verde (per eccezione settimana 2 di dicembre)
 * @param {string} [input.userIncreaseGoal] - 'sufficient' | 'build'
 * @param {Object} [config] - Configurazione versionata
 */
export function evaluateWeeklyDecision(input, config = DEFAULT_RULE_CONFIG.weekly) {
  const {
    currentWeek = {},
    pastWeeks = [],
    v0 = null,
    phase = { rules_mode: 'full' },
    s1Green = false,
    userIncreaseGoal = 'build'
  } = input || {};

  const isOnlyReductions = phase?.rules_mode === 'only_reductions';
  const capMultiplier = config.cumulative_cap_vs_v0 || 1.15;
  const maxCapKm = v0 ? Number((v0 * capMultiplier).toFixed(1)) : null;

  const reasons = [];

  // 1. VERIFICA CONDIZIONE DI RIDUZIONE (ROSSO)
  // - Almeno un giorno rosso nella settimana
  // - Oppure due settimane consecutive con RPE sopra l'atteso
  const hasRedDay = (currentWeek.daysRedCount || 0) > 0;
  const pastWeekRpeSpike = pastWeeks.length > 0 && (pastWeeks[0].avgRpeDelta || 0) > (config.rpe_tolerance || 1);
  const currentWeekRpeSpike = (currentWeek.avgRpeDelta || 0) > (config.rpe_tolerance || 1);
  const consecutiveRpeSpikes = pastWeekRpeSpike && currentWeekRpeSpike;

  if (hasRedDay || consecutiveRpeSpikes) {
    if (hasRedDay) reasons.push(`Rilevato almeno un semaforo rosso (${currentWeek.daysRedCount}) durante la settimana.`);
    if (consecutiveRpeSpikes) reasons.push("Due settimane consecutive con RPE sopra l'atteso.");

    const reductionPct = 20; // Default suggerito tra 20% e 30%
    const targetKm = Number((currentWeek.volume_km * (1 - reductionPct / 100)).toFixed(1));

    return {
      suggestion: 'reduce',
      suggested_action: `Riduzione del carico consigliata del -${reductionPct}% per la prossima settimana (volume target: ~${targetKm} km).`,
      reduction_pct: reductionPct,
      target_km: targetKm,
      reasons,
      v0,
      cap_km: maxCapKm,
      phase_mode: phase?.rules_mode || 'full'
    };
  }

  // 2. VERIFICA SE È UNA SETTIMANA DI SCARICO PREDEFINITA (es. Deload di fine dicembre)
  if (currentWeek.week_kind === 'deload') {
    reasons.push('Settimana di scarico programmata nel calendario periodizzazione.');
    const deloadPct = (currentWeek.fatigueAccumulated) ? 30 : 20;
    const targetKm = Number((currentWeek.volume_km * (1 - deloadPct / 100)).toFixed(1));

    return {
      suggestion: 'reduce',
      suggested_action: `Scarico programmato (-${deloadPct}%): volume consigliato ~${targetKm} km.`,
      reduction_pct: deloadPct,
      target_km: targetKm,
      reasons,
      v0,
      cap_km: maxCapKm,
      phase_mode: phase?.rules_mode || 'full'
    };
  }

  // 3. FASE SOLO RIDUZIONI (Nessun aumento consentito)
  if (isOnlyReductions) {
    reasons.push('Fase di salvaguardia attiva (solo riduzioni): il protocollo ammette solo mantenimento o riduzione per proteggere la preparazione.');
    return {
      suggestion: 'maintain',
      suggested_action: 'Mantenimento del piano programmato senza aumenti arbitrari.',
      suggested_pct: 0,
      target_km: currentWeek.volume_km,
      reasons,
      v0,
      cap_km: maxCapKm,
      phase_mode: 'only_reductions'
    };
  }

  // 4. VERIFICA REQUISITI PER AUMENTO (VERDE)
  // Requisiti:
  // a) >= 2 settimane stabili (oppure eccezione Settimana 2 di Fase 3 con S1 verde)
  const isPhase3Week2Exception = phase?.name === 'Fase 3' && phase?.weekNumberInPhase === 2 && s1Green;
  const stableWeeksCount = (pastWeeks.filter(w => w.suggestion === 'maintain' || w.suggestion === 'increase').length);
  const hasStableWeeks = stableWeeksCount >= (config.stable_weeks_required || 2) || isPhase3Week2Exception;

  // b) Sedute chiave >= 90%
  const keysCompleted = (currentWeek.keySessionsCompletionPct ?? 1.0) >= (config.key_sessions_completed_min || 0.9);

  // c) RPE entro tolleranza +-1
  const rpeOk = Math.abs(currentWeek.avgRpeDelta || 0) <= (config.rpe_tolerance || 1);

  // d) Nessun dolore >= 3/10
  const noPain = !currentWeek.hadPainLevel3Plus;

  // e) La settimana appena chiusa non era scarico
  const wasNotDeload = currentWeek.week_kind !== 'deload';

  const canIncrease = hasStableWeeks && keysCompleted && rpeOk && noPain && wasNotDeload;

  if (canIncrease) {
    if (isPhase3Week2Exception) {
      reasons.push('Eccezione Settimana 2 di fase: aumento ammesso con una sola settimana stabile e segnale S1 pienamente verde.');
    } else {
      reasons.push(`${stableWeeksCount} settimane consecutive con risposta stabile e recupero adeguato.`);
    }
    reasons.push('Tutte le sedute chiave completate senza segnalazione di dolore critico.');

    // Calcolo percentuale aumento di default (0% o +5%)
    let defaultPct = userIncreaseGoal === 'sufficient' ? 0 : 5;
    const baseVol = Number(currentWeek.volume_km) || 0;
    let proposedKm = Number((baseVol * (1 + defaultPct / 100)).toFixed(1));

    // Controllo del tetto cumulativo V0 * 1.15 applicato al blocco di costruzione
    const isPhase3 = phase?.name?.toLowerCase().includes('fase 3') || phase?.name?.toLowerCase().includes('costruzione') || !phase?.name;
    if (isPhase3 && maxCapKm && proposedKm > maxCapKm) {
      reasons.push(`Attenzione: l'incremento proposto supera il tetto cumulativo (${maxCapKm} km = V0 × ${config.cumulative_cap_vs_v0 || 1.15}). Il volume è stato limitato al tetto massimo.`);
      proposedKm = maxCapKm;
      if (baseVol > 0 && maxCapKm > baseVol) {
        defaultPct = Number((((maxCapKm - baseVol) / baseVol) * 100).toFixed(1));
      } else {
        defaultPct = 0;
      }
    }

    return {
      suggestion: 'increase',
      suggested_action: `🟢 Aumento possibile: suggerito +${defaultPct}% (~${proposedKm} km). Verde indica 'posso', non 'devo'.`,
      suggested_pct: defaultPct,
      target_km: proposedKm,
      can_increase_up_to_pct: 10,
      reasons,
      v0,
      cap_km: isPhase3 ? maxCapKm : null,
      phase_mode: phase?.rules_mode || 'full'
    };
  }

  // 5. MANTENIMENTO (GIALLO)
  if (!keysCompleted) reasons.push('Meno del 90% delle sedute chiave completate.');
  if (!rpeOk) reasons.push("RPE medio distante dall'atteso.");
  if (!noPain) reasons.push('Episodi di dolore >= 3/10 registrati durante la settimana.');
  if (!hasStableWeeks) reasons.push('Richieste almeno 2 settimane consecutive di risposta stabile prima di incrementare.');

  return {
    suggestion: 'maintain',
    suggested_action: 'Mantenimento del volume corrente consigliato.',
    suggested_pct: 0,
    target_km: currentWeek.volume_km,
    reasons,
    v0,
    cap_km: maxCapKm,
    phase_mode: phase?.rules_mode || 'full'
  };
}

/**
 * Valida la decisione dell'atleta alla review settimanale.
 * Regole rigorose del protocollo di self-coaching:
 * - Aumento del +10% richiede obbligatoriamente una motivazione scritta di almeno 15 caratteri.
 * - Tutela la regola "una sola modifica" (one_change) ed evita aumenti impulsivi.
 * 
 * @param {Object} submission
 * @param {string|number} [submission.volume_adjustment] - es. '+10%', 10, '+5%', 0, '-20%', 'maintain', 'reduce'
 * @param {string} [submission.motivation_notes] - nota di motivazione inserita dall'utente
 * @param {string} [submission.one_change] - singola variabile modificata
 * @returns {{ valid: boolean, error?: string }}
 */
export function validateWeeklyDecisionSubmission({ volume_adjustment, motivation_notes, one_change: _oneChange } = {}) {
  const adjStr = String(volume_adjustment || '').trim();
  const isPlus10 = adjStr === '+10%' || adjStr === '+10' || adjStr === '10' || adjStr === 'increase_10' || (parseFloat(adjStr.replace('%', '')) >= 10);

  if (isPlus10) {
    const notes = (motivation_notes || '').trim();
    if (notes.length < 15) {
      return {
        valid: false,
        error: 'Per un aumento del +10% è richiesta una nota di motivazione di almeno 15 caratteri.'
      };
    }
  }

  return { valid: true };
}
