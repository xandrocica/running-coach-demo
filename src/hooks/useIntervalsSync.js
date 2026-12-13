import { useState, useCallback } from 'react';

/**
 * Demo hook for Intervals.icu sync: simulates sync status locally without backend calls.
 */
export function useIntervalsSync() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  const saveCredentials = useCallback(async () => {
    setLoading(true);
    setError(null);
    await new Promise((r) => setTimeout(r, 250));
    const res = { ok: true, demo: true, message: 'Modalità Demo: integrazione Intervals.icu simulata.' };
    setResult(res);
    setLoading(false);
    return res;
  }, []);

  const disconnect = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = { ok: true, demo: true };
    setResult(res);
    setLoading(false);
    return res;
  }, []);

  const syncNow = useCallback(async () => {
    setLoading(true);
    setError(null);
    await new Promise((r) => setTimeout(r, 300));
    const res = { ok: true, synced: 0, demo: true, message: 'Dataset demo già aggiornato.' };
    setResult(res);
    setLoading(false);
    return res;
  }, []);

  const checkStatus = useCallback(async () => {
    return { connected: false, demo: true };
  }, []);

  return {
    loading,
    error,
    result,
    saveCredentials,
    disconnect,
    syncNow,
    checkStatus,
  };
}
