import { describe, it, expect } from 'vitest';
import {
  evaluateArchetypeCompatibility,
  COMPATIBILITY_LEVELS
} from './archetypeCompatibility';
import { QUALITY_ARCHETYPE_KEYS } from './qualityArchetypes';

describe('Archetype Compatibility - Valutazione Preventiva e Warning (Soluzione 3)', () => {
  it('rileva incompatibilità CRITICA per Maratona con POLARIZED_HIIT su 3 giorni', () => {
    const evalResult = evaluateArchetypeCompatibility({
      archetypeId: QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT,
      distanceM: 42195,
      daysPerWeek: 3,
      v0Km: 40
    });

    expect(evalResult.isCompatible).toBe(false);
    expect(evalResult.level).toBe(COMPATIBILITY_LEVELS.CRITICAL);
    expect(evalResult.warningMessage).toContain('sole 3 uscite settimanali con il modello Polarizzato');
    expect(evalResult.warningMessage).toContain('30° km');
    expect(evalResult.suggestedArchetype).toBe(QUALITY_ARCHETYPE_KEYS.CLASSIC_CRITICAL_PACE);
    expect(evalResult.compensationStrategy).toBeDefined();
  });

  it('emette WARNING per Maratona con POLARIZED_HIIT anche su 4-5 giorni (mancanza specificità)', () => {
    const evalResult = evaluateArchetypeCompatibility({
      archetypeId: QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT,
      distanceM: 42195,
      daysPerWeek: 4,
      v0Km: 55
    });

    expect(evalResult.isCompatible).toBe(false);
    expect(evalResult.level).toBe(COMPATIBILITY_LEVELS.WARNING);
    expect(evalResult.title).toContain('Mancanza di Specificità');
    expect(evalResult.warningMessage).toContain('lunghi domenicali lenti senza frazioni a Ritmo Maratona');
  });

  it('emette WARNING per atleta con fastidi articolari/dolore S5 che sceglie POLARIZED_HIIT', () => {
    const evalResult = evaluateArchetypeCompatibility({
      archetypeId: QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT,
      distanceM: 10000,
      daysPerWeek: 4,
      v0Km: 35,
      athleteProfile: {
        hasJointIssues: true,
        recentPainScore: 3
      }
    });

    expect(evalResult.isCompatible).toBe(false);
    expect(evalResult.level).toBe(COMPATIBILITY_LEVELS.WARNING);
    expect(evalResult.suggestedArchetype).toBe(QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY);
    expect(evalResult.warningMessage).toContain('forze d\'impatto al suolo');
  });

  it('riconosce come OTTIMALE la scelta di CLASSIC_CRITICAL_PACE per Maratona', () => {
    const evalResult = evaluateArchetypeCompatibility({
      archetypeId: QUALITY_ARCHETYPE_KEYS.CLASSIC_CRITICAL_PACE,
      distanceM: 42195,
      daysPerWeek: 4,
      v0Km: 60
    });

    expect(evalResult.isCompatible).toBe(true);
    expect(evalResult.level).toBe(COMPATIBILITY_LEVELS.OPTIMAL);
    expect(evalResult.warningMessage).toBeNull();
    expect(evalResult.sportsScienceReason).toContain('Massima specificità metabolica e mentale');
  });

  it('riconosce come OTTIMALE la scelta di SUB_THRESHOLD_DENSITY per Mezza/Maratona', () => {
    const evalResult = evaluateArchetypeCompatibility({
      archetypeId: QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY,
      distanceM: 21097,
      daysPerWeek: 4,
      v0Km: 45
    });

    expect(evalResult.isCompatible).toBe(true);
    expect(evalResult.level).toBe(COMPATIBILITY_LEVELS.OPTIMAL);
    expect(evalResult.warningMessage).toBeNull();
  });
});
