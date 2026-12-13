import { describe, it, expect } from 'vitest';
import {
  calculateWeeksToRace,
  generateRacePlanPreview,
  RACE_DISTANCES
} from './racePlanGenerator';

describe('Race Plan Generator (Periodizzazione Deterministica)', () => {
  it('calcola correttamente le settimane fino alla gara', () => {
    const weeks = calculateWeeksToRace('2026-12-13', '2026-10-18');
    expect(weeks).toBe(8);
  });

  it('genera un piano periodizzato con fasi base, build, specific e taper', () => {
    const plan = generateRacePlanPreview({
      raceName: 'Mezza di Natale',
      raceDate: '2026-12-20',
      startDate: '2026-10-19',
      distanceM: 21097,
      targetTimeS: 5700, // 1h35'
      initialV0Km: 35,
      daysPerWeek: 4,
      preferredDays: [1, 3, 5, 7],
      thresholdPaceSec: 260,
      hasRecentTest: false
    });

    expect(plan.weeks.length).toBeGreaterThanOrEqual(6);
    expect(plan.totalSessions).toBeGreaterThan(20);
    expect(plan.totalKm).toBeGreaterThan(150);

    // Prima settimana deve avere il Test 30' All-Out perché hasRecentTest = false
    const week1 = plan.weeks[0];
    const testSession = week1.sessions.find(s => s.type === 'test');
    expect(testSession).toBeDefined();
    expect(testSession.is_key_session).toBe(true);

    // Ultima settimana contiene la gara
    const lastWeek = plan.weeks[plan.weeks.length - 1];
    const raceSession = lastWeek.sessions.find(s => s.type === 'gara');
    expect(raceSession).toBeDefined();
    expect(raceSession.target_km).toBe(21.1);
  });

  it('applica la settimana di scarico 3+1 (volume ridotto alla settimana 4)', () => {
    const plan = generateRacePlanPreview({
      raceName: '10K Autunno',
      raceDate: '2026-12-27',
      startDate: '2026-10-19',
      distanceM: 10000,
      initialV0Km: 30,
      daysPerWeek: 3,
      hasRecentTest: true
    });

    // Settimana 4 è di scarico (-20%)
    const week3 = plan.weeks[2];
    const week4 = plan.weeks[3];
    expect(week4.isRecoveryWeek).toBe(true);
    expect(week4.totalKm).toBeLessThan(week3.totalKm);
  });
});
