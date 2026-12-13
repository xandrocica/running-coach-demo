/**
 * Coda di sincronizzazione offline universale (LocalStorage + Web Locks mutex + Dead-Letter + Temp-ID mapping)
 * Conforme ai requisiti Offline-First della PWA, ADR-01 e Registry Pattern.
 */

const STORAGE_KEY = 'athena_offline_sync_queue_v1';
const DEAD_LETTER_KEY = 'athena_offline_dead_letter_v1';
const MAX_RETRIES = 5;

export const OFFLINE_QUEUE_EVENT = 'offline-queue-changed';

const actionHandlers = new Map();
let isFlushingInMemory = false;

export function registerOfflineActionHandler(type, handlerFn) {
  if (type && typeof handlerFn === 'function') {
    actionHandlers.set(type, handlerFn);
  }
}

function emitQueueChanged(queue) {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(
        new CustomEvent(OFFLINE_QUEUE_EVENT, {
          detail: { count: queue.length, queue },
        })
      );
    } catch {
      // Ignora errori in ambienti di test privi di CustomEvent completo
    }
  }
}

export function isNetworkError(err) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (!err) return false;
  const msg = (err.message || String(err)).toLowerCase();
  const name = (err.name || '').toLowerCase();

  return (
    (name === 'typeerror' && (msg.includes('fetch') || msg.includes('network'))) ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('connection failed') ||
    msg.includes('offline') ||
    msg.includes('load failed') ||
    msg.includes('network request failed')
  );
}

function isPermanentError(err) {
  if (!err || isNetworkError(err)) return false;
  const code = String(err.code || err.status || '');
  // Errori Postgres di sintassi/UUID/vincoli o HTTP 400/404/422 non si risolvono con retry infiniti
  return ['22P02', '23502', '23503', '23514', '400', '404', '422'].includes(code);
}

function saveQueueRaw(queue) {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
  }
  emitQueueChanged(queue);
}

export function getOfflineQueue() {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item.id === 'string' && typeof item.type === 'string');
  } catch (err) {
    console.warn('Errore lettura coda offline:', err);
    return [];
  }
}

export function getDeadLetterQueue() {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(DEAD_LETTER_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function clearDeadLetterQueue() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(DEAD_LETTER_KEY);
    }
  } catch {
    // ignore
  }
}

function pushDeadLetter(item, reason) {
  try {
    if (typeof localStorage === 'undefined') return;
    const dl = getDeadLetterQueue();
    dl.push({ ...item, failedAt: new Date().toISOString(), lastError: String(reason || 'Errore permanente') });
    // Mantieni al massimo gli ultimi 30 record falliti
    localStorage.setItem(DEAD_LETTER_KEY, JSON.stringify(dl.slice(-30)));
  } catch {
    // ignore
  }
}

export function getOfflineQueueCount() {
  return getOfflineQueue().length;
}

export function enqueueOfflineItem(type, payload) {
  const queue = getOfflineQueue();
  const newItem = {
    id: `offline_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`,
    type,
    payload,
    retries: 0,
    timestamp: new Date().toISOString(),
  };
  queue.push(newItem);
  try {
    saveQueueRaw(queue);
  } catch (err) {
    console.error('Errore salvataggio elemento in coda offline:', err);
  }
  return newItem;
}

export function dequeueOfflineItem(id) {
  const queue = getOfflineQueue().filter((item) => item.id !== id);
  try {
    saveQueueRaw(queue);
  } catch (err) {
    console.error('Errore dequeue elemento offline:', err);
  }
}

export function clearOfflineQueue() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(STORAGE_KEY);
    }
    emitQueueChanged([]);
  } catch (err) {
    console.error('Errore svuotamento coda offline:', err);
  }
}

/**
 * Risolve eventuali temp ID `offline_sess_*` creati offline usando la mappa ID reale -> server UUID.
 */
function resolveTempId(id, tempIdMap) {
  if (typeof id === 'string' && tempIdMap.has(id)) {
    return tempIdMap.get(id);
  }
  return id;
}

