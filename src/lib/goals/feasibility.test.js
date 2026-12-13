import { describe, it, expect } from 'vitest';
import { evaluateGoalFeasibility, getVolumeRequirements } from './feasibility';

describe('Algoritmo Valutazione Fattibilità Obiettivi (feasibility.js)', () => {
  it('dovrebbe assegnare SAFE a un obiettivo 10k con 10 settimane, buon volume e passo allineato', () => {
    const res = evaluateGoalFeasibility({
      targetDate: '2026-12-15',
      currentDate: '2026-10-06', // ~10 settimane
      distanceKm: 10,
      targetTimeSec: 3000, // 50:00 (5:00/km)
      currentV0: 32,
      currentPace: 305, // 5:05/km (gap +5s)
      recentLongestKm: 12
    });

    expect(res.level).toBe('safe');
    expect(res.isFeasible).toBe(true);
    expect(res.score).toBeGreaterThanOrEqual(75);
    expect(res.weeksAvailable).toBeGreaterThanOrEqual(9.5);
  });

  it('dovrebbe segnalare WARNING per una 10k a 7 settimane con volume minimo', () => {
    const res = evaluateGoalFeasibility({
      targetDate: '2026-11-20',
      currentDate: '2026-10-06', // ~6.4 settimane (< 8)
      distanceKm: 10,
      targetTimeSec: 3000,
      currentV0: 26, // tra minV0 (25) e recommendedV0 (30)
      currentPace: 310,
      recentLongestKm: 9
    });

    expect(res.level).toBe('warning');
    expect(res.isFeasible).toBe(true);
    expect(res.reasons.some(r => r.includes('settimane'))).toBe(true);
  });

  it('dovrebbe assegnare ALERT per una Mezza Maratona tra 5 settimane con volume insufficiente', () => {
    const res = evaluateGoalFeasibility({
      targetDate: '2026-11-10',
      currentDate: '2026-10-06', // 5 settimane (< 6 settimane per 21.1k)
      distanceKm: 21.1,
      targetTimeSec: 6600, // 1h50
      currentV0: 22, // ben sotto i 35 km minimi
      currentPace: 330,
      recentLongestKm: 10
    });

    expect(res.level).toBe('alert');
    expect(res.isFeasible).toBe(false);
    expect(res.score).toBeLessThan(50);
    expect(res.reasons.some(r => r.includes('mezza/maratona'))).toBe(true);
    expect(res.suggestedAdjustments.length).toBeGreaterThan(0);
  });

  it('dovrebbe dare ALERT per una gara tra sole 3 settimane se passo e volume sono disallineati', () => {
    const res = evaluateGoalFeasibility({
      targetDate: '2026-10-27',
      currentDate: '2026-10-06', // 3 settimane
      distanceKm: 10,
      targetTimeSec: 2700, // 4:30/km
      currentV0: 18,
      currentPace: 320, // 5:20/km (+50s gap)
      recentLongestKm: 6
    });

    expect(res.level).toBe('alert');
    expect(res.isFeasible).toBe(false);
    expect(res.reasons.some(r => r.includes('meno di 4 settimane'))).toBe(true);
  });

  it('dovrebbe consentire una gara a 3 settimane se atleta già ottimamente preparato (taper)', () => {
    const res = evaluateGoalFeasibility({
      targetDate: '2026-10-27',
      currentDate: '2026-10-06', // 3 settimane
      distanceKm: 10,
      targetTimeSec: 2700, // 4:30/km
      currentV0: 38, // volume solido
      currentPace: 272, // passo già allineato
      recentLongestKm: 14 // lungo già consolidato
    });

    expect(res.level).not.toBe('alert');
    expect(res.isFeasible).toBe(true);
    expect(res.recommendations.some(r => r.includes('tapering') || r.includes('scarico'))).toBe(true);
  });

  it('dovrebbe calcolare correttamente getVolumeRequirements per varie distanze', () => {
    expect(getVolumeRequirements(5).minV0).toBe(15);
    expect(getVolumeRequirements(10).minV0).toBe(25);
    expect(getVolumeRequirements(21.1).minV0).toBe(35);
    expect(getVolumeRequirements(42.2).minV0).toBe(55);
  });
});
