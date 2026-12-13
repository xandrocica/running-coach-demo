import { describe, it, expect, vi, beforeEach } from 'vitest';

// Setup mock window and CustomEvent for Node test environment
if (typeof globalThis.CustomEvent === 'undefined') {
  globalThis.CustomEvent = class CustomEvent {
    constructor(type, eventInitDict = {}) {
      this.type = type;
      this.detail = eventInitDict?.detail;
    }
  };
}

if (typeof globalThis.window === 'undefined') {
  globalThis.window = {
    dispatchEvent: vi.fn()
  };
}

let mockUser = { id: 'user-athena-123' };
let mockQueryResult = { data: null, error: null };
let mockSingleResult = { data: null, error: null };
let queryTracker = {};

vi.mock('./supabase', () => {
  return {
    supabase: {
      auth: {
        getUser: vi.fn(async () => ({
          data: { user: mockUser },
          error: null
        }))
      },
      from: vi.fn((tableName) => {
        queryTracker.table = tableName;
        queryTracker.filters = [];
        queryTracker.orders = [];
        queryTracker.action = null;
        queryTracker.payload = null;

        const builder = {
          select: vi.fn((fields = '*') => {
            queryTracker.select = fields;
            return builder;
          }),
          insert: vi.fn((payload) => {
            queryTracker.action = 'insert';
            queryTracker.payload = payload;
            return builder;
          }),
          update: vi.fn((payload) => {
            queryTracker.action = 'update';
            queryTracker.payload = payload;
            return builder;
          }),
          delete: vi.fn(() => {
            queryTracker.action = 'delete';
            return builder;
          }),
          eq: vi.fn((col, val) => {
            queryTracker.filters.push({ op: 'eq', col, val });
            return builder;
          }),
          gte: vi.fn((col, val) => {
            queryTracker.filters.push({ op: 'gte', col, val });
            return builder;
          }),
          lte: vi.fn((col, val) => {
            queryTracker.filters.push({ op: 'lte', col, val });
            return builder;
          }),
          order: vi.fn((col, options) => {
            queryTracker.orders.push({ col, options });
            return builder;
          }),
          limit: vi.fn((num) => {
            queryTracker.limit = num;
            return builder;
          }),
          single: vi.fn(async () => mockSingleResult),
          maybeSingle: vi.fn(async () => mockSingleResult),
          then: (resolve) => resolve(mockQueryResult)
        };
        return builder;
      })
    }
  };
});

import { supabase } from './supabase';
import {
  getPlannedSessionsList,
  getPlannedSessionForDate,
  savePlannedSession,
  reschedulePlannedSession,
  deletePlannedSession,
  notifyPlannedSessionsChanged
} from './trainingPlanService';
import { getLocalDateStr } from './dateUtils';

