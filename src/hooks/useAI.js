import { useState, useCallback, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { callAI, normalizeActivityForAI } from '../lib/ai';
import { getLocalDateStr } from '../lib/dateUtils';

/**
 * Hook per la lettura cachata e la generazione ON-DEMAND del feedback AI delle singole attività.
 * Include deduplicazione in-flight e iniezione dello stato dolore S5 odierno.
 */
export function useAI() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [requiresAIConsent, setRequiresAIConsent] = useState(false);
  const [requiresUpgrade, setRequiresUpgrade] = useState(false);
  const inFlightRef = useRef(new Map());

  const getSessionUserId = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.user?.id || null;
  };

  /**
   * Legge solo eventuale feedback già salvato nel DB (zero chiamate Gemini, zero consumo quota).
   */
  const getCachedActivityFeedback = useCallback(async (activity) => {
    if (!activity?.id) return null;
    try {
      const userId = await getSessionUserId();
      if (!userId) return null;

      const actIdStr = String(activity.id);
      const isNumericId = /^\d+$/.test(actIdStr);

      let query = supabase.from('ai_feedback').select('feedback_text').eq('user_id', userId);
      if (isNumericId) {
        query = query.or(`activity_id.eq.${actIdStr},strava_activity_id.eq.${actIdStr}`);
      } else {
        query = query.eq('activity_id', actIdStr);
      }

      const { data: cachedFeedback } = await query.maybeSingle();
      return cachedFeedback?.feedback_text || null;
    } catch (err) {
      console.warn('Errore lettura feedback AI cachato:', err);
      return null;
    }
  }, []);

  /**
   * Genera il feedback AI ON-DEMAND per un'attività (con controllo cache DB + deduplicazione in-flight).
   */
  const getActivityFeedback = useCallback(async (activity, { forceRegenerate = false } = {}) => {
    if (!activity?.id) return null;
    const actIdStr = String(activity.id);

    if (inFlightRef.current.has(actIdStr)) {
      return inFlightRef.current.get(actIdStr);
    }

    const promise = (async () => {
      setLoading(true);
      setError(null);
      setRequiresAIConsent(false);
      setRequiresUpgrade(false);

      try {
        const userId = await getSessionUserId();
        if (!userId) {
          throw new Error('Sessione non attiva. Effettua di nuovo il login.');
        }

        const isNumericId = /^\d+$/.test(actIdStr);

        if (!forceRegenerate) {
          const cached = await getCachedActivityFeedback(activity);
          if (cached) {
            return cached;
          }
        }

        // Recupera profilo, ultime 5 attività e stato dolore S5 odierno in parallelo
        const todayIso = getLocalDateStr();
        const [profileRes, recentRes, todayLogRes, todayDecisionRes] = await Promise.all([
          supabase
            .from('athlete_settings')
            .select('pace_min, pace_max, resting_hr, max_hr, threshold_hr')
            .eq('user_id', userId)
            .maybeSingle(),
          supabase
            .from('activities')
            .select('id, start_ts, type, distance_m, moving_s, avg_pace_s_km, avg_hr')
            .eq('user_id', userId)
            .neq('id', actIdStr)
            .order('start_ts', { ascending: false })
            .limit(5),
          supabase
            .from('daily_log')
            .select('pain_level')
            .eq('user_id', userId)
            .eq('date', todayIso)
            .maybeSingle(),
          supabase
            .from('decisions')
            .select('traffic_light')
            .eq('user_id', userId)
            .eq('date', todayIso)
            .maybeSingle(),
        ]);

        const feedbackText = await callAI({
          task: 'activity_feedback',
          payload: {
            activity: normalizeActivityForAI(activity),
            profile: profileRes.data || {},
            recent: (recentRes.data || []).map(normalizeActivityForAI),
            currentPainLevel: Number(todayLogRes.data?.pain_level || 0),
            trafficLight: todayDecisionRes.data?.traffic_light || '',
          },
          jsonMode: false,
        });

        if (!feedbackText) {
          throw new Error("L'AI non ha restituito alcuna risposta.");
        }

        const insertPayload = {
          user_id: userId,
          activity_id: actIdStr,
          feedback_text: feedbackText,
        };
        if (isNumericId) {
          insertPayload.strava_activity_id = Number(actIdStr);
        }

        // Salva o aggiorna la cache DB
        if (forceRegenerate) {
          await supabase.from('ai_feedback').delete().eq('user_id', userId).eq('activity_id', actIdStr);
        }
        const { error: insertError } = await supabase.from('ai_feedback').insert(insertPayload);
        if (insertError) {
          console.warn('Errore salvataggio feedback AI su Supabase:', insertError);
        }

        return feedbackText;
      } catch (err) {
        console.error('Errore in getActivityFeedback:', err);
        setError(err.message || "Errore durante l'analisi AI.");
        if (err.requires_ai_consent) setRequiresAIConsent(true);
        if (err.requires_upgrade) setRequiresUpgrade(true);
        return null;
      } finally {
        setLoading(false);
        inFlightRef.current.delete(actIdStr);
      }
    })();

    inFlightRef.current.set(actIdStr, promise);
    return promise;
  }, [getCachedActivityFeedback]);

  const clearError = useCallback(() => {
    setError(null);
    setRequiresAIConsent(false);
    setRequiresUpgrade(false);
  }, []);

  return {
    getCachedActivityFeedback,
    getActivityFeedback,
    loading,
    error,
    requiresAIConsent,
    requiresUpgrade,
    clearError,
  };
}
