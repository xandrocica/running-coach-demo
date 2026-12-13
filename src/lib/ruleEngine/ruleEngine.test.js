import { describe, it, expect } from 'vitest';
import {
  evaluateDailyDecision,
  evaluateWeeklyDecision,
  validateWeeklyDecisionSubmission,
  calculateV0,
  DEFAULT_RULE_CONFIG,
  evaluateS1
} from './index';

describe('Motore di Regole - Protocollo Self-Coaching (15 Scenari Obbligatori)', () => {

  // Scenario 1: HRV bassa per 3 notti, RHR normale, sensazioni normali, RPE normale -> 🟢 (annotato)
  it('Scenario 1: HRV bassa per 3 notti con altri parametri normali produce 🟢 (annotato)', () => {
    const wellnessHistory = [
      { date: '2026-10-06', hrv_status_label: 'non equilibrato', rhr: 55 },
      { date: '2026-10-05', hrv_status_label: 'basso', rhr: 54 },
      { date: '2026-10-04', hrv_status_label: 'non equilibrato', rhr: 55 },
      ...Array.from({ length: 25 }, (_, i) => ({ date: `2026-09-${25 - i}`, hrv_status_label: 'equilibrato', rhr: 55 }))
    ];
    const dailyLogs = [
      { date: '2026-10-06', sleep_q: 4, legs: 4, energy: 4, pain_level: 0 },
      { date: '2026-10-05', sleep_q: 4, legs: 4, energy: 4, pain_level: 0 }
    ];
    const sessionLogs = [
      { date: '2026-10-05', session_type: 'facile', rpe: 4, expected_rpe: 4, completed: true }
    ];

    const result = evaluateDailyDecision({ wellnessHistory, dailyLogs, sessionLogs });
    expect(result.suggested_color).toBe('green');
    expect(result.signals.s1.active).toBe(true);
    expect(result.warmup_check_required).toBe(true);
    expect(result.suggested_action).toContain('VERDE ANNOTATO');
  });

  // Scenario 2: Solo S3 attivo -> 🟡
  it('Scenario 2: Solo S3 attivo produce 🟡', () => {
    const dailyLogs = [
      { date: '2026-10-06', sleep_q: 2, legs: 2, energy: 3, pain_level: 0 }, // 2 item <= 2
      { date: '2026-10-05', sleep_q: 1, legs: 2, energy: 4, pain_level: 0 }  // 2 item <= 2
    ];
    const wellnessHistory = [
      { date: '2026-10-06', hrv_status_label: 'equilibrato', rhr: 55 },
      { date: '2026-10-05', hrv_status_label: 'equilibrato', rhr: 55 },
      { date: '2026-10-04', hrv_status_label: 'equilibrato', rhr: 55 }
    ];

    const result = evaluateDailyDecision({ dailyLogs, wellnessHistory });
    expect(result.suggested_color).toBe('yellow');
    expect(result.signals.s3.active).toBe(true);
    expect(result.warmup_check_required).toBe(true);
  });

  // Scenario 3: S1+S2+S3 attivi, S4 assente -> 🟡, qualità condizionata al riscaldamento
  it('Scenario 3: S1+S2+S3 attivi senza S4 produce 🟡 (qualità condizionata)', () => {
    const wellnessHistory = [
      { date: '2026-10-06', hrv_status_label: 'basso', rhr: 65 },
      { date: '2026-10-05', hrv_status_label: 'basso', rhr: 66 },
      { date: '2026-10-04', hrv_status_label: 'basso', rhr: 64 },
      ...Array.from({ length: 25 }, (_, i) => ({ date: `2026-09-${25 - i}`, hrv_status_label: 'equilibrato', rhr: 55 }))
    ];
    const dailyLogs = [
      { date: '2026-10-06', sleep_q: 2, legs: 2, energy: 2, pain_level: 0 },
      { date: '2026-10-05', sleep_q: 2, legs: 2, energy: 2, pain_level: 0 }
    ];

    const result = evaluateDailyDecision({ wellnessHistory, dailyLogs });
    expect(result.suggested_color).toBe('yellow');
    expect(result.signals.s1.active).toBe(true);
    expect(result.signals.s2.active).toBe(true);
    expect(result.signals.s3.active).toBe(true);
    expect(result.signals.s4.active).toBe(false);
    expect(result.warmup_check_required).toBe(true);
  });

  // Scenario 4: S4 attivo da solo (RPE +2 per 2 sedute consecutive) -> 🔴
  it('Scenario 4: S4 attivo da solo (RPE +2 per 2 sedute consecutive) produce 🔴', () => {
    const sessionLogs = [
      { date: '2026-10-06', session_type: 'facile', rpe: 6, expected_rpe: 4, completed: true },
      { date: '2026-10-04', session_type: 'soglia', rpe: 9, expected_rpe: 7, completed: true }
    ];
    const result = evaluateDailyDecision({ sessionLogs });
    expect(result.suggested_color).toBe('red');
    expect(result.signals.s4.active).toBe(true);
  });

  // Scenario 5: S4 per "seduta chiave non completata per fatica" -> 🔴
  it('Scenario 5: Seduta chiave interrotta per fatica produce 🔴', () => {
    const sessionLogs = [
      { date: '2026-10-06', session_type: 'soglia', is_key_session: true, completed: false, fatigue_reason: true, rpe: 9 }
    ];
    const result = evaluateDailyDecision({ sessionLogs });
    expect(result.suggested_color).toBe('red');
    expect(result.signals.s4.active).toBe(true);
    expect(result.signals.s4.trigger_type).toBe('key_session_fatigue');
  });

  // Scenario 6: Dolore 3/10 per 2 giorni -> ⚠️ override, anche con tutto il resto verde
  it('Scenario 6: Dolore 3/10 per 2 giorni consecutivi scatena ⚠️ override dolore', () => {
    const dailyLogs = [
      { date: '2026-10-06', pain_level: 3, pain_zone: 'tendine d Achille', sleep_q: 5, legs: 5, energy: 5 },
      { date: '2026-10-05', pain_level: 3, pain_zone: 'tendine d Achille', sleep_q: 5, legs: 5, energy: 5 }
    ];
    const result = evaluateDailyDecision({ dailyLogs });
    expect(result.suggested_color).toBe('override_pain');
    expect(result.signals.s5.active).toBe(true);
    expect(result.suggested_action).toContain('OVERRIDE DOLORE');
  });

  // Scenario 7: Dolore 5/10 -> ⛔ stop assoluto
  it('Scenario 7: Dolore 5/10 scatena ⛔ stop immediato', () => {
    const dailyLogs = [
      { date: '2026-10-06', pain_level: 5, pain_zone: 'fascia plantare', pain_alters_gait: true }
    ];
    const result = evaluateDailyDecision({ dailyLogs });
    expect(result.suggested_color).toBe('stop_pain');
    expect(result.signals.s5.severity).toBe('stop');
    expect(result.suggested_action).toContain('STOP ASSOLUTO');
  });

  // Scenario 8: Fase 1 con 🔴: azione = semplificare la prossima seduta chiave, nessun aumento
  it('Scenario 8: In Fase 1 con semaforo 🔴 suggerisce semplificazione seduta chiave', () => {
    const sessionLogs = [
      { date: '2026-10-06', session_type: 'soglia', is_key_session: true, completed: false, fatigue_reason: true }
    ];
    const phase = { name: 'Fase 1', rules_mode: 'only_reductions' };

    const result = evaluateDailyDecision({ sessionLogs, phase });
    expect(result.suggested_color).toBe('red');
    expect(result.suggested_action).toContain('Semplificare la prossima seduta chiave');
  });

  // Scenario 9: Dati mancanti -> segnali unknown, nessun falso rosso
  it('Scenario 9: Dati assenti restituiscono segnali unknown senza falsi rossi', () => {
    const result = evaluateDailyDecision({});
    expect(result.suggested_color).toBe('green');
    expect(result.signals.s1.status).toBe('unknown');
    expect(result.signals.s2.status).toBe('unknown');
    expect(result.signals.s3.status).toBe('unknown');
    expect(result.signals.s4.status).toBe('unknown');
    expect(result.signals.s5.status).toBe('unknown');
  });

  // Scenario 10: S1 in modalità label e in modalità computed danno lo stesso esito
  it('Scenario 10: S1 label e computed sono coerenti su dati concordi', () => {
    // 3 notti recenti a 35 ms con baseline di 28 notti a 60 ms (sd ~ 5)
    const history = [
      { date: '2026-10-06', hrv: 35, hrv_status_label: 'basso' },
      { date: '2026-10-05', hrv: 34, hrv_status_label: 'non equilibrato' },
      { date: '2026-10-04', hrv: 36, hrv_status_label: 'basso' },
      ...Array.from({ length: 28 }, (_, i) => ({
        date: `2026-09-${28 - i}`,
        hrv: 60 + (i % 3),
        hrv_status_label: 'equilibrato'
      }))
    ];

    const configLabel = { ...DEFAULT_RULE_CONFIG.s1, mode: 'label' };
    const configComputed = { ...DEFAULT_RULE_CONFIG.s1, mode: 'computed' };

    const resLabel = evaluateS1(history, configLabel);
    const resComputed = evaluateS1(history, configComputed);

    expect(resLabel.active).toBe(true);
    expect(resComputed.active).toBe(true);
  });

  // Scenario 11: Settimana verde con 2 settimane stabili -> aumento ammesso, default 0/+5%, mai >10%
  it('Scenario 11: Settimana stabile ammette aumento con default +5%, max 10%', () => {
    const currentWeek = {
      volume_km: 40,
      week_kind: 'load',
      daysRedCount: 0,
      hadPainLevel3Plus: false,
      keySessionsCompletionPct: 1.0,
      avgRpeDelta: 0
    };
    const pastWeeks = [
      { suggestion: 'maintain', avgRpeDelta: 0 },
      { suggestion: 'maintain', avgRpeDelta: 0 }
    ];
    const v0 = 42;

    const resBuild = evaluateWeeklyDecision({ currentWeek, pastWeeks, v0, userIncreaseGoal: 'build' });
    expect(resBuild.suggestion).toBe('increase');
    expect(resBuild.suggested_pct).toBe(5);
    expect(resBuild.can_increase_up_to_pct).toBe(10);

    const resSufficient = evaluateWeeklyDecision({ currentWeek, pastWeeks, v0, userIncreaseGoal: 'sufficient' });
    expect(resSufficient.suggestion).toBe('increase');
    expect(resSufficient.suggested_pct).toBe(0);
  });

  // Scenario 12: Tetto cumulativo: il suggerimento viene limitato a V0 * 1.15
  it('Scenario 12: Tetto cumulativo limita il volume massimo a V0 * 1.15', () => {
    const v0 = 40; // Tetto = 40 * 1.15 = 46.0 km
    const currentWeek = {
      volume_km: 45, // +5% porterebbe a 47.25 km (> 46.0)
      week_kind: 'load',
      daysRedCount: 0,
      hadPainLevel3Plus: false,
      keySessionsCompletionPct: 1.0,
      avgRpeDelta: 0
    };
    const pastWeeks = [
      { suggestion: 'maintain', avgRpeDelta: 0 },
      { suggestion: 'maintain', avgRpeDelta: 0 }
    ];

    const res = evaluateWeeklyDecision({ currentWeek, pastWeeks, v0, userIncreaseGoal: 'build' });
    expect(res.suggestion).toBe('increase');
    expect(res.target_km).toBe(46.0);
    expect(res.target_km).toBeLessThanOrEqual(46.0);
    expect(res.reasons.some(r => r.includes('tetto cumulativo'))).toBe(true);
  });

  // Scenario 13: Calcolo V0 esclude settimane di taper/recovery/race
  it('Scenario 13: calculateV0 esclude categoricamente taper, recovery e race', () => {
    const pastWeeks = [
      { week_start: '2026-09-28', volume_km: 42, week_kind: 'load' },
      { week_start: '2026-09-21', volume_km: 25, week_kind: 'taper' }, // Da escludere
      { week_start: '2026-09-14', volume_km: 40, week_kind: 'load' },
      { week_start: '2026-09-07', volume_km: 20, week_kind: 'race' }, // Da escludere
      { week_start: '2026-08-31', volume_km: 38, week_kind: 'load' },
      { week_start: '2026-08-24', volume_km: 40, week_kind: 'load' },
      { week_start: '2026-08-17', volume_km: 15, week_kind: 'recovery' } // Da escludere
    ];

    // Settimane load: 42, 40, 38, 40 -> Media = 160 / 4 = 40.0
    const v0 = calculateV0(pastWeeks);
    expect(v0).toBe(40.0);
  });

  // Scenario 14: Eccezione Settimana 2 dicembre: aumento dopo una sola settimana con S1 verde
  it('Scenario 14: Settimana 2 dicembre ammette aumento dopo una sola settimana con S1 verde', () => {
    const currentWeek = {
      volume_km: 40,
      week_kind: 'load',
      daysRedCount: 0,
      hadPainLevel3Plus: false,
      keySessionsCompletionPct: 1.0,
      avgRpeDelta: 0
    };
    const pastWeeks = [
      { suggestion: 'maintain', avgRpeDelta: 0 } // Solo 1 settimana stabile
    ];
    const phase = { name: 'Fase 3', weekNumberInPhase: 2, rules_mode: 'full' };

    const res = evaluateWeeklyDecision({
      currentWeek,
      pastWeeks,
      v0: 40,
      phase,
      s1Green: true,
      userIncreaseGoal: 'build'
    });

    expect(res.suggestion).toBe('increase');
    expect(res.reasons.some(r => r.includes('Eccezione Settimana 2'))).toBe(true);
  });

  // Scenario 15: Cambio versione delle soglie: rule_version preservata
  it('Scenario 15: Le decisioni conservano la versione delle regole attiva', () => {
    const customConfig = { ...DEFAULT_RULE_CONFIG, version: 2 };
    const resV1 = evaluateDailyDecision({}, DEFAULT_RULE_CONFIG);
    const resV2 = evaluateDailyDecision({}, customConfig);

    expect(resV1.rule_version).toBe(1);
    expect(resV2.rule_version).toBe(2);
  });

  // Scenario 16: Trasparenza Delta Soglie (Task 2.1)
  it('Scenario 16: Ciascun segnale e la decisione includono i dettagli di trasparenza (actualValue vs thresholdValue)', () => {
    const wellnessHistory = [
      { date: '2026-10-06', hrv: 42, rhr: 62 },
      { date: '2026-10-05', hrv: 40, rhr: 63 },
      { date: '2026-10-04', hrv: 41, rhr: 61 },
      ...Array.from({ length: 28 }, (_, i) => ({
        date: `2026-09-${28 - i}`,
        hrv: 58,
        rhr: 52
      }))
    ];
    const dailyLogs = [
      { date: '2026-10-06', sleep_q: 2, legs: 2, energy: 3, pain_level: 4, pain_zone: 'polpaccio' },
      { date: '2026-10-05', sleep_q: 2, legs: 2, energy: 3, pain_level: 4, pain_zone: 'polpaccio' }
    ];
    const sessionLogs = [
      { date: '2026-10-06', session_type: 'facile', rpe: 7, expected_rpe: 4, completed: true },
      { date: '2026-10-05', session_type: 'facile', rpe: 7, expected_rpe: 4, completed: true }
    ];

    const result = evaluateDailyDecision({ wellnessHistory, dailyLogs, sessionLogs });

    // 1. Verifica che result contenga l'array unificato di trasparenza
    expect(result.transparency).toBeDefined();
    expect(Array.isArray(result.transparency)).toBe(true);
    expect(result.transparency.length).toBe(5);

    // 2. Trasparenza S1 (HRV)
    const tS1 = result.signals.s1.transparency;
    expect(tS1).toBeDefined();
    expect(tS1.signal).toBe('S1');
    expect(tS1.metric).toBe('HRV notturna');
    expect(typeof tS1.actualValue).toBe('number');
    expect(typeof tS1.thresholdValue).toBe('number');
    expect(tS1.unit).toBe('ms');
    expect(tS1.deltaText).toBeDefined();

    // 3. Trasparenza S2 (RHR)
    const tS2 = result.signals.s2.transparency;
    expect(tS2).toBeDefined();
    expect(tS2.signal).toBe('S2');
    expect(tS2.metric).toBe('FC a riposo');
    expect(tS2.actualValue).toBe(62);
    expect(tS2.delta).toBe(10); // 62 - 52
    expect(tS2.unit).toBe('bpm');

    // 4. Trasparenza S3 (Sensazioni)
    const tS3 = result.signals.s3.transparency;
    expect(tS3).toBeDefined();
    expect(tS3.signal).toBe('S3');
    expect(tS3.thresholdValue).toBe(2);
    expect(tS3.actualValue.sleep_q).toBe(2);
    expect(tS3.unit).toBe('/5');

    // 5. Trasparenza S4 (RPE)
    const tS4 = result.signals.s4.transparency;
    expect(tS4).toBeDefined();
    expect(tS4.signal).toBe('S4');
    expect(tS4.actualValue).toBe(7);
    expect(tS4.delta).toBe(3); // 7 - 4
    expect(tS4.unit).toBe('/10');

    // 6. Trasparenza S5 (Dolore)
    const tS5 = result.signals.s5.transparency;
    expect(tS5).toBeDefined();
    expect(tS5.signal).toBe('S5');
    expect(tS5.actualValue).toBe(4);
    expect(tS5.unit).toBe('/10');
  });

  // Scenario 17: Validazione Obbligo Nota per Aumento +10% (Task 2.2)
  it('Scenario 17: validateWeeklyDecisionSubmission impone nota di almeno 15 caratteri per aumento +10%', () => {
    // Caso 1: Aumento +10% senza note o note vuote -> Rifiutato
    const invalidEmpty = validateWeeklyDecisionSubmission({
      volume_adjustment: '+10%',
      motivation_notes: ''
    });
    expect(invalidEmpty.valid).toBe(false);
    expect(invalidEmpty.error).toContain('almeno 15 caratteri');

    // Caso 2: Aumento +10% con nota troppo corta (< 15 caratteri) -> Rifiutato
    const invalidShort = validateWeeklyDecisionSubmission({
      volume_adjustment: 10,
      motivation_notes: 'Tutto ok'
    });
    expect(invalidShort.valid).toBe(false);
    expect(invalidShort.error).toContain('almeno 15 caratteri');

    // Caso 3: Aumento +10% con nota sufficientemente motivata (>= 15 caratteri) -> Accettato
    const validWithNotes = validateWeeklyDecisionSubmission({
      volume_adjustment: '+10%',
      motivation_notes: 'Sensazioni ottime su tutti i lunghi e riposo eccellente.'
    });
    expect(validWithNotes.valid).toBe(true);

    // Caso 4: Aumento moderato +5% o mantenimento senza note -> Accettato
    const validMaintain = validateWeeklyDecisionSubmission({
      volume_adjustment: '+5%',
      motivation_notes: ''
    });
    expect(validMaintain.valid).toBe(true);
  });

});
