import { describe, it, expect, beforeEach, vi } from 'vitest';

// Setup mock storage, window, and navigator for Node environment
const store = {};
const mockLocalStorage = {
  getItem: (key) => (key in store ? store[key] : null),
  setItem: (key, value) => { store[key] = String(value); },
  removeItem: (key) => { delete store[key]; },
  clear: () => { Object.keys(store).forEach(k => delete store[k]); },
};

globalThis.localStorage = mockLocalStorage;

const listeners = {};
globalThis.window = {
  localStorage: mockLocalStorage,
  dispatchEvent: vi.fn((event) => {
    const list = listeners[event.type] || [];
    list.forEach(cb => cb(event));
    return true;
  }),
  addEventListener: vi.fn((type, cb) => {
    if (!listeners[type]) listeners[type] = [];
    listeners[type].push(cb);
  }),
  removeEventListener: vi.fn((type, cb) => {
    if (!listeners[type]) return;
    listeners[type] = listeners[type].filter(fn => fn !== cb);
  }),
};

if (!globalThis.navigator) {
  globalThis.navigator = {};
}
Object.defineProperty(globalThis.navigator, 'onLine', {
  value: true,
  writable: true,
  configurable: true
});

globalThis.CustomEvent = class CustomEvent {
  constructor(type, init = {}) {
    this.type = type;
    this.detail = init.detail;
  }
};

import {
  getOfflineQueue,
  enqueueOfflineItem,
  dequeueOfflineItem,
  clearOfflineQueue,
  getOfflineQueueCount,
  isNetworkError,
  flushOfflineQueue,
  initOfflineSyncListener,
  OFFLINE_QUEUE_EVENT
} from './offlineQueue';

