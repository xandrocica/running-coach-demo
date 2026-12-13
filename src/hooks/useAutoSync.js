import { useState, useEffect, useCallback, useRef } from 'react';
import { useIntervalsSync } from './useIntervalsSync';
import {
  getAutoSyncSettings,
  setAutoSyncEnabled as setAutoSyncEnabledLib,
  setAutoSyncInterval as setAutoSyncIntervalLib,
  saveSyncResult,
  shouldPerformAutoSync,
  checkIntervalsCredentials,
  formatRelativeSyncTime,
} from '../lib/autoSync';

/**
 * Hook per la sincronizzazione automatica in background con Intervals.icu.
 * Monitora lo stato di connessione, visibility change (sblocco smartphone / focus tab PWA)
 * e gestisce il polling silenzioso non bloccante.
 * 
 * @param {Object} [options]
 * @param {Function} [options.onSyncSuccess] Callback invocato al completamento di un sync con successo
 * @param {boolean} [options.initialCheck=true] Se eseguire il controllo automatico al mount
 * @returns {{
 *   isSyncing: boolean,
 *   lastSyncTime: string|null,
 *   lastSyncRelativeTime: string,
 *   lastSyncResult: Object|null,
 *   error: string|null,
 *   triggerManualSync: (force?: boolean) => Promise<Object>,
 *   autoSyncEnabled: boolean,
 *   setAutoSyncEnabled: (enabled: boolean) => void,
 *   intervalMinutes: number,
 *   setIntervalMinutes: (minutes: number) => void
 * }}
 */
