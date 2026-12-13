import { useState, useEffect, useCallback, useMemo } from 'react';
import { getDailyLogFeed } from '../lib/selfCoaching';

/**
 * Hook per la consultazione e il filtraggio del feed cronologico delle note del Diario.
 * Carica il feed completo una sola volta e applica i filtri client-side senza ri-eseguire
 * 5 query Supabase a ogni click di filtro.
 */
export function useDailyFeed({ limit = 30, initialFilter = 'all' } = {}) {
  const [rawFeed, setRawFeed] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState(initialFilter);

  const loadFeed = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getDailyLogFeed({ limit, filter: 'all' });
      setRawFeed(data || []);
      return data || [];
    } catch (err) {
      console.error('Errore caricamento feed diario:', err);
      setError(err.message || 'Impossibile caricare il diario');
      return [];
    } finally {
      setLoading(false);
    }
  }, [limit]);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  const feed = useMemo(() => {
    if (filter === 'all') return rawFeed;
    if (filter === 'notes') {
      return rawFeed.filter(
        (day) =>
          Boolean(day.hasNotes) ||
          Boolean(day.morning?.note?.trim()) ||
          Boolean(day.decision?.user_note?.trim()) ||
          (day.sessions || []).some((s) => Boolean(s.note?.trim()))
      );
    }
    if (filter === 'pain') {
      return rawFeed.filter((day) => Number(day.morning?.pain_level || 0) > 0);
    }
    if (filter === 'sessions') {
      return rawFeed.filter((day) => (day.sessions || []).length > 0);
    }
    return rawFeed;
  }, [rawFeed, filter]);

  return {
    feed,
    loading,
    error,
    filter,
    setFilter,
    refetch: loadFeed,
  };
}
