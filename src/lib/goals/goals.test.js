import { describe, it, expect } from 'vitest';
import {
  DEFAULT_PROTOCOL_TEMPLATE_V1,
  equivalentTime,
  classifyPrediction,
  calculatePredictionErrorPct,
  feasibilityCheck,
  postRaceRecoveryDays,
  addDays,
  daysDifference,
  deriveWeekKind,
  derivePhases,
  generateGoalSteps,
  isStepApplicable,
  getActiveSteps
} from './index';

describe('Modulo Gare e Obiettivi — Protocollo Generico di Verifica e Analisi', () => {

  // Test 1: Creazione goal 22/11/2026 con oggi = 07/10/2026
  // Mancano ~6.5 settimane: i passi precedenti a T-6.5 settimane risultano 'not_applicable'; feasibility_check è solo informativo.
  it('Test 1: Creazione goal 22/11/2026 (a 6.5 settimane) rende reference_test_30 non applicabile e feasibility solo informativo', () => {
    const today = '2026-10-07';
    const goal = {
      id: 'goal-1',
      name: 'Gara 10K Autunno',
      kind: 'target',
      race_date: '2026-11-22',
      distance_m: 10000,
      target_time_s: 2865, // 47:45
      plan_source: 'external_pacer'
    };

    const steps = generateGoalSteps(goal, DEFAULT_PROTOCOL_TEMPLATE_V1, today);
    expect(steps.length).toBeGreaterThan(0);

    const testStep = steps.find(s => s.step_key === 'reference_test_30');
    expect(testStep).toBeDefined();
    expect(testStep.status).toBe('not_applicable');
    expect(testStep.user_note).toContain('Finestra superata');

    const feasStep = steps.find(s => s.step_key === 'feasibility_check');
    expect(feasStep).toBeDefined();
    expect(feasStep.applicable !== false).toBe(true);
    expect(feasStep.is_informative_only).toBe(true);
  });

  // Test 2: Goal a 14 settimane dalla gara: feasibility_check completo e reference_test_30 applicabile
  it('Test 2: Goal a 14 settimane ha feasibility completa e reference_test_30 applicabile', () => {
    const today = '2026-10-07';
    const goal = {
      id: 'goal-spring',
      name: 'Mezza Primavera',
      kind: 'target',
      race_date: '2027-01-13', // 14 settimane dopo
      distance_m: 21097,
      target_time_s: 6000
    };

    const steps = generateGoalSteps(goal, DEFAULT_PROTOCOL_TEMPLATE_V1, today);
    const testStep = steps.find(s => s.step_key === 'reference_test_30');
    expect(testStep.status).toBe('pending');

    const feasStep = steps.find(s => s.step_key === 'feasibility_check');
    expect(feasStep.is_informative_only).toBe(false);
  });

  // Test 3: Spostare la data della gara ricalcola passi, fasi e week_kind
  it('Test 3: Lo spostamento della data gara ricalcola scadenze passi e fasi', () => {
    const today = '2026-10-07';
    const goalA = { id: 'g1', kind: 'target', race_date: '2026-11-22', distance_m: 10000 };
    const goalB = { id: 'g1', kind: 'target', race_date: '2026-12-06', distance_m: 10000 };

    const stepsA = generateGoalSteps(goalA, DEFAULT_PROTOCOL_TEMPLATE_V1, today);
    const stepsB = generateGoalSteps(goalB, DEFAULT_PROTOCOL_TEMPLATE_V1, today);

    const taperA = stepsA.find(s => s.step_key === 'taper_window');
    const taperB = stepsB.find(s => s.step_key === 'taper_window');

    expect(taperA.window_start).toBe('2026-11-08');
    expect(taperB.window_start).toBe('2026-11-22');

    const phasesA = derivePhases(goalA);
    const phasesB = derivePhases(goalB);
    expect(phasesA[1].start_date).toBe('2026-11-08');
    expect(phasesB[1].start_date).toBe('2026-11-22');
  });

  // Test 4: Gara intermedia a T-4 settimane vs T-2 settimane
  it('Test 4: Gara intermedia a T-4 settimane ammessa, a T-2 settimane non applicabile', () => {
    const today = '2026-10-07';
    const goal = { id: 'g1', race_date: '2026-11-22', distance_m: 10000 };

    const stepDef = DEFAULT_PROTOCOL_TEMPLATE_V1.steps.find(s => s.step_key === 'intermediate_checkpoint');

    // A T-28 giorni (4 settimane prima): applicabile se siamo in finestra
    const checkTMinus4 = isStepApplicable(stepDef, goal, '2026-10-25', DEFAULT_PROTOCOL_TEMPLATE_V1);
    expect(checkTMinus4.applicable).toBe(true);

    // A T-10 giorni (meno di 21 giorni prima del target): vietato
    const checkTMinus2 = isStepApplicable(stepDef, goal, '2026-11-12', DEFAULT_PROTOCOL_TEMPLATE_V1);
    expect(checkTMinus2.applicable).toBe(false);
    expect(checkTMinus2.reason).toContain('Vietato');
  });

  // Test 5: Nessun test ammesso negli ultimi 14 giorni
  it('Test 5: Nessun test massimale è ammesso negli ultimi 14 giorni prima della gara', () => {
    const goal = { id: 'g1', race_date: '2026-11-22', distance_m: 10000 };
    const stepDef = DEFAULT_PROTOCOL_TEMPLATE_V1.steps.find(s => s.step_key === 'reference_test_30');

    // Se proviamo a eseguire il test a T-8 giorni
    const check = isStepApplicable(stepDef, goal, '2026-11-14', DEFAULT_PROTOCOL_TEMPLATE_V1);
    expect(check.applicable).toBe(false);
    expect(check.reason).toContain('Vietato');
  });

  // Test 6: week_kind automatico per taper, race e recovery
  it('Test 6: week_kind deriva correttamente taper, race e recovery', () => {
    const goals = [{ id: 'g1', kind: 'target', race_date: '2026-11-22', distance_m: 10000 }];

    // Settimana dal 9 al 15 nov (T-13 a T-7): taper
    expect(deriveWeekKind('2026-11-09', goals)).toBe('taper');

    // Settimana dal 16 al 22 nov (contiene il 22 nov): race
    expect(deriveWeekKind('2026-11-16', goals)).toBe('race');

    // Settimana dal 23 al 29 nov (recupero 7 giorni post 10K): recovery
    expect(deriveWeekKind('2026-11-23', goals)).toBe('recovery');

    // Settimana dal 30 nov in poi: load normale
    expect(deriveWeekKind('2026-11-30', goals)).toBe('load');
  });

  // Test 7: plan_source = external_pacer imposta rules_mode = only_reductions fino alla gara
  it('Test 7: external_pacer imposta rules_mode only_reductions prima della gara e full dopo', () => {
    const goalPacer = { id: 'g1', name: '10K', race_date: '2026-11-22', distance_m: 10000, plan_source: 'external_pacer' };
    const phases = derivePhases(goalPacer);

    expect(phases[0].rules_mode).toBe('only_reductions');
    expect(phases[1].rules_mode).toBe('only_reductions'); // taper
    expect(phases[2].rules_mode).toBe('only_reductions'); // recovery
    expect(phases[3].rules_mode).toBe('full'); // blocco successivo
  });

  // Test 8: Recupero post-gara scalato su distanza: 10 km -> 7 giorni
  it('Test 8: postRaceRecoveryDays scala correttamente con la distanza', () => {
    expect(postRaceRecoveryDays(5000)).toBe(3);
    expect(postRaceRecoveryDays(10000)).toBe(7);
    expect(postRaceRecoveryDays(21097)).toBe(10);
    expect(postRaceRecoveryDays(42195)).toBe(14);
  });

  // Test 9: classifyPrediction: casi sui bordi +/- 2%
  it('Test 9: classifyPrediction assegna H1 (>2%), H2 (entro 2%), H3 (<-2%)', () => {
    const target = 2865; // 47:45 (2865s)

    // +2.1% più lento (2926s) -> H1 (previsione troppo ottimista)
    expect(classifyPrediction(target, 2926, 2.0)).toBe('H1');

    // Entro +/- 2% (2880s -> +0.5%) -> H2 (sostanzialmente corretta)
    expect(classifyPrediction(target, 2880, 2.0)).toBe('H2');

    // -2.5% più veloce (2793s) -> H3 (conservativa)
    expect(classifyPrediction(target, 2793, 2.0)).toBe('H3');
  });

  // Test 10: equivalentTime (Riegel) con k configurabile
  it('Test 10: equivalentTime calcola il tempo equivalente tra 10K e Mezza Maratona', () => {
    // 10 km in 45:00 (2700s) -> Mezza maratona (21097m)
    // T2 = 2700 * (21097 / 10000)^1.06 ≈ 6006s (1:40:06)
    const halfTime = equivalentTime(2700, 10000, 21097, 1.06);
    expect(halfTime).toBeGreaterThan(5900);
    expect(halfTime).toBeLessThan(6100);
  });

  // Test 11: getActiveSteps identifica correttamente il passo attivo nella data odierna
  it('Test 11: getActiveSteps restituisce il passo contestuale attivo per la data corrente', () => {
    const goals = [{ id: 'g1', name: '10K Autunno', race_date: '2026-11-22', distance_m: 10000 }];
    const steps = [
      {
        goal_id: 'g1',
        step_key: 'taper_window',
        window_start: '2026-11-08',
        window_end: '2026-11-21',
        status: 'pending'
      }
    ];

    const active = getActiveSteps('2026-11-13', goals, steps);
    expect(active.length).toBe(1);
    expect(active[0].step_key).toBe('taper_window');
    expect(active[0].days_to_race).toBe(9); // T-9 giorni
  });

  // Test 12: feasibilityCheck con risultato passato (Deejay Ten 53:51)
  it('Test 12: feasibilityCheck valuta coerenza target rispetto a Deejay Ten', () => {
    const goal = {
      distance_m: 10000,
      target_time_s: 2865 // 47:45
    };
    const pastResults = [
      {
        date: '2026-10-04',
        distance_m: 10120,
        official_time_s: 3231, // 53:51
        notes: 'Deejay Ten'
      }
    ];

    const check = feasibilityCheck(goal, pastResults, [], DEFAULT_PROTOCOL_TEMPLATE_V1);
    expect(check.targetPaceS).toBe(287); // ~4:47/km
    expect(check.sources.riegel_from_reference).toBeDefined();
    // 47:45 vs ~53:15 è un salto importante -> 'molto_ambizioso' o 'ambizioso'
    expect(['ambizioso', 'molto_ambizioso']).toContain(check.classification);
  });

  // Test 13: Regressione: calcolo daysDifference e addDays
  it('Test 13: Funzioni di utilità data mantengono precisione', () => {
    expect(addDays('2026-11-22', -14)).toBe('2026-11-08');
    expect(daysDifference('2026-11-22', '2026-11-13')).toBe(9);
  });

});
