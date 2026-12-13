import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  formatPaceFromSec,
  sortCandidateSessions,
  findCandidatePlannedSessions,
  linkActivityToPlannedSession,
  unlinkPlannedSession,
  getCompletedSessionsMap,
  getUnlinkedActivities
} from './trainingPlanService';
import { supabase } from './supabase';

vi.mock('./supabase', () => ({
  supabase: {
    auth: {
      getUser: vi.fn()
    },
    from: vi.fn()
  }
}));

describe('Training Plan Association & Decoupling', () => {
  const mockUser = { id: 'usr-123', email: 'atleta@example.com' };

  beforeEach(() => {
    vi.clearAllMocks();
    supabase.auth.getUser.mockResolvedValue({ data: { user: mockUser } });
  });

  describe('1. formatPaceFromSec', () => {
    it('formatta correttamente i secondi al km', () => {
      expect(formatPaceFromSec(300)).toBe('5\'00"/km');
      expect(formatPaceFromSec(285)).toBe('4\'45"/km');
      expect(formatPaceFromSec(368)).toBe('6\'08"/km');
    });

    it('restituisce null per valori non validi o nulli', () => {
      expect(formatPaceFromSec(0)).toBeNull();
      expect(formatPaceFromSec(-10)).toBeNull();
      expect(formatPaceFromSec(null)).toBeNull();
      expect(formatPaceFromSec(undefined)).toBeNull();
    });
  });

  describe('2. sortCandidateSessions', () => {
    it('prioritizza le sedute non collegate, con stessa data e chiave', () => {
      const targetDate = '2026-10-10';
      const rawSessions = [
        { id: 's1', date: '2026-10-09', isLinked: false, is_key_session: false },
        { id: 's2', date: '2026-10-10', isLinked: true, is_key_session: true },
        { id: 's3', date: '2026-10-10', isLinked: false, is_key_session: true },
        { id: 's4', date: '2026-10-10', isLinked: false, is_key_session: false }
      ];

      const sorted = sortCandidateSessions(rawSessions, targetDate);

      // s3 deve essere prima: non collegata, stessa data, chiave
      expect(sorted[0].id).toBe('s3');
      // s4 seconda: non collegata, stessa data
      expect(sorted[1].id).toBe('s4');
      // s1 terza: non collegata, data diversa
      expect(sorted[2].id).toBe('s1');
      // s2 ultima: già collegata
      expect(sorted[3].id).toBe('s2');
    });
  });

  describe('3. findCandidatePlannedSessions', () => {
    it('recupera le sedute nel raggio e le arricchisce con isLinked e isSameDate', async () => {
      const mockSessions = [
        { id: 'p1', date: '2026-10-10', type: 'lungo', is_key_session: true, target_km: 14 },
        { id: 'p2', date: '2026-10-11', type: 'facile', is_key_session: false, target_km: 8 }
      ];
      const mockLogs = [
        { id: 'log1', planned_id: 'p2', activity_id: 'act-99' }
      ];

      supabase.from.mockImplementation((table) => {
        if (table === 'planned_sessions') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            gte: vi.fn().mockReturnThis(),
            lte: vi.fn().mockResolvedValue({ data: mockSessions, error: null })
          };
        }
        if (table === 'session_log') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            gte: vi.fn().mockReturnThis(),
            lte: vi.fn().mockReturnThis(),
            not: vi.fn().mockResolvedValue({ data: mockLogs, error: null })
          };
        }
        return {};
      });

      const candidates = await findCandidatePlannedSessions('2026-10-10', 1);

      expect(candidates).toHaveLength(2);
      expect(candidates[0].id).toBe('p1');
      expect(candidates[0].isSameDate).toBe(true);
      expect(candidates[0].isLinked).toBe(false);

      expect(candidates[1].id).toBe('p2');
      expect(candidates[1].isSameDate).toBe(false);
      expect(candidates[1].isLinked).toBe(true);
      expect(candidates[1].linkedActivityId).toBe('act-99');
    });
  });

  describe('4. linkActivityToPlannedSession', () => {
    it('crea o aggiorna session_log associando activity_id e planned_id con calcolo vs_expected', async () => {
      const mockPlanned = { id: 'plan-1', expected_rpe: 5, type: 'ripetute', date: '2026-10-10' };
      const mockAct = { id: 'act-1', name: 'Ripetute 5x1000', start_ts: '2026-10-10T18:00:00Z' };

      supabase.from.mockImplementation((table) => {
        if (table === 'planned_sessions') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({ data: mockPlanned })
          };
        }
        if (table === 'activities') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({ data: mockAct })
          };
        }
        if (table === 'session_log') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            or: vi.fn().mockResolvedValue({ data: [] }),
            insert: vi.fn().mockImplementation((payload) => ({
              select: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({
                  data: { id: 'new-log-1', ...payload }
                })
              })
            }))
          };
        }
        return {};
      });

      const result = await linkActivityToPlannedSession({
        activityId: 'act-1',
        plannedId: 'plan-1',
        rpe: 8, // rpe 8 vs expected 5 => +3 => 'harder'
        warmupOk: true,
        note: 'Gambe pesanti'
      });

      expect(result).toBeDefined();
      expect(result.activity_id).toBe('act-1');
      expect(result.planned_id).toBe('plan-1');
      expect(result.vs_expected).toBe('harder');
      expect(result.rpe).toBe(8);
      expect(result.completed).toBe(true);
    });
  });

  describe('5. unlinkPlannedSession (Disaccoppiamento)', () => {
    it('imposta planned_id a null nel session_log corrispondente', async () => {
      const updateMock = vi.fn().mockReturnThis();
      const eqMock = vi.fn().mockResolvedValue({ error: null });

      supabase.from.mockImplementation((table) => {
        if (table === 'session_log') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockImplementation((col, val) => {
              if (col === 'planned_id') {
                return Promise.resolve({
                  data: [{ id: 'log-10', activity_id: 'act-10' }],
                  error: null
                });
              }
              return {
                eq: vi.fn().mockResolvedValue({
                  data: [{ id: 'log-10', activity_id: 'act-10' }],
                  error: null
                })
              };
            }),
            update: vi.fn().mockImplementation(() => ({
              eq: vi.fn().mockImplementation(() => ({
                eq: vi.fn().mockResolvedValue({ error: null })
              }))
            }))
          };
        }
        return {};
      });

      const success = await unlinkPlannedSession('plan-abc');
      expect(success).toBe(true);
    });
  });

  describe('6. getCompletedSessionsMap', () => {
    it('costruisce la mappa indicizzata per planned_id con metriche reali', async () => {
      const mockLogs = [
        {
          id: 'log-1',
          planned_id: 'plan-1',
          activity_id: 'act-1',
          rpe: 6,
          vs_expected: 'as_expected'
        }
      ];
      const mockActivities = [
        {
          id: 'act-1',
          name: 'Corsa Facile',
          distance_m: 10200,
          moving_s: 3120, // 52 min -> pace ~ 305 s/km (5'05"/km)
          avg_pace_s_km: 305,
          avg_hr: 142
        }
      ];

      supabase.from.mockImplementation((table) => {
        if (table === 'session_log') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            not: vi.fn().mockReturnThis(),
            gte: vi.fn().mockReturnThis(),
            lte: vi.fn().mockResolvedValue({ data: mockLogs, error: null })
          };
        }
        if (table === 'activities') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            in: vi.fn().mockResolvedValue({ data: mockActivities, error: null })
          };
        }
        return {};
      });

      const map = await getCompletedSessionsMap('2026-10-01', '2026-10-07');

      expect(map['plan-1']).toBeDefined();
      expect(map['plan-1'].isCompleted).toBe(true);
      expect(map['plan-1'].actualKm).toBe(10.2);
      expect(map['plan-1'].actualMin).toBe(52);
      expect(map['plan-1'].actualPace).toBe('5\'05"/km');
      expect(map['plan-1'].actualRpe).toBe(6);
      expect(map['plan-1'].actualHr).toBe(142);
    });
  });

  describe('7. getUnlinkedActivities', () => {
    it('filtra escludendo le attività già legate a un planned_id', async () => {
      const mockActivities = [
        { id: 'act-1', name: 'Corsa Già Collegata', distance_m: 10000, moving_s: 3000, start_ts: '2026-10-10T10:00:00Z' },
        { id: 'act-2', name: 'Corsa Libera Disponibile', distance_m: 8000, moving_s: 2400, start_ts: '2026-10-10T17:00:00Z' }
      ];
      const mockLogs = [
        { activity_id: 'act-1' }
      ];

      supabase.from.mockImplementation((table) => {
        if (table === 'activities') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            gte: vi.fn().mockReturnThis(),
            lte: vi.fn().mockReturnThis(),
            order: vi.fn().mockResolvedValue({ data: mockActivities, error: null })
          };
        }
        if (table === 'session_log') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            not: vi.fn().mockImplementation(() => ({
              not: vi.fn().mockResolvedValue({ data: mockLogs, error: null })
            }))
          };
        }
        return {};
      });

      const unlinked = await getUnlinkedActivities('2026-10-01', '2026-10-11');

      expect(unlinked).toHaveLength(1);
      expect(unlinked[0].id).toBe('act-2');
      expect(unlinked[0].distance_km).toBe(8);
    });
  });
});
