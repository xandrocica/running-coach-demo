import { describe, it, expect } from 'vitest';
import { buildLongRunForArchetype } from './longRunModulator';
import { QUALITY_ARCHETYPE_KEYS } from './qualityArchetypes';

describe('Long Run Modulator - Personalizzazione Lunghi Domenicali (Sentinella C)', () => {
  it('CLASSIC_CRITICAL_PACE genera un lungo qualificato con blocco a Ritmo Maratona', () => {
    const longRun = buildLongRunForArchetype({
      archetypeId: QUALITY_ARCHETYPE_KEYS.CLASSIC_CRITICAL_PACE,
      targetKm: 32,
      racePaceSec: 300, // 5'00"/km
      phaseKind: 'specific',
      targetDistM: 42195
    });

    expect(longRun.longRunStyle).toBe('qualified_race_pace');
    expect(longRun.expectedRpe).toBe(7);
    expect(longRun.title).toContain('Lungo Qualificato Specifico (32 km)');
    expect(longRun.description).toContain('blocco a Ritmo Gara');
    expect(longRun.description).toContain("5'00\"/km");
    // Frazioni interne
    expect(longRun.structure.qualityOrProgressiveKm).toBeGreaterThanOrEqual(10);
  });

  it('SUB_THRESHOLD_DENSITY genera un lungo a densità progressiva controllata', () => {
    const longRun = buildLongRunForArchetype({
      archetypeId: QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY,
      targetKm: 32,
      racePaceSec: 300,
      phaseKind: 'build',
      targetDistM: 42195
    });

    expect(longRun.longRunStyle).toBe('progressive_density');
    expect(longRun.expectedRpe).toBe(6);
    expect(longRun.title).toContain('Lungo a Densità Progressiva (32 km)');
    expect(longRun.description).toContain('efficienza lipidica');
    expect(longRun.description).toContain('progressione controllata');
    expect(longRun.description).toContain('Zero accumulo di lattato');
  });

  it('POLARIZED_HIIT genera un Long Slow Distance (LSD) rigoroso e lento', () => {
    const longRun = buildLongRunForArchetype({
      archetypeId: QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT,
      targetKm: 30,
      racePaceSec: 300,
      phaseKind: 'build',
      targetDistM: 42195
    });

    expect(longRun.longRunStyle).toBe('long_slow_distance_pure');
    expect(longRun.expectedRpe).toBe(4.5);
    expect(longRun.title).toContain('Lungo Lento Continuo LSD (30 km)');
    expect(longRun.description).toContain('Long Slow Distance');
    expect(longRun.description).toContain('Nessuna accelerazione');
    expect(longRun.structure.qualityOrProgressiveKm).toBe(0);
  });

  it('POLARIZED_HIIT in fase specifica di maratona inserisce richiamo di convergenza', () => {
    const longRun = buildLongRunForArchetype({
      archetypeId: QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT,
      targetKm: 30,
      racePaceSec: 300,
      phaseKind: 'specific',
      targetDistM: 42195
    });

    expect(longRun.longRunStyle).toBe('polarized_with_convergence');
    expect(longRun.title).toContain('Lungo Polarizzato con Convergenza Gara');
    expect(longRun.structure.qualityOrProgressiveKm).toBe(5.0);
  });
});