async function runFlushCore(handlersOrDailyLogFn = {}, sessionLogFn = null) {
  const queue = getOfflineQueue();
  if (queue.length === 0) return { synced: 0, failed: 0 };

  let customHandlers = {};
  if (typeof handlersOrDailyLogFn === 'function') {
    customHandlers.daily_log = handlersOrDailyLogFn;
    if (typeof sessionLogFn === 'function') {
      customHandlers.session_log = sessionLogFn;
    }
  } else if (handlersOrDailyLogFn && typeof handlersOrDailyLogFn === 'object') {
    customHandlers = { ...handlersOrDailyLogFn };
  }

  let synced = 0;
  let failed = 0;
  const tempIdMap = new Map();

  for (const item of queue) {
    try {
      const directHandler =
        customHandlers[item.type] ||
        customHandlers[item.type.replace(/_/g, '')] ||
        (item.type === 'decision' && customHandlers.saveDecision) ||
        (item.type === 'daily_log' && customHandlers.saveDailyLog) ||
        (item.type === 'session_log' && customHandlers.saveSessionLog) ||
        (item.type === 'save_planned_session' && customHandlers.savePlannedSession) ||
        (item.type === 'reschedule_planned_session' && customHandlers.reschedulePlannedSession) ||
        (item.type === 'delete_planned_session' && customHandlers.deletePlannedSession) ||
        (item.type === 'link_planned_session' && customHandlers.linkActivityToPlannedSession) ||
        (item.type === 'unlink_planned_session' && customHandlers.unlinkPlannedSession);

      const registeredHandler = actionHandlers.get(item.type);
      const handlerToRun = directHandler || registeredHandler;

      if (typeof handlerToRun !== 'function') {
        console.warn(`Nessun handler registrato per l'operazione offline: ${item.type}`);
        failed++;
        continue;
      }

      let result = null;
      if (item.type === 'reschedule_planned_session') {
        const targetId = resolveTempId(item.payload.id, tempIdMap);
        result = await handlerToRun(targetId, item.payload.newDate);
      } else if (item.type === 'delete_planned_session') {
        const targetId = resolveTempId(item.payload.id, tempIdMap);
        result = await handlerToRun(targetId);
      } else if (item.type === 'unlink_planned_session') {
        const targetId = resolveTempId(item.payload.plannedId, tempIdMap);
        result = await handlerToRun(targetId);
      } else if (item.type === 'link_planned_session') {
        const resolvedPayload = {
          ...item.payload,
          plannedId: resolveTempId(item.payload?.plannedId, tempIdMap),
        };
        result = await handlerToRun(resolvedPayload);
      } else if (item.type === 'save_planned_session') {
        const tempId = item.payload?.tempId || (String(item.payload?.id || '').startsWith('offline_sess_') ? item.payload.id : null);
        const cleanPayload = { ...item.payload };
        if (tempId && cleanPayload.id === tempId) delete cleanPayload.id;
        delete cleanPayload.tempId;
        result = await handlerToRun(cleanPayload);
        if (tempId && result?.id) {
          tempIdMap.set(tempId, result.id);
        }
      } else {
        result = await handlerToRun(item.payload);
      }

      dequeueOfflineItem(item.id);
      synced++;
    } catch (err) {
      console.warn(`Tentativo sync offline fallito per ${item.id} (${item.type}):`, err);
      failed++;

      // Gestione retry cap e dead-letter queue per errori permanenti
      const nextRetries = (item.retries || 0) + 1;
      if (isPermanentError(err) || nextRetries >= MAX_RETRIES) {
        pushDeadLetter({ ...item, retries: nextRetries }, err?.message || String(err));
        dequeueOfflineItem(item.id);
      } else {
        const currentQueue = getOfflineQueue().map((q) =>
          q.id === item.id ? { ...q, retries: nextRetries } : q
        );
        try {
          saveQueueRaw(currentQueue);
        } catch {
          // ignore
        }
      }
    }
  }

  return { synced, failed };
}

/**
 * Sincronizza tutti gli elementi in coda con protezione mutex (in-memory + Web Locks multi-tab).
 */
export async function flushOfflineQueue(handlersOrDailyLogFn = {}, sessionLogFn = null) {
  if (isFlushingInMemory) {
    return { synced: 0, failed: 0, skipped: true };
  }

  const execute = async () => {
    isFlushingInMemory = true;
    try {
      return await runFlushCore(handlersOrDailyLogFn, sessionLogFn);
    } finally {
      isFlushingInMemory = false;
    }
  };

  if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') {
    return navigator.locks.request('athena_offline_queue_flush', { ifAvailable: true }, async (lock) => {
      if (!lock) return { synced: 0, failed: 0, skipped: true };
      return execute();
    });
  }

  return execute();
}

let syncListenerInitialized = false;

export function initOfflineSyncListener(handlers = {}) {
  if (typeof window === 'undefined') return () => {};
  if (syncListenerInitialized) return () => {};

  syncListenerInitialized = true;

  const handleOnline = async () => {
    try {
      await flushOfflineQueue(handlers);
    } catch (err) {
      console.warn("Errore durante flush automatico all'evento online:", err);
    }
  };

  window.addEventListener('online', handleOnline);

  if (typeof navigator !== 'undefined' && navigator.onLine && getOfflineQueueCount() > 0) {
    handleOnline();
  }

  return () => {
    window.removeEventListener('online', handleOnline);
    syncListenerInitialized = false;
  };
}
