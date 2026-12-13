import { describe, it, expect } from 'vitest';
import { recalibrateFutureSessionsPaces } from './planRecalibration';

describe('Plan Pace Recalibration Engine (Task 4)', () => {
  const todayStr = '2026-11-08';

  it('aggiorna proporzionalmente i passi delle sedute future quando il V0 migliora', () => {
    // Miglioramento da 4:40 (280s) a 4:30 (270s) -> ratio 270/280
    const oldV0Sec = 280;
    const newV0Sec = 270;

    const sessions = [
      {
        id: 'sess-past',
        date: '2026-11-05',
        type: 'facile',
        target_km: 8,
        target_pace: '5:30',
        target_min: 44,
        description: 'Fondo lento [Ritmo: 5:30 min/km]'
      },
      {
        id: 'sess-future-easy',
        date: '2026-11-09',
        type: 'facile',
        target_km: 8,
        target_pace: '5:30', // 330s -> 330 * (270/280) = ~318s = 5:18
        target_min: 44,
        description: 'Fondo lento [Ritmo: 5:30 min/km]'
      },
      {
        id: 'sess-future-threshold',
        date: '2026-11-11',
        type: 'soglia',
        target_km: 10,
        target_pace: '4:40', // 280s -> 270s = 4:30
        target_min: 47,
        description: '2km risc + 5x1000m @ 4:40/km (rec. 60s) + 2km def'
      }
    ];

    const result = recalibrateFutureSessionsPaces(sessions, oldV0Sec, newV0Sec, todayStr);

    // La seduta passata deve essere inalterata
    const past = result.find(s => s.id === 'sess-past');
    expect(past.target_pace).toBe('5:30');
    expect(past.description).toBe('Fondo lento [Ritmo: 5:30 min/km]');

    // La seduta facile futura deve essere ricalibrata
    const futureEasy = result.find(s => s.id === 'sess-future-easy');
    expect(futureEasy.target_pace).toBe('5:18/km');
    expect(futureEasy.target_min).toBe(42);
    expect(futureEasy.description).toContain('[Ritmo: 5:18 min/km]');

    // La soglia deve scalare da 4:40 a 4:30 esatto
    const futureThresh = result.find(s => s.id === 'sess-future-threshold');
    expect(futureThresh.target_pace).toBe('4:30/km');
    expect(futureThresh.target_min).toBe(45);
    expect(futureThresh.description).toContain('4:30/km');
  });

  it('non modifica nulla se oldV0 e newV0 coincidono o sono non validi', () => {
    const sessions = [
      { id: '1', date: '2026-11-10', target_pace: '5:00', target_km: 5, target_min: 25 }
    ];

    expect(recalibrateFutureSessionsPaces(sessions, 270, 270, todayStr)).toEqual(sessions);
    expect(recalibrateFutureSessionsPaces(sessions, 0, 270, todayStr)).toEqual(sessions);
  });
});