export function useAutoSync(options = {}) {
  const { onSyncSuccess, initialCheck = true } = options;
  const onSyncSuccessRef = useRef(onSyncSuccess);
  onSyncSuccessRef.current = onSyncSuccess;

  // Stato sincronizzazione e impostazioni
  const initialConfig = getAutoSyncSettings();
  const [autoSyncEnabled, setAutoSyncEnabledState] = useState(initialConfig.enabled);
  const [intervalMinutes, setIntervalMinutesState] = useState(initialConfig.intervalMinutes);
  const [lastSyncTime, setLastSyncTime] = useState(initialConfig.lastSyncTime);
  const [lastSyncResult, setLastSyncResult] = useState(initialConfig.lastSyncResult);
  const [lastSyncRelativeTime, setLastSyncRelativeTime] = useState(() => formatRelativeSyncTime(initialConfig.lastSyncTime));
  
  const [isSyncing, setIsSyncing] = useState(false);
  const [error, setError] = useState(null);

  const isSyncingRef = useRef(false);
  const { syncNow } = useIntervalsSync();

  // Aggiorna la dicitura relativa ("Xm fa", "Adesso")
  const refreshRelativeTime = useCallback(() => {
    setLastSyncRelativeTime(formatRelativeSyncTime(lastSyncTime));
  }, [lastSyncTime]);

  // Aggiorna il testo relativo periodicamente
  useEffect(() => {
    refreshRelativeTime();
    const timer = setInterval(() => {
      refreshRelativeTime();
    }, 30000); // ogni 30 secondi
    return () => clearInterval(timer);
  }, [refreshRelativeTime]);

  // Sincronizza lo stato con gli eventi emessi da altre istanze dell'hook o finestre
  useEffect(() => {
    const handleSettingsChanged = (e) => {
      if (e?.detail) {
        setAutoSyncEnabledState(e.detail.enabled);
        setIntervalMinutesState(e.detail.intervalMinutes);
      }
    };

    const handleSyncCompleted = (e) => {
      if (e?.detail) {
        setLastSyncTime(e.detail.timestamp);
        setLastSyncResult(e.detail);
        setLastSyncRelativeTime(formatRelativeSyncTime(e.detail.timestamp));
      }
    };

    window.addEventListener('athena:autosync_settings_changed', handleSettingsChanged);
    window.addEventListener('athena:autosync_completed', handleSyncCompleted);

    return () => {
      window.removeEventListener('athena:autosync_settings_changed', handleSettingsChanged);
      window.removeEventListener('athena:autosync_completed', handleSyncCompleted);
    };
  }, []);

  /**
   * Esegue la sincronizzazione
   * @param {boolean} [isSilent=true] Se true, non lancia eccezioni e gestisce errori dolcemente
   */
  const performSync = useCallback(async (isSilent = true) => {
    if (isSyncingRef.current) {
      return { ok: false, message: 'Sincronizzazione già in corso' };
    }

    isSyncingRef.current = true;
    setIsSyncing(true);
    setError(null);

    try {
      // 1. Verifica la presenza di credenziali Intervals.icu (forza refresh bypassando la cache se sync manuale)
      const creds = await checkIntervalsCredentials(!isSilent);
      if (!creds.hasCredentials) {
        if (!isSilent) {
          setError('Credenziali Intervals.icu non configurate');
        }
        return { ok: false, error: 'Credenziali non configurate' };
      }

      // 2. Chiamata API sync
      const result = await syncNow();

      if (result && result.ok) {
        // Salva l'esito
        const savedSummary = saveSyncResult(result);
        setLastSyncTime(savedSummary.timestamp);
        setLastSyncResult(savedSummary);
        setLastSyncRelativeTime(formatRelativeSyncTime(savedSummary.timestamp));
        setError(null);

        // Notifica callback se registrato
        if (typeof onSyncSuccessRef.current === 'function') {
          try {
            onSyncSuccessRef.current(result);
          } catch (cbErr) {
            console.warn('[useAutoSync] Errore nel callback onSyncSuccess:', cbErr);
          }
        }

        return result;
      } else {
        const errorMsg = result?.error || 'Errore durante la sincronizzazione';
        setError(errorMsg);
        saveSyncResult({ ok: false, error: errorMsg });
        return result || { ok: false, error: errorMsg };
      }
    } catch (err) {
      const errorMsg = err.message || 'Errore di rete imprevisto';
      setError(errorMsg);
      saveSyncResult({ ok: false, error: errorMsg });
      if (!isSilent) {
        console.error('[useAutoSync] Errore sync:', err);
      }
      return { ok: false, error: errorMsg };
    } finally {
      isSyncingRef.current = false;
      setIsSyncing(false);
    }
  }, [syncNow]);

  /**
   * Verifica se è opportuno eseguire il sync silenzioso in background
   */
  const checkAndRunSilentSync = useCallback(async () => {
    const currentConfig = getAutoSyncSettings();
    const shouldSync = shouldPerformAutoSync({
      enabled: currentConfig.enabled,
      intervalMinutes: currentConfig.intervalMinutes,
      lastSyncTime: currentConfig.lastSyncTime,
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    });

    if (shouldSync) {
      await performSync(true);
    }
  }, [performSync]);

  /**
   * Forzatura manuale del sync
   */
  const triggerManualSync = useCallback(async () => {
    return await performSync(false);
  }, [performSync]);

  /**
   * Setter per abilitare/disabilitare l'auto sync
   */
  const setAutoSyncEnabled = useCallback((enabled) => {
    const newVal = setAutoSyncEnabledLib(enabled);
    setAutoSyncEnabledState(newVal);
  }, []);

  /**
   * Setter per impostare l'intervallo minimo in minuti
   */
  const setIntervalMinutes = useCallback((minutes) => {
    const newVal = setAutoSyncIntervalLib(minutes);
    setIntervalMinutesState(newVal);
  }, []);

  // Esecuzione controllo iniziale all'avvio / mount
  useEffect(() => {
    if (initialCheck) {
      checkAndRunSilentSync();
    }
  }, [initialCheck, checkAndRunSilentSync]);

  // Listener per visibilitychange (ritorno scheda o sblocco smartphone) e online
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkAndRunSilentSync();
      }
    };

    const handleOnline = () => {
      checkAndRunSilentSync();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
    };
  }, [checkAndRunSilentSync]);

  return {
    isSyncing,
    lastSyncTime,
    lastSyncRelativeTime,
    lastSyncResult,
    error,
    triggerManualSync,
    autoSyncEnabled,
    setAutoSyncEnabled,
    intervalMinutes,
    setIntervalMinutes,
  };
}
