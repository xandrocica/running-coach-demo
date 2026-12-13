import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getWeekBounds, addDays, getLocalDateStr } from './dateUtils';
import { 
  PlannedSessionInputSchema, 
  savePlannedSession, 
  reschedulePlannedSession, 
  deletePlannedSession 
} from './trainingPlanService';

// Setup mock global window & CustomEvent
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
    dispatchEvent: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn()
  };
}

let mockUser = { id: 'test-user-uuid' };
let tracker = {};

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
        tracker.tableName = tableName;
        tracker.actions = [];
        tracker.filters = [];

        const builder = {
          select: vi.fn(() => builder),
          insert: vi.fn((payload) => {
            tracker.actions.push({ action: 'insert', payload });
            return builder;
          }),
          update: vi.fn((payload) => {
            tracker.actions.push({ action: 'update', payload });
            return builder;
          }),
          delete: vi.fn(() => {
            tracker.actions.push({ action: 'delete' });
            return builder;
          }),
          eq: vi.fn((col, val) => {
            tracker.filters.push({ col, val });
            return builder;
          }),
          order: vi.fn(() => builder),
          single: vi.fn(async () => {
            const lastAction = tracker.actions[tracker.actions.length - 1];
            return {
              data: {
                id: lastAction?.payload?.id || 'mock-session-id-123',
                ...lastAction?.payload
              },
              error: null
            };
          }),
          then: vi.fn((resolve) => resolve({ data: null, error: null }))
        };

        return builder;
      })
    }
  };
});

describe('TrainingPlanView - Logica di Dominio e Microciclo Settimanale a 7 Giorni', () => {
  beforeEach(() => {
    tracker = {};
    vi.clearAllMocks();
  });

  it('calcola esattamente 7 giorni (LUN - DOM) per la settimana con getWeekBounds e addDays', () => {
    const baseDate = new Date('2026-10-14T12:00:00Z'); // Mercoledì
    const bounds = getWeekBounds(baseDate);

    expect(bounds.week_start).toBe('2026-10-12'); // Lunedì
    expect(bounds.week_end).toBe('2026-10-18');   // Domenica

    const days = [];
    const dayNames = ['LUN', 'MAR', 'MER', 'GIO', 'VEN', 'SAB', 'DOM'];
    for (let i = 0; i < 7; i++) {
      days.push({
        name: dayNames[i],
        date: addDays(bounds.week_start, i)
      });
    }

    expect(days).toHaveLength(7);
    expect(days[0]).toEqual({ name: 'LUN', date: '2026-10-12' });
    expect(days[1]).toEqual({ name: 'MAR', date: '2026-10-13' });
    expect(days[2]).toEqual({ name: 'MER', date: '2026-10-14' });
    expect(days[3]).toEqual({ name: 'GIO', date: '2026-10-15' });
    expect(days[4]).toEqual({ name: 'VEN', date: '2026-10-16' });
    expect(days[5]).toEqual({ name: 'SAB', date: '2026-10-17' });
    expect(days[6]).toEqual({ name: 'DOM', date: '2026-10-18' });
  });

  it('valida e formatta correttamente una seduta inserita con il form ibrido', () => {
    const rawInput = {
      date: '2026-10-15',
      type: 'soglia',
      target_km: '12.5',
      target_min: '60',
      expected_rpe: '7',
      is_key_session: true,
      description: '[Ritmo: 4\'10"/km] 3km risc + 3x2000m rec 400m + 2km def'
    };

    const parsed = PlannedSessionInputSchema.parse(rawInput);
    expect(parsed.date).toBe('2026-10-15');
    expect(parsed.type).toBe('soglia');
    expect(parsed.target_km).toBe(12.5);
    expect(parsed.target_min).toBe(60);
    expect(parsed.expected_rpe).toBe(7);
    expect(parsed.is_key_session).toBe(true);
    expect(parsed.description).toContain('[Ritmo: 4\'10"/km]');
  });

  it('salva una nuova seduta ed emette l\'evento planned-sessions-updated per sincronizzare la vista Oggi', async () => {
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');

    const result = await savePlannedSession({
      date: '2026-10-15',
      type: 'facile',
      target_km: 10,
      target_min: 50,
      expected_rpe: 5,
      description: 'Corsa rigenerante'
    });

    expect(result).toBeDefined();
    expect(dispatchSpy).toHaveBeenCalled();
    const event = dispatchSpy.mock.calls.find(call => call[0].type === 'planned-sessions-updated')?.[0];
    expect(event).toBeDefined();
    expect(event.detail.action).toBe('create');
  });

  it('riprogramma una seduta ad una nuova data ed emette l\'evento per la sincronizzazione immediata', async () => {
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');

    const updated = await reschedulePlannedSession('mock-session-id-123', '2026-10-16');

    expect(updated).toBeDefined();
    expect(tracker.actions.some(a => a.action === 'update' && a.payload.date === '2026-10-16')).toBe(true);
    expect(dispatchSpy).toHaveBeenCalled();
    const event = dispatchSpy.mock.calls.find(call => call[0].type === 'planned-sessions-updated')?.[0];
    expect(event).toBeDefined();
    expect(event.detail.action).toBe('reschedule');
    expect(event.detail.newDate).toBe('2026-10-16');
  });

  it('elimina una seduta pianificata ed emette l\'evento di aggiornamento', async () => {
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');

    const success = await deletePlannedSession('mock-session-id-123');

    expect(success).toBe(true);
    expect(tracker.actions.some(a => a.action === 'delete')).toBe(true);
    expect(dispatchSpy).toHaveBeenCalled();
    const event = dispatchSpy.mock.calls.find(call => call[0].type === 'planned-sessions-updated')?.[0];
    expect(event).toBeDefined();
    expect(event.detail.action).toBe('delete');
  });
});