describe('Universal Offline Queue (Robustezza Offline Totale)', () => {
  beforeEach(() => {
    mockLocalStorage.clear();
    Object.keys(listeners).forEach(k => delete listeners[k]);
    globalThis.navigator.onLine = true;
    vi.restoreAllMocks();
  });

  describe('Operazioni Base della Coda', () => {
    it('restituisce un array vuoto se la coda non contiene elementi', () => {
      expect(getOfflineQueue()).toEqual([]);
      expect(getOfflineQueueCount()).toBe(0);
    });

    it('accoda un elemento con id univoco e timestamp ISO', () => {
      const item = enqueueOfflineItem('daily_log', { sleep_q: 4, legs: 5 });
      expect(item.id).toMatch(/^offline_\d+_/);
      expect(item.type).toBe('daily_log');
      expect(item.payload).toEqual({ sleep_q: 4, legs: 5 });
      expect(new Date(item.timestamp).getTime()).not.toBeNaN();

      const queue = getOfflineQueue();
      expect(queue.length).toBe(1);
      expect(queue[0].id).toBe(item.id);
      expect(getOfflineQueueCount()).toBe(1);
    });

    it('rimuove un elemento specifico dalla coda con dequeueOfflineItem', () => {
      const item1 = enqueueOfflineItem('daily_log', { sleep_q: 3 });
      const item2 = enqueueOfflineItem('session_log', { rpe: 7 });

      expect(getOfflineQueueCount()).toBe(2);
      dequeueOfflineItem(item1.id);

      const remaining = getOfflineQueue();
      expect(remaining.length).toBe(1);
      expect(remaining[0].id).toBe(item2.id);
    });

    it('svuota completamente la coda con clearOfflineQueue', () => {
      enqueueOfflineItem('daily_log', { sleep_q: 3 });
      enqueueOfflineItem('decision', { user_decision: 'confermata' });

      expect(getOfflineQueueCount()).toBe(2);
      clearOfflineQueue();
      expect(getOfflineQueueCount()).toBe(0);
      expect(getOfflineQueue()).toEqual([]);
    });

    it('emette l\'evento window offline-queue-changed all\'aggiunta e rimozione', () => {
      const listener = vi.fn();
      window.addEventListener(OFFLINE_QUEUE_EVENT, listener);

      const item = enqueueOfflineItem('daily_log', { sleep_q: 5 });
      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener.mock.calls[0][0].detail.count).toBe(1);

      dequeueOfflineItem(item.id);
      expect(listener).toHaveBeenCalledTimes(2);
      expect(listener.mock.calls[1][0].detail.count).toBe(0);

      window.removeEventListener(OFFLINE_QUEUE_EVENT, listener);
    });
  });

  describe('isNetworkError (Rilevamento Errori di Rete)', () => {
    it('rileva se il browser è offline (navigator.onLine === false)', () => {
      globalThis.navigator.onLine = false;

      expect(isNetworkError(new Error('Qualsiasi errore'))).toBe(true);
      expect(isNetworkError(null)).toBe(true);

      globalThis.navigator.onLine = true;
    });

    it('rileva TypeError: Failed to fetch', () => {
      const fetchError = new TypeError('Failed to fetch');
      expect(isNetworkError(fetchError)).toBe(true);
    });

    it('rileva NetworkError o connection failure', () => {
      expect(isNetworkError(new Error('NetworkError: Connection refused'))).toBe(true);
      expect(isNetworkError(new Error('Database connection failed'))).toBe(true);
      expect(isNetworkError(new Error('Network request failed'))).toBe(true);
      expect(isNetworkError(new Error('Load failed'))).toBe(true);
    });

    it('non segnala errori di validazione logica o autorizzazione', () => {
      expect(isNetworkError(new Error('Utente non autenticato'))).toBe(false);
      expect(isNetworkError(new Error('Invalid RPE: expected integer'))).toBe(false);
      expect(isNetworkError(new Error('Row not found'))).toBe(false);
    });
  });

  describe('flushOfflineQueue (Esecuzione Ordinata Handler)', () => {
    it('svuota con successo elementi di tipo daily_log e session_log (retrocompatibilità)', async () => {
      enqueueOfflineItem('daily_log', { sleep_q: 5, date: '2026-10-20' });
      enqueueOfflineItem('session_log', { rpe: 6, date: '2026-10-20' });

      const mockSaveDaily = vi.fn().mockResolvedValue({ id: 'dl_1' });
      const mockSaveSession = vi.fn().mockResolvedValue({ id: 'sl_1' });

      const result = await flushOfflineQueue(mockSaveDaily, mockSaveSession);

      expect(result.synced).toBe(2);
      expect(result.failed).toBe(0);
      expect(mockSaveDaily).toHaveBeenCalledWith({ sleep_q: 5, date: '2026-10-20' });
      expect(mockSaveSession).toHaveBeenCalledWith({ rpe: 6, date: '2026-10-20' });
      expect(getOfflineQueueCount()).toBe(0);
    });

    it('supporta la mappa di handler per decisioni e piano d\'allenamento', async () => {
      enqueueOfflineItem('decision', { suggested_color: 'green', user_decision: 'confermata' });
      enqueueOfflineItem('save_planned_session', { date: '2026-10-21', type: 'medio' });
      enqueueOfflineItem('reschedule_planned_session', { id: 'sess_1', newDate: '2026-10-22' });
      enqueueOfflineItem('delete_planned_session', { id: 'sess_2' });
      enqueueOfflineItem('link_planned_session', { activityId: 'act_1', plannedId: 'sess_1' });
      enqueueOfflineItem('unlink_planned_session', { plannedId: 'sess_1' });

      const handlers = {
        saveDecision: vi.fn().mockResolvedValue({ id: 'dec_1' }),
        savePlannedSession: vi.fn().mockResolvedValue({ id: 'ps_1' }),
        reschedulePlannedSession: vi.fn().mockResolvedValue({ id: 'sess_1' }),
        deletePlannedSession: vi.fn().mockResolvedValue(true),
        linkActivityToPlannedSession: vi.fn().mockResolvedValue({ id: 'link_1' }),
        unlinkPlannedSession: vi.fn().mockResolvedValue(true)
      };

      const result = await flushOfflineQueue(handlers);

      expect(result.synced).toBe(6);
      expect(result.failed).toBe(0);
      expect(handlers.saveDecision).toHaveBeenCalled();
      expect(handlers.savePlannedSession).toHaveBeenCalled();
      expect(handlers.reschedulePlannedSession).toHaveBeenCalledWith('sess_1', '2026-10-22');
      expect(handlers.deletePlannedSession).toHaveBeenCalledWith('sess_2');
      expect(handlers.linkActivityToPlannedSession).toHaveBeenCalled();
      expect(handlers.unlinkPlannedSession).toHaveBeenCalledWith('sess_1');
      expect(getOfflineQueueCount()).toBe(0);
    });

    it('mantiene nella coda gli elementi che falliscono senza bloccare gli altri', async () => {
      const itemFail = enqueueOfflineItem('daily_log', { sleep_q: 1 });
      enqueueOfflineItem('decision', { user_decision: 'riposo' });

      const handlers = {
        saveDailyLog: vi.fn().mockRejectedValue(new Error('Server ancora non raggiungibile')),
        saveDecision: vi.fn().mockResolvedValue({ id: 'dec_ok' })
      };

      const result = await flushOfflineQueue(handlers);

      expect(result.synced).toBe(1);
      expect(result.failed).toBe(1);

      const queue = getOfflineQueue();
      expect(queue.length).toBe(1);
      expect(queue[0].id).toBe(itemFail.id);
    });
  });

  describe('initOfflineSyncListener (Auto-sync al ritorno del segnale)', () => {
    it('registra l\'evento online e rilascia il cleanup', () => {
      const addSpy = vi.spyOn(window, 'addEventListener');
      const removeSpy = vi.spyOn(window, 'removeEventListener');

      const cleanup = initOfflineSyncListener();
      expect(addSpy).toHaveBeenCalledWith('online', expect.any(Function));

      cleanup();
      expect(removeSpy).toHaveBeenCalledWith('online', expect.any(Function));
    });
  });
});
