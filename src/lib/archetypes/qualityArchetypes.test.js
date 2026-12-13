import { describe, it, expect } from 'vitest';
import {
  QUALITY_ARCHETYPES,
  QUALITY_ARCHETYPE_KEYS,
  getArchetypeRecommendations,
  buildQualitySessionForArchetype
} from './qualityArchetypes';

describe('Quality Archetypes - Modulo Selezione Approccio Metodologico', () => {
  it('espone il catalogo completo dei tre archetipi con descrizioni utente trasparenti', () => {
    expect(QUALITY_ARCHETYPES[QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY]).toBeDefined();
    expect(QUALITY_ARCHETYPES[QUALITY_ARCHETYPE_KEYS.CLASSIC_CRITICAL_PACE]).toBeDefined();
    expect(QUALITY_ARCHETYPES[QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT]).toBeDefined();

    const subThreshold = QUALITY_ARCHETYPES[QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY];
    expect(subThreshold.userDescription).toContain('Frazioni controllate e recuperi brevi');
    expect(subThreshold.targetRpe.typical).toBe(6.5);

    const classic = QUALITY_ARCHETYPES[QUALITY_ARCHETYPE_KEYS.CLASSIC_CRITICAL_PACE];
    expect(classic.userDescription).toContain('Ripetute più lunghe e blocchi di medio continuativo');

    const polarized = QUALITY_ARCHETYPES[QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT];
    expect(polarized.userDescription).toContain('Contrasto netto: corse facili rigidamente lente');
  });

  it('raccomanda SUB_THRESHOLD_DENSITY in caso di vulnerabilità articolari o dolore S5', () => {
    const rec = getArchetypeRecommendations({
      v0Km: 40,
      daysPerWeek: 4,
      hasJointIssues: true,
      recentPainScore: 3,
      recentS5Count: 2
    });

    expect(rec.recommendedArchetype).toBe(QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY);
    expect(rec.reason).toContain('protezione tendinea e articolare');
  });

  it('raccomanda POLARIZED_HIIT per atleti avanzati su 5K senza infortuni', () => {
    const rec = getArchetypeRecommendations({
      v0Km: 50,
      daysPerWeek: 4,
      experienceLevel: 'advanced',
      primaryGoal: '5k',
      hasJointIssues: false,
      recentPainScore: 0
    });

    expect(rec.recommendedArchetype).toBe(QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT);
    expect(rec.reason).toContain('VO2max');
  });

  it('raccomanda CLASSIC_CRITICAL_PACE per preparazione Mezza/Maratona', () => {
    const rec = getArchetypeRecommendations({
      v0Km: 55,
      daysPerWeek: 4,
      experienceLevel: 'intermediate',
      primaryGoal: 'half_marathon'
    });

    expect(rec.recommendedArchetype).toBe(QUALITY_ARCHETYPE_KEYS.CLASSIC_CRITICAL_PACE);
    expect(rec.reason).toContain('ritmi medi e lunghi continui');
  });

  it('buildQualitySessionForArchetype genera una seduta con frazioni e recuperi conformi', () => {
    const subThresholdWorkout = buildQualitySessionForArchetype({
      archetypeId: QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY,
      targetKm: 9,
      weeklyVolumeKm: 40,
      thresholdPaceSec: 270 // 4'30"/km
    });

    expect(subThresholdWorkout.type).toBe('qualita');
    expect(subThresholdWorkout.expectedRpe).toBe(6.5);
    expect(subThresholdWorkout.description).toContain("recupero 60''");
    expect(subThresholdWorkout.description).toContain('zero acido lattico');
  });
});
