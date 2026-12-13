import { useState, useEffect, useCallback } from 'react';
import { getUnifiedActivities } from '../lib/selfCoaching';
import { useIntervalsSync } from './useIntervalsSync';

/**
 * Hook per la consultazione e gestione delle attività dalla tabella unificata 'activities'.
 * Supporta la lettura ordinata (start_ts DESC), normalizzazione dati e sincronizzazione su richiesta.
 * 
 * @param {Object} [options]
 * @param {number} [options.limit=25]
 * @returns {{ activities: Array<Object>, loading: boolean, error: string|null, refetch: () => Promise<Array<Object>>, isSyncing: boolean }}
 */
export function useActivities({ limit = 25 } = {}) {
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const { syncNow, loading: isSyncing } = useIntervalsSync();

  const loadActivities = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getUnifiedActivities({ limit });
      setActivities(data);
      return data;
    } catch (err) {
      console.error('Errore nel caricamento delle attività:', err);
      setError(err.message || 'Impossibile recuperare le attività');
      return [];
    } finally {
      setLoading(false);
    }
  }, [limit]);

  useEffect(() => {
    loadActivities();
  }, [loadActivities]);

  const refetch = useCallback(async () => {
    try {
      // Tenta una sincronizzazione attiva con Intervals.icu se disponibile
      await syncNow().catch((syncErr) => {
        console.warn('Avviso sincronizzazione automatica durante refetch:', syncErr);
      });
    } finally {
      // Ricarica sempre le attività aggiornate dal database
      return await loadActivities();
    }
  }, [syncNow, loadActivities]);

  return {
    activities,
    loading,
    error,
    refetch,
    isSyncing
  };
}
