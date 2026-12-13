/**
 * Modulo per la gestione della sincronizzazione automatica in background con Intervals.icu.
 * Gestisce preferenze, cache locale, intervalli minimi e formattazione dello stato.
 * Conforme al protocollo di self-coaching.
 */

import { supabase } from './supabase';
import { getCachedAuthUser } from './authHelper';
import { formatDate, formatDateTime } from './dateUtils';

export const STORAGE_KEYS = {
  ENABLED: 'athena_autosync_enabled',
  INTERVAL: 'athena_autosync_interval_minutes',
  LAST_TIME: 'athena_autosync_last_time',
  LAST_RESULT: 'athena_autosync_last_result',
  CREDS_PRESENT: 'athena_intervals_creds_present',
};

export const DEFAULT_SYNC_INTERVAL_MINUTES = 30;

export const SYNC_INTERVAL_OPTIONS = [
  { value: 15, label: '15 minuti' },
  { value: 30, label: '30 minuti (consigliato)' },
  { value: 60, label: '1 ora' },
  { value: 120, label: '2 ore' },
];

/**
 * Accesso sicuro a LocalStorage con gestione fallback
 */
export function safeGetItem(key, fallback = null) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const val = window.localStorage.getItem(key);
    return val !== null ? val : fallback;
  } catch (err) {
    console.warn(`[autoSync] Impossibile leggere ${key} da localStorage:`, err);
    return fallback;
  }
}

export function safeSetItem(key, val) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, val);
  } catch (err) {
    console.warn(`[autoSync] Impossibile scrivere ${key} in localStorage:`, err);
  }
}

/**
 * Legge la configurazione corrente dell'AutoSync
 * @returns {{ enabled: boolean, intervalMinutes: number, lastSyncTime: string|null, lastSyncResult: object|null }}
 */
export function getAutoSyncSettings() {
  const rawEnabled = safeGetItem(STORAGE_KEYS.ENABLED, 'true');
  const enabled = rawEnabled === 'true' || rawEnabled === true;

  const rawInterval = safeGetItem(STORAGE_KEYS.INTERVAL, String(DEFAULT_SYNC_INTERVAL_MINUTES));
  const parsedInterval = parseInt(rawInterval, 10);
  const intervalMinutes = isNaN(parsedInterval) || parsedInterval <= 0 ? DEFAULT_SYNC_INTERVAL_MINUTES : parsedInterval;

  const lastSyncTime = safeGetItem(STORAGE_KEYS.LAST_TIME, null);

  let lastSyncResult = null;
  const rawResult = safeGetItem(STORAGE_KEYS.LAST_RESULT, null);
  if (rawResult) {
    try {
      lastSyncResult = JSON.parse(rawResult);
    } catch {
      lastSyncResult = null;
    }
  }

  return {
    enabled,
    intervalMinutes,
    lastSyncTime,
    lastSyncResult,
  };
}

/**
 * Imposta l'attivazione della sincronizzazione automatica
 * @param {boolean} enabled 
 */
export function setAutoSyncEnabled(enabled) {
  const isEnabled = Boolean(enabled);
  safeSetItem(STORAGE_KEYS.ENABLED, String(isEnabled));
  notifySettingsChanged();
  return isEnabled;
}

/**
 * Imposta l'intervallo minimo tra due sincronizzazioni in minuti
 * @param {number} minutes 
 */
export function setAutoSyncInterval(minutes) {
  const num = parseInt(minutes, 10);
  const val = isNaN(num) || num <= 0 ? DEFAULT_SYNC_INTERVAL_MINUTES : num;
  safeSetItem(STORAGE_KEYS.INTERVAL, String(val));
  notifySettingsChanged();
  return val;
}

/**
 * Notifica i componenti in ascolto sulla modifica delle impostazioni
 */
function notifySettingsChanged() {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent('athena:autosync_settings_changed', {
        detail: getAutoSyncSettings(),
      }));
    } catch {
      // Ignora errori browser legacy
    }
  }
}

/**
 * Salva l'esito dell'ultima sincronizzazione e notifica i listener
 * @param {Object} result - Risultato restituito dall'API o dal sync
 * @returns {Object} Oggetto con timestamp e statistiche salvate
 */
export function saveSyncResult(result = {}) {
  const now = new Date().toISOString();
  const summary = {
    timestamp: now,
    ok: Boolean(result?.ok),
    synced_wellness: result?.synced_wellness || 0,
    synced_activities: result?.synced_activities || 0,
    message: result?.message || (result?.ok ? 'Sincronizzazione riuscita' : 'Errore sincronizzazione'),
    error: result?.error || null,
  };

  safeSetItem(STORAGE_KEYS.LAST_TIME, now);
  safeSetItem(STORAGE_KEYS.LAST_RESULT, JSON.stringify(summary));

  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent('athena:autosync_completed', {
        detail: summary,
      }));
    } catch {
      // Ignora errori browser
    }
  }

  return summary;
}

