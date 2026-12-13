import { describe, it, expect } from 'vitest';
import { detectInactivityGap, applyReturnToRunWeek } from './inactivityHelper';

describe('Inactivity Helper & Return-to-Run Protocol', () => {
  describe('detectInactivityGap', () => {
    it('restituisce hasGap: false se non è presente una data di ultima attività', () => {
      const res = detectInactivityGap({
        lastActivityDate: null,
        todayDate: '2026-11-07',
        upcomingSessions: [{ type: 'facile', target_km: 8 }]
      });

      expect(res.hasGap).toBe(false);
      expect(res.daysSinceLastActivity).toBeNull();
      expect(res.isEligible).toBe(false);
    });

    it('restituisce hasGap: false se i giorni di fermo sono inferiori alla soglia (es. 5 giorni)', () => {
      const res = detectInactivityGap({
        lastActivityDate: '2026-11-02',
        todayDate: '2026-11-07',
        thresholdDays: 8,
        upcomingSessions: [{ type: 'facile', target_km: 8 }]
      });

      expect(res.hasGap).toBe(false);
      expect(res.daysSinceLastActivity).toBe(5);
      expect(res.isEligible).toBe(false);
    });

    it('rileva il gap esattamente a 8 giorni e attiva isEligible se ci sono sedute attive', () => {
      const res = detectInactivityGap({
        lastActivityDate: '2026-10-30',
        todayDate: '2026-11-07',
        thresholdDays: 8,
        upcomingSessions: [
          { type: 'riposo', target_km: 0 },
          { type: 'ripetute', target_km: 10 }
        ]
      });

      expect(res.hasGap).toBe(true);
      expect(res.daysSinceLastActivity).toBe(8);
      expect(res.isEligible).toBe(true);
    });

    it('rileva gap prolungato (es. 15 giorni) ma isEligible è false se non ci sono sedute da adattare (tutto riposo o vuoto)', () => {
      const res = detectInactivityGap({
        lastActivityDate: '2026-10-23',
        todayDate: '2026-11-07',
        upcomingSessions: [{ type: 'riposo', target_km: 0 }]
      });

      expect(res.hasGap).toBe(true);
      expect(res.daysSinceLastActivity).toBe(15);
      expect(res.isEligible).toBe(false);
    });
  });

  describe('applyReturnToRunWeek', () => {
    it('riduce il volume del 30% e converte le sedute di qualità in corsa facile', () => {
      const mockSessions = [
        {
          id: 'sess-1',
          date: '2026-11-08',
          type: 'ripetute',
          target_km: 10,
          target_min: 55,
          is_key_session: true,
          expected_rpe: 8,
          description: '6x1000m a ritmo soglia'
        },
        {
          id: 'sess-2',
          date: '2026-11-09',
          type: 'facile',
          target_km: 8,
          target_min: 45,
          is_key_session: false,
          expected_rpe: 4,
          description: 'Corsa rigenerante'
        },
        {
          id: 'sess-3',
          date: '2026-11-10',
          type: 'riposo',
          target_km: 0,
          target_min: 0,
          is_key_session: false,
          expected_rpe: 1,
          description: 'Riposo programmato'
        },
        {
          id: 'sess-4',
          date: '2026-11-12',
          type: 'medio',
          target_km: 14,
          target_min: 75,
          is_key_session: true,
          expected_rpe: 7,
          description: 'Lungo domenicale medio'
        }
      ];

      const adapted = applyReturnToRunWeek(mockSessions, { reductionPct: 30 });

      // Sessione 1: Ripetute -> Facile, -30% km (10 -> 7), is_key_session false, rpe 4
      expect(adapted[0].type).toBe('facile');
      expect(adapted[0].target_km).toBe(7);
      expect(adapted[0].target_min).toBe(39); // 55 * 0.7 = 38.5 -> 39
      expect(adapted[0].is_key_session).toBe(false);
      expect(adapted[0].expected_rpe).toBe(4);
      expect(adapted[0].description).toContain('[Rientro Graduale -30%]');
      expect(adapted[0].is_return_to_run).toBe(true);

      // Sessione 2: Facile rimane facile, -30% (8 -> 5.6)
      expect(adapted[1].type).toBe('facile');
      expect(adapted[1].target_km).toBe(5.6);
      expect(adapted[1].target_min).toBe(32); // 45 * 0.7 = 31.5 -> 32
      expect(adapted[1].expected_rpe).toBe(4);
      expect(adapted[1].description).toContain('[Rientro Graduale -30%]');

      // Sessione 3: Riposo invariato
      expect(adapted[2].type).toBe('riposo');
      expect(adapted[2].target_km).toBe(0);
      expect(adapted[2].is_return_to_run).toBeUndefined();

      // Sessione 4: Medio -> Facile, -30% (14 -> 9.8)
      expect(adapted[3].type).toBe('facile');
      expect(adapted[3].target_km).toBe(9.8);
      expect(adapted[3].is_key_session).toBe(false);
      expect(adapted[3].expected_rpe).toBe(4);
    });

    it('rispetta la soglia minima per sedute brevi (minKm = 4)', () => {
      const mockSessions = [
        {
          id: 'short-1',
          date: '2026-11-08',
          type: 'facile',
          target_km: 5,
          target_min: 30,
          expected_rpe: 4
        }
      ];

      // 5 * 0.7 = 3.5 km, ma minKm è 4, quindi deve essere almeno 4.0 km
      const adapted = applyReturnToRunWeek(mockSessions, { reductionPct: 30, minKm: 4 });
      expect(adapted[0].target_km).toBe(4);
    });
  });
});
