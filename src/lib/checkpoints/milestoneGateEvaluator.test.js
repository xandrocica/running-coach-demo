import { describe, it, expect } from 'vitest';
import { evaluateMilestoneCheckpoint } from './milestoneGateEvaluator';
import { QUALITY_ARCHETYPE_KEYS } from '../archetypes/qualityArchetypes';

describe('Milestone Gate Evaluator - Checkpoint Fisiologici & Correzione del Tiro (Soluzione 2)', () => {
  it('propone transizione proattiva a SUB_THRESHOLD se POLARIZED presenta deriva cardiaca elevata nei lunghi', () => {
    const checkpointResult = evaluateMilestoneCheckpoint({
      blockNumber: 1,
      currentArchetype: QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT,
      goal: { distance_m: 42195 },
      sentinelsHistory: [
        { sentinel_tag: 'C', aerobic_decoupling_pct: 8.5 } // Decoupling 8.5% > 7.0%
      ],
      sessionLogs: [
        { rpe: 8, expected_rpe: 6 }, // Spike RPE
        { rpe: 9, expected_rpe: 7 }
      ],
      dailyLogs: []
    });

    expect(checkpointResult.requiresAdaptation).toBe(true);
    expect(checkpointResult.status).toBe('adaptation_recommended');
    expect(checkpointResult.urgency).toBe('high');
    expect(checkpointResult.title).toContain('Consigliata Transizione Metodologica');
    expect(checkpointResult.summaryMessage).toContain('8.5%');
    expect(checkpointResult.proposedAdaptation.newArchetypeId).toBe(QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY);
    expect(checkpointResult.proposedAdaptation.actionLabel).toContain('Adatta Piano a Sub-Soglia');
  });

  it('propone passaggio protettivo a SUB_THRESHOLD se vengono rilevati dolori S5 ripetuti', () => {
    const checkpointResult = evaluateMilestoneCheckpoint({
      blockNumber: 1,
      currentArchetype: QUALITY_ARCHETYPE_KEYS.CLASSIC_CRITICAL_PACE,
      goal: { distance_m: 21097 },
      sentinelsHistory: [],
      sessionLogs: [],
      dailyLogs: [
        { s5_active: true, pain_level: 3 },
        { s5_active: true, pain_level: 4 }
      ]
    });

    expect(checkpointResult.requiresAdaptation).toBe(true);
    expect(checkpointResult.title).toContain('Protezione Articolare Necessaria');
    expect(checkpointResult.summaryMessage).toContain('2 segnalazioni di dolore muscolo-scheletrico');
    expect(checkpointResult.proposedAdaptation.newArchetypeId).toBe(QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY);
  });

  it('segnala advisory se CLASSIC_CRITICAL_PACE mostra affaticamento cumulativo continuo', () => {
    const checkpointResult = evaluateMilestoneCheckpoint({
      blockNumber: 2,
      currentArchetype: QUALITY_ARCHETYPE_KEYS.CLASSIC_CRITICAL_PACE,
      goal: { distance_m: 42195 },
      sentinelsHistory: [],
      sessionLogs: [
        { rpe: 8, expected_rpe: 6 },
        { rpe: 8, expected_rpe: 6 },
        { rpe: 9, expected_rpe: 7 }
      ],
      dailyLogs: []
    });

    expect(checkpointResult.requiresAdaptation).toBe(true);
    expect(checkpointResult.status).toBe('advisory');
    expect(checkpointResult.title).toContain('Affaticamento Cumulativo');
  });

  it('conferma ON_TRACK se metriche sono equilibrate e non ci sono anomalie', () => {
    const checkpointResult = evaluateMilestoneCheckpoint({
      blockNumber: 1,
      currentArchetype: QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY,
      goal: { distance_m: 42195 },
      sentinelsHistory: [
        { sentinel_tag: 'A', aerobic_efficiency: 1.45 },
        { sentinel_tag: 'A', aerobic_efficiency: 1.50 }, // Miglioramento Ef
        { sentinel_tag: 'C', aerobic_decoupling_pct: 3.8 } // Decoupling < 5%
      ],
      sessionLogs: [
        { rpe: 6, expected_rpe: 6 },
        { rpe: 7, expected_rpe: 7 }
      ],
      dailyLogs: [
        { s5_active: false, pain_level: 0 }
      ]
    });

    expect(checkpointResult.requiresAdaptation).toBe(false);
    expect(checkpointResult.status).toBe('on_track');
    expect(checkpointResult.proposedAdaptation).toBeNull();
    expect(checkpointResult.title).toContain('Fisiologia Perfettamente Allineata');
    expect(checkpointResult.summaryMessage).toContain('eccellente risposta');
  });

  it('non penalizza falsamente la deriva cardiaca fino al 10% se il lungo era in modalità collinare', () => {
    const checkpointResult = evaluateMilestoneCheckpoint({
      blockNumber: 1,
      currentArchetype: QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT,
      goal: { distance_m: 42195 },
      sentinelsHistory: [
        {
          sentinel_tag: 'C',
          aerobic_decoupling_pct: 8.5, // 8.5% sarebbe allarme su piatto (soglia 7%), ma su collinare è < 10%
          is_terrain_adapted: true,
          terrain_mode: 'hilly'
        }
      ],
      sessionLogs: [
        { rpe: 6, expected_rpe: 6 } // RPE in linea
      ],
      dailyLogs: []
    });

    expect(checkpointResult.metrics.isHillyLongRun).toBe(true);
    expect(checkpointResult.metrics.decouplingThresholdUsed).toBe(10.0);
    expect(checkpointResult.requiresAdaptation).toBe(false);
    expect(checkpointResult.status).toBe('on_track');
  });
});