describe('Training Plan Service (Layer di Servizio & Persistenza)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = { id: 'user-athena-123' };
    mockQueryResult = { data: [], error: null };
    mockSingleResult = { data: null, error: null };
    queryTracker = { filters: [], orders: [] };
  });

  describe('1. notifyPlannedSessionsChanged', () => {
    it('emette correttamente l\'evento custom "planned-sessions-updated" su window', () => {
      const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
      const testDetail = { action: 'test', id: '123' };

      notifyPlannedSessionsChanged(testDetail);

      expect(dispatchSpy).toHaveBeenCalledTimes(1);
      const event = dispatchSpy.mock.calls[0][0];
      expect(event.type).toBe('planned-sessions-updated');
      expect(event.detail).toEqual(testDetail);
      dispatchSpy.mockRestore();
    });
  });

  describe('2. getPlannedSessionsList', () => {
    it('restituisce un array vuoto se l\'utente non è autenticato', async () => {
      mockUser = null;
      const res = await getPlannedSessionsList();
      expect(res).toEqual([]);
    });

    it('recupera le sedute ordinate per data e filtra per intervallo startDate ed endDate', async () => {
      const mockSessions = [
        { id: 's1', date: '2026-10-12', type: 'facile', target_km: 10 },
        { id: 's2', date: '2026-10-14', type: 'soglia', target_km: 12 }
      ];
      mockQueryResult = { data: mockSessions, error: null };

      const res = await getPlannedSessionsList('2026-10-12', '2026-10-18');

      expect(supabase.from).toHaveBeenCalledWith('planned_sessions');
      expect(queryTracker.filters).toContainEqual({ op: 'eq', col: 'user_id', val: 'user-athena-123' });
      expect(queryTracker.filters).toContainEqual({ op: 'gte', col: 'date', val: '2026-10-12' });
      expect(queryTracker.filters).toContainEqual({ op: 'lte', col: 'date', val: '2026-10-18' });
      expect(queryTracker.orders).toContainEqual({ col: 'date', options: { ascending: true } });
      expect(res).toEqual(mockSessions);
    });

    it('supporta Date objects normalizzandole a Europe/Rome', async () => {
      mockQueryResult = { data: [], error: null };
      const d1 = new Date('2026-10-12T10:00:00Z');
      const d2 = new Date('2026-10-18T10:00:00Z');

      await getPlannedSessionsList(d1, d2);

      const expectedStart = getLocalDateStr(d1);
      const expectedEnd = getLocalDateStr(d2);
      expect(queryTracker.filters).toContainEqual({ op: 'gte', col: 'date', val: expectedStart });
      expect(queryTracker.filters).toContainEqual({ op: 'lte', col: 'date', val: expectedEnd });
    });

    it('solleva eccezione in caso di errore da Supabase', async () => {
      mockQueryResult = { data: null, error: new Error('Database connection failed') };
      await expect(getPlannedSessionsList('2026-10-12', '2026-10-18')).rejects.toThrow('Database connection failed');
    });
  });

  describe('3. getPlannedSessionForDate', () => {
    it('restituisce null se l\'utente non è autenticato', async () => {
      mockUser = null;
      const res = await getPlannedSessionForDate('2026-10-12');
      expect(res).toBeNull();
    });

    it('utilizza la data odierna in fuso Europe/Rome se dateStr viene omesso', async () => {
      const todayStr = getLocalDateStr(new Date());
      mockSingleResult = { data: { id: 'today-sess', date: todayStr, type: 'lungo' }, error: null };

      const res = await getPlannedSessionForDate();

      expect(queryTracker.filters).toContainEqual({ op: 'eq', col: 'date', val: todayStr });
      expect(queryTracker.orders).toContainEqual({ col: 'is_key_session', options: { ascending: false } });
      expect(queryTracker.orders).toContainEqual({ col: 'created_at', options: { ascending: false } });
      expect(res).toEqual({ id: 'today-sess', date: todayStr, type: 'lungo' });
    });

    it('normalizza date fornite come stringa o Date object', async () => {
      mockSingleResult = { data: { id: 's-date', date: '2026-10-15', type: 'facile' }, error: null };

      const res = await getPlannedSessionForDate('15/10/2026');
      expect(queryTracker.filters).toContainEqual({ op: 'eq', col: 'date', val: '2026-10-15' });
      expect(res).toBeDefined();
    });

    it('restituisce null e non lancia se la query ritorna un errore generico', async () => {
      mockSingleResult = { data: null, error: { message: 'Row not found or query error' } };
      const res = await getPlannedSessionForDate('2026-10-15');
      expect(res).toBeNull();
    });
  });

  describe('4. savePlannedSession', () => {
    it('lancia errore se i dati della seduta mancano o non sono un oggetto', async () => {
      await expect(savePlannedSession(null)).rejects.toThrow(/non validi o mancanti/i);
      await expect(savePlannedSession(undefined)).rejects.toThrow(/non validi o mancanti/i);
    });

    it('lancia errore se l\'utente non è autenticato', async () => {
      mockUser = null;
      await expect(savePlannedSession({ date: '2026-10-15', type: 'facile' })).rejects.toThrow(/non autenticato/i);
    });

    it('valida i tipi semantici ed inserisce una nuova seduta notificando i listener', async () => {
      const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
      const insertedSession = {
        id: 'new-session-id',
        user_id: 'user-athena-123',
        date: '2026-10-15',
        type: 'facile',
        target_km: 10.5,
        target_min: 55,
        is_key_session: true,
        expected_rpe: 4,
        description: 'Corsa rigenerante',
        source: 'manual'
      };
      mockSingleResult = { data: insertedSession, error: null };

      const res = await savePlannedSession({
        date: '2026-10-15',
        type: 'Corsa Facile Rigenerante', // Tipo normalizzato a 'facile'
        target_km: '10,5', // virgola convertita a float
        target_min: '55',
        is_key_session: 'si', // stringa 'si' convertita a boolean true
        expected_rpe: '4',
        description: '  Corsa rigenerante  '
      });

      expect(queryTracker.action).toBe('insert');
      expect(queryTracker.payload).toEqual({
        user_id: 'user-athena-123',
        date: '2026-10-15',
        type: 'facile',
        description: 'Corsa rigenerante',
        target_min: 55,
        target_km: 10.5,
        is_key_session: true,
        expected_rpe: 4,
        source: 'manual'
      });
      expect(res).toEqual(insertedSession);
      expect(dispatchSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'planned-sessions-updated',
          detail: {
            action: 'create',
            session: insertedSession,
            date: '2026-10-15'
          }
        })
      );
      dispatchSpy.mockRestore();
    });

    it('aggiorna la seduta esistente quando è presente sessionData.id', async () => {
      const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
      const updatedSession = {
        id: 'existing-id-789',
        user_id: 'user-athena-123',
        date: '2026-10-16',
        type: 'soglia',
        target_km: 12,
        target_min: 60,
        is_key_session: true,
        expected_rpe: 8,
        description: 'Medio a ritmo gara',
        source: 'pacer'
      };
      mockSingleResult = { data: updatedSession, error: null };

      const res = await savePlannedSession({
        id: 'existing-id-789',
        date: '2026-10-16',
        type: 'soglia',
        target_km: 12,
        target_min: 60,
        is_key_session: true,
        expected_rpe: 8,
        description: 'Medio a ritmo gara',
        source: 'pacer'
      });

      expect(queryTracker.action).toBe('update');
      expect(queryTracker.filters).toContainEqual({ op: 'eq', col: 'id', val: 'existing-id-789' });
      expect(queryTracker.filters).toContainEqual({ op: 'eq', col: 'user_id', val: 'user-athena-123' });
      expect(res).toEqual(updatedSession);
      expect(dispatchSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'planned-sessions-updated',
          detail: {
            action: 'update',
            id: 'existing-id-789',
            session: updatedSession,
            date: '2026-10-16'
          }
        })
      );
      dispatchSpy.mockRestore();
    });

    it('rifiuta date o tipi non validi tramite validazione Zod', async () => {
      await expect(savePlannedSession({
        date: 'data-sbagliata',
        type: 'facile'
      })).rejects.toThrow();

      await expect(savePlannedSession({
        date: '2026-10-15',
        type: 'tipo-inesistente-xyz'
      })).rejects.toThrow(/Tipo sessione non valido/i);

      await expect(savePlannedSession({
        date: '2026-10-15',
        type: 'facile',
        expected_rpe: 15 // fuori range 1-10
      })).rejects.toThrow();
    });
  });

  describe('5. reschedulePlannedSession', () => {
    it('lancia errore se manca l\'id o la nuova data', async () => {
      await expect(reschedulePlannedSession(null, '2026-10-20')).rejects.toThrow(/ID seduta mancante/i);
      await expect(reschedulePlannedSession('id-123', null)).rejects.toThrow(/Nuova data mancante/i);
    });

    it('lancia errore se l\'utente non è autenticato', async () => {
      mockUser = null;
      await expect(reschedulePlannedSession('id-123', '2026-10-20')).rejects.toThrow(/non autenticato/i);
    });

    it('sposta correttamente la data della seduta e notifica l\'evento', async () => {
      const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
      const rescheduledData = {
        id: 'session-to-move-456',
        user_id: 'user-athena-123',
        date: '2026-10-22',
        type: 'lungo'
      };
      mockSingleResult = { data: rescheduledData, error: null };

      const res = await reschedulePlannedSession('session-to-move-456', '22/10/2026');

      expect(queryTracker.action).toBe('update');
      expect(queryTracker.payload).toEqual({ date: '2026-10-22' });
      expect(queryTracker.filters).toContainEqual({ op: 'eq', col: 'id', val: 'session-to-move-456' });
      expect(queryTracker.filters).toContainEqual({ op: 'eq', col: 'user_id', val: 'user-athena-123' });
      expect(res).toEqual(rescheduledData);

      expect(dispatchSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'planned-sessions-updated',
          detail: {
            action: 'reschedule',
            id: 'session-to-move-456',
            newDate: '2026-10-22',
            session: rescheduledData
          }
        })
      );
      dispatchSpy.mockRestore();
    });

    it('rifiuta una nuova data non valida', async () => {
      await expect(reschedulePlannedSession('id-123', 'invalid-date-format')).rejects.toThrow(/Data non valida/i);
      await expect(reschedulePlannedSession('id-123', '2026-02-31')).rejects.toThrow(/Data di calendario non valida/i);
    });
  });

  describe('6. deletePlannedSession', () => {
    it('lancia errore se manca l\'id', async () => {
      await expect(deletePlannedSession(null)).rejects.toThrow(/ID seduta mancante/i);
    });

    it('lancia errore se l\'utente non è autenticato', async () => {
      mockUser = null;
      await expect(deletePlannedSession('sess-del-123')).rejects.toThrow(/non autenticato/i);
    });

    it('elimina la seduta per utente ed emette evento planned-sessions-updated', async () => {
      const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
      mockQueryResult = { error: null };

      const res = await deletePlannedSession('sess-del-123');

      expect(queryTracker.action).toBe('delete');
      expect(queryTracker.filters).toContainEqual({ op: 'eq', col: 'id', val: 'sess-del-123' });
      expect(queryTracker.filters).toContainEqual({ op: 'eq', col: 'user_id', val: 'user-athena-123' });
      expect(res).toBe(true);

      expect(dispatchSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'planned-sessions-updated',
          detail: {
            action: 'delete',
            id: 'sess-del-123'
          }
        })
      );
      dispatchSpy.mockRestore();
    });

    it('solleva eccezione se la cancellazione fallisce sul database', async () => {
      const deleteBuilder = {
        eq: vi.fn(() => deleteBuilder),
        then: (resolve) => resolve({ error: new Error('RLS policy violation') })
      };
      supabase.from.mockReturnValueOnce({
        delete: vi.fn(() => deleteBuilder)
      });

      await expect(deletePlannedSession('sess-err')).rejects.toThrow('RLS policy violation');
    });
  });

  describe('7. Allineamento temporale Europe/Rome e compatibilità Today', () => {
    it('garantisce che una seduta pianificata o spostata a oggi corrisponda a getLocalDateStr(new Date())', async () => {
      const todayStr = getLocalDateStr(new Date());

      mockSingleResult = {
        data: {
          id: 'today-workout',
          date: todayStr,
          type: 'soglia',
          target_km: 10,
          is_key_session: true
        },
        error: null
      };

      const session = await getPlannedSessionForDate();
      expect(session).toBeDefined();
      expect(session.date).toBe(todayStr);
      expect(queryTracker.filters).toContainEqual({ op: 'eq', col: 'date', val: todayStr });
    });
  });
});