/**
 * Valuta se è necessario eseguire una sincronizzazione automatica in background
 * @param {Object} [params]
 * @param {boolean} [params.enabled]
 * @param {number} [params.intervalMinutes]
 * @param {string|null} [params.lastSyncTime]
 * @param {boolean} [params.isOnline]
 * @returns {boolean}
 */
export function shouldPerformAutoSync({
  enabled = true,
  intervalMinutes = DEFAULT_SYNC_INTERVAL_MINUTES,
  lastSyncTime = null,
  isOnline = true,
} = {}) {
  // Se offline, non tentare
  if (isOnline === false) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;

  // Se disattivato dall'utente, non procedere
  if (enabled === false) return false;

  // Se non è mai stato sincronizzato, è opportuno sincronizzare
  if (!lastSyncTime) return true;

  const lastMs = new Date(lastSyncTime).getTime();
  if (isNaN(lastMs)) return true;

  const elapsedMs = Date.now() - lastMs;
  const thresholdMs = (intervalMinutes || DEFAULT_SYNC_INTERVAL_MINUTES) * 60 * 1000;

  return elapsedMs >= thresholdMs;
}

/**
 * Verifica la presenza delle credenziali Intervals.icu (in cache locale o su Supabase)
 * @param {boolean} [forceRefresh=false]
 * @returns {Promise<{ hasCredentials: boolean, athleteId?: string }>}
 */
export async function checkIntervalsCredentials(forceRefresh = false) {
  // Controlla cache locale positiva se disponibile e non forzato il refresh
  if (!forceRefresh) {
    const cached = safeGetItem(STORAGE_KEYS.CREDS_PRESENT);
    // Solo un valore 'true' certo può essere riutilizzato in cache rapida;
    // se è 'false' o assente, ri-verifichiamo sempre con Supabase per evitare falsi negativi persistenti
    if (cached === 'true') {
      return { hasCredentials: true };
    }
  }

  try {
    const user = await getCachedAuthUser();
    if (!user) {
      safeSetItem(STORAGE_KEYS.CREDS_PRESENT, 'false');
      return { hasCredentials: false };
    }

    const { data, error } = await supabase
      .from('athlete_settings')
      .select('intervals_athlete_id, intervals_connected, intervals_api_key')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error || !data) {
      safeSetItem(STORAGE_KEYS.CREDS_PRESENT, 'false');
      return { hasCredentials: false };
    }

    const hasCreds = Boolean(
      data.intervals_connected || (data.intervals_athlete_id && data.intervals_api_key)
    );
    safeSetItem(STORAGE_KEYS.CREDS_PRESENT, hasCreds ? 'true' : 'false');
    return {
      hasCredentials: hasCreds,
      athleteId: data.intervals_athlete_id || null,
    };
  } catch (err) {
    console.warn('[autoSync] Errore verifica credenziali:', err);
    // Fallback: se errore di rete, controlla se c'era una cache precedente
    const cached = safeGetItem(STORAGE_KEYS.CREDS_PRESENT);
    return { hasCredentials: cached === 'true' };
  }
}

/**
 * Formatta un orario relativo per il badge (microcopy sobrio e pulito)
 * Es. "adesso", "2m fa", "45m fa", "Oggi 15:30", "Ieri 20:10", "12 mar"
 * @param {string|Date|null} timestamp 
 * @returns {string}
 */
export function formatRelativeSyncTime(timestamp) {
  if (!timestamp) return 'Non sincronizzato';

  const date = timestamp instanceof Date ? timestamp : new Date(timestamp);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();

  if (isNaN(diffMs) || diffMs < 0) {
    return 'Adesso';
  }

  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHours = Math.floor(diffMin / 60);

  if (diffSec < 45) {
    return 'Adesso';
  }
  if (diffMin < 60) {
    return `${diffMin}m fa`;
  }
  if (diffHours < 24) {
    // Se oggi, mostra orario o ore fa
    const isSameDay = date.getDate() === now.getDate() &&
      date.getMonth() === now.getMonth() &&
      date.getFullYear() === now.getFullYear();

    if (isSameDay) {
      const timeStr = date.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
      return `Oggi ${timeStr}`;
    }
    return `${diffHours}h fa`;
  }

  // Oltre 24 ore
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const isYesterday = date.getDate() === yesterday.getDate() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getFullYear() === yesterday.getFullYear();

  if (isYesterday) {
    const timeStr = date.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    return `Ieri ${timeStr}`;
  }

  return formatDateTime(date);
}

/**
 * Formatta una data esatta per la scheda impostazioni
 * Es: "07-10-2026 21:15"
 * @param {string|Date|null} timestamp 
 * @returns {string}
 */
export function formatExactSyncTime(timestamp) {
  if (!timestamp) return 'Nessuna sincronizzazione recente';
  const date = timestamp instanceof Date ? timestamp : new Date(timestamp);
  if (isNaN(date.getTime())) return 'Nessuna sincronizzazione recente';

  return formatDateTime(date);
}
