import { z } from 'zod';
import { supabase } from './supabase';
import { getCachedAuthUser } from './authHelper';
import { getLocalDateStr, addDays } from './dateUtils';
import {
  VALID_PACER_TYPES,
  normalizePacerType,
  normalizeDateStr,
  parseBooleanFlag
} from './pacerParser';
import { calculateCardiacDrift } from './sentinels';
import { enqueueOfflineItem, isNetworkError, registerOfflineActionHandler } from './offlineQueue';
import { recalibrateFutureSessionsPaces } from './planRecalibration';

/**
 * Schema Zod per la validazione di una seduta pianificata prima del salvataggio.
 * Garantisce l'integrità dei dati e la coerenza dei tipi con public.planned_sessions.
 */
export const PlannedSessionInputSchema = z.object({
  id: z.string().optional().nullable(),
  date: z.preprocess(
    (val) => {
      if (!val) return getLocalDateStr(new Date());
      if (val instanceof Date) return getLocalDateStr(val);
      if (typeof val === 'string') return normalizeDateStr(val);
      return val;
    },
    z.string({ required_error: 'La data è obbligatoria' })
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato data non valido (atteso YYYY-MM-DD)')
      .refine((val) => {
        const [y, m, d] = val.split('-').map(Number);
        const dt = new Date(Date.UTC(y, m - 1, d));
        return (
          dt.getUTCFullYear() === y &&
          dt.getUTCMonth() === m - 1 &&
          dt.getUTCDate() === d
        );
      }, 'Data di calendario non valida')
  ),
  type: z.preprocess(
    (val) => (typeof val === 'string' ? normalizePacerType(val) : val),
    z.enum(VALID_PACER_TYPES, {
      message: `Tipo sessione non valido. Atteso uno tra: ${VALID_PACER_TYPES.join(', ')}`
    })
  ),
  target_km: z.preprocess((val) => {
    if (val === '' || val === null || val === undefined) return null;
    if (typeof val === 'string') {
      const parsed = Number(val.replace(',', '.').trim());
      return isNaN(parsed) ? val : parsed;
    }
    return val;
  }, z.number({ invalid_type_error: 'target_km deve essere un valore numerico' })
      .min(0, 'target_km deve essere maggiore o uguale a 0')
      .max(300, 'target_km non può superare 300 km per singola seduta')
      .nullable()
      .optional()
  ),
  target_min: z.preprocess((val) => {
    if (val === '' || val === null || val === undefined) return null;
    if (typeof val === 'string') {
      const parsed = Number(val.trim());
      return isNaN(parsed) ? val : parsed;
    }
    return val;
  }, z.number({ invalid_type_error: 'target_min deve essere un numero intero' })
      .int('target_min deve essere un numero intero')
      .min(0, 'target_min deve essere maggiore o uguale a zero')
      .max(1440, 'target_min non può superare 1440 minuti')
      .nullable()
      .optional()
  ),
  is_key_session: z.preprocess(
    (val) => parseBooleanFlag(val),
    z.boolean().default(false)
  ),
  expected_rpe: z.preprocess((val) => {
    if (val === '' || val === null || val === undefined) return null;
    if (typeof val === 'string') {
      const parsed = Number(val.trim());
      return isNaN(parsed) ? val : parsed;
    }
    return val;
  }, z.number({ invalid_type_error: 'expected_rpe deve essere un numero intero tra 1 e 10' })
      .int('expected_rpe deve essere un intero')
      .min(1, 'expected_rpe deve essere compreso tra 1 e 10')
      .max(10, 'expected_rpe deve essere compreso tra 1 e 10')
      .nullable()
      .optional()
  ),
  description: z.preprocess((val) => {
    if (val === null || val === undefined) return null;
    if (typeof val === 'string') {
      const trimmed = val.trim();
      return trimmed === '' ? null : trimmed;
    }
    return val;
  }, z.string().nullable().optional()),
  source: z.preprocess((val) => {
    if (!val) return 'manual';
    return String(val).trim().toLowerCase();
  }, z.string().default('manual')),
  intervals_event_id: z.string().nullable().optional()
});

/**
 * Emette l'evento custom 'planned-sessions-updated' su window se presente.
 * Consente l'aggiornamento reattivo immediato della vista Today e di altri listener.
 * 
 * @param {Object} [detail={}] - Dettagli della mutazione (es. action, id, date, session)
 */
export function notifyPlannedSessionsChanged(detail = {}) {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent('planned-sessions-updated', { detail }));
    } catch {
      // Ignora errori su ambienti privi del costruttore CustomEvent standard
    }
  }
}

/**
 * Recupera l'elenco delle sedute pianificate per l'utente autenticato ordinate per data crescente.
 * 
 * @param {string|Date} [startDate] - Inizio range (incluso)
 * @param {string|Date} [endDate] - Fine range (incluso)
 * @returns {Promise<Array<object>>} Elenco delle sedute pianificate
 */
export async function getPlannedSessionsList(startDate, endDate) {
  const user = await getCachedAuthUser();
  if (!user) return [];

  let query = supabase
    .from('planned_sessions')
    .select('*')
    .eq('user_id', user.id)
    .order('date', { ascending: true });

  if (startDate) {
    const startStr = startDate instanceof Date
      ? getLocalDateStr(startDate)
      : (typeof startDate === 'string' ? normalizeDateStr(startDate) : getLocalDateStr(startDate));
    query = query.gte('date', startStr);
  }

  if (endDate) {
    const endStr = endDate instanceof Date
      ? getLocalDateStr(endDate)
      : (typeof endDate === 'string' ? normalizeDateStr(endDate) : getLocalDateStr(endDate));
    query = query.lte('date', endStr);
  }

  const { data, error } = await query;
  if (error) {
    console.error('Errore nel recupero delle sedute pianificate:', error);
    throw error;
  }

  return data || [];
}

/**
 * Recupera la seduta pianificata per una specifica data (priorità a is_key_session = true, poi più recente).
 * Se dateStr è omesso o non fornito, utilizza la data odierna in fuso Europe/Rome.
 * 
 * @param {string|Date} [dateStr] - Data target (YYYY-MM-DD o Date)
 * @returns {Promise<object|null>} Seduta pianificata o null
 */
export async function getPlannedSessionForDate(dateStr) {
  const user = await getCachedAuthUser();
  if (!user) return null;

  let targetDate;
  if (!dateStr) {
    targetDate = getLocalDateStr(new Date());
  } else if (dateStr instanceof Date) {
    targetDate = getLocalDateStr(dateStr);
  } else if (typeof dateStr === 'string') {
    targetDate = normalizeDateStr(dateStr);
  } else {
    targetDate = getLocalDateStr(dateStr);
  }

  const { data, error } = await supabase
    .from('planned_sessions')
    .select('*')
    .eq('user_id', user.id)
    .eq('date', targetDate)
    .order('is_key_session', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error('Errore getPlannedSessionForDate:', error);
    return null;
  }

  return data;
}

/**
 * Salva una seduta pianificata (inserimento o aggiornamento se presente sessionData.id).
 * Esegue la validazione preventiva e notifica immediatamente i listener tramite evento window.
 * 
 * @param {object} sessionData - Dati della seduta pianificata
 * @returns {Promise<object>} Seduta salvata
 */
export async function savePlannedSession(sessionData) {
  if (!sessionData || typeof sessionData !== 'object') {
    throw new Error('Dati della seduta non validi o mancanti');
  }

  // Validazione Zod preventiva
  const validated = PlannedSessionInputSchema.parse(sessionData);

  let user = null;
  try {
    user = await getCachedAuthUser();
  } catch {
    user = null;
  }

  const isOffline = (typeof navigator !== 'undefined' && navigator.onLine === false);

  if (!user && !isOffline) {
    throw new Error('Utente non autenticato');
  }

  const userId = user?.id || 'offline_user';

  const payload = {
    user_id: userId,
    date: validated.date,
    type: validated.type,
    description: validated.description ?? null,
    target_min: validated.target_min ?? null,
    target_km: validated.target_km ?? null,
    is_key_session: Boolean(validated.is_key_session),
    expected_rpe: validated.expected_rpe ?? null,
    source: validated.source || 'manual'
  };

  if (validated.intervals_event_id !== undefined) {
    payload.intervals_event_id = validated.intervals_event_id;
  }

  if (isOffline) {
    const tempId = sessionData.id || `offline_sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const optimisticData = {
      ...payload,
      id: tempId,
      _offline: true
    };
    enqueueOfflineItem(
      'save_planned_session',
      sessionData.id ? { ...sessionData, id: sessionData.id } : { ...sessionData, tempId }
    );
    notifyPlannedSessionsChanged({
      action: sessionData.id ? 'update' : 'create',
      id: optimisticData.id,
      session: optimisticData,
      date: optimisticData.date
    });
    return optimisticData;
  }

  try {
    if (sessionData.id) {
      const { data, error } = await supabase
        .from('planned_sessions')
        .update(payload)
        .eq('id', sessionData.id)
        .eq('user_id', user.id)
        .select()
        .single();

      if (error) {
        if (isNetworkError(error)) {
          const optimisticData = {
            ...payload,
            id: sessionData.id,
            _offline: true
          };
          enqueueOfflineItem('save_planned_session', { ...sessionData, id: sessionData.id });
          notifyPlannedSessionsChanged({
            action: 'update',
            id: sessionData.id,
            session: optimisticData,
            date: optimisticData.date
          });
          return optimisticData;
        }
        console.error('Errore durante l\'aggiornamento di planned_sessions:', error);
        throw error;
      }

      notifyPlannedSessionsChanged({
        action: 'update',
        id: sessionData.id,
        session: data,
        date: data.date
      });

      return data;
    } else {
      const { data, error } = await supabase
        .from('planned_sessions')
        .insert(payload)
        .select()
        .single();

      if (error) {
        if (isNetworkError(error)) {
          const optimisticData = {
            ...payload,
            id: `offline_sess_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
            _offline: true
          };
          enqueueOfflineItem('save_planned_session', sessionData);
          notifyPlannedSessionsChanged({
            action: 'create',
            session: optimisticData,
            date: optimisticData.date
          });
          return optimisticData;
        }
        console.error('Errore durante l\'inserimento in planned_sessions:', error);
        throw error;
      }

      notifyPlannedSessionsChanged({
        action: 'create',
        session: data,
        date: data.date
      });

      return data;
    }
  } catch (err) {
    if (isNetworkError(err)) {
      const optimisticData = {
        ...payload,
        id: sessionData.id || `offline_sess_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        _offline: true
      };
      enqueueOfflineItem('save_planned_session', sessionData.id ? { ...sessionData, id: sessionData.id } : sessionData);
      notifyPlannedSessionsChanged({
        action: sessionData.id ? 'update' : 'create',
        id: optimisticData.id,
        session: optimisticData,
        date: optimisticData.date
      });
      return optimisticData;
    }
    throw err;
  }
}

/**
 * Riprogramma la data di una seduta pianificata esistente.
 * Valida la nuova data (Europe/Rome) e notifica i listener sul cambio.
 * 
 * @param {string} id - ID della seduta pianificata
 * @param {string|Date} newDate - Nuova data per la seduta (YYYY-MM-DD o Date)
 * @returns {Promise<object>} Seduta aggiornata
 */
export async function reschedulePlannedSession(id, newDate) {
  if (!id) {
    throw new Error('ID seduta mancante o non valido');
  }
  if (!newDate) {
    throw new Error('Nuova data mancante o non valida');
  }

  let targetDate;
  if (newDate instanceof Date) {
    targetDate = getLocalDateStr(newDate);
  } else if (typeof newDate === 'string') {
    targetDate = normalizeDateStr(newDate);
  } else {
    targetDate = getLocalDateStr(newDate);
  }

  // Verifica validità del formato YYYY-MM-DD e data reale
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
    throw new Error(`Data non valida: ${newDate}`);
  }
  const [y, m, d] = targetDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    throw new Error(`Data di calendario non valida: ${newDate}`);
  }

  const isOffline = (typeof navigator !== 'undefined' && navigator.onLine === false);
  if (isOffline) {
    const optimisticData = { id, date: targetDate, _offline: true };
    enqueueOfflineItem('reschedule_planned_session', { id, newDate: targetDate });
    notifyPlannedSessionsChanged({
      action: 'reschedule',
      id,
      newDate: targetDate,
      session: optimisticData
    });
    return optimisticData;
  }

  try {
    const user = await getCachedAuthUser();
    if (!user) throw new Error('Utente non autenticato');

    const { data, error } = await supabase
      .from('planned_sessions')
      .update({ date: targetDate })
      .eq('id', id)
      .eq('user_id', user.id)
      .select()
      .single();

    if (error) {
      if (isNetworkError(error)) {
        const optimisticData = { id, date: targetDate, _offline: true };
        enqueueOfflineItem('reschedule_planned_session', { id, newDate: targetDate });
        notifyPlannedSessionsChanged({
          action: 'reschedule',
          id,
          newDate: targetDate,
          session: optimisticData
        });
        return optimisticData;
      }
      console.error('Errore durante la riprogrammazione della seduta:', error);
      throw error;
    }

    notifyPlannedSessionsChanged({
      action: 'reschedule',
      id,
      newDate: targetDate,
      session: data
    });

    return data;
  } catch (err) {
    if (isNetworkError(err)) {
      const optimisticData = { id, date: targetDate, _offline: true };
      enqueueOfflineItem('reschedule_planned_session', { id, newDate: targetDate });
      notifyPlannedSessionsChanged({
        action: 'reschedule',
        id,
        newDate: targetDate,
        session: optimisticData
      });
      return optimisticData;
    }
    throw err;
  }
}

/**
 * Elimina una seduta pianificata per l'utente autenticato e notifica i listener.
 * 
 * @param {string} id - ID della seduta da eliminare
 * @returns {Promise<boolean>} True se l'eliminazione è andata a buon fine
 */
export async function deletePlannedSession(id) {
  if (!id) {
    throw new Error('ID seduta mancante o non valido');
  }

  const isOffline = (typeof navigator !== 'undefined' && navigator.onLine === false);
  if (isOffline) {
    enqueueOfflineItem('delete_planned_session', { id });
    notifyPlannedSessionsChanged({
      action: 'delete',
      id
    });
    return true;
  }

  try {
    const user = await getCachedAuthUser();
    if (!user) throw new Error('Utente non autenticato');

    const { error } = await supabase
      .from('planned_sessions')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id);

    if (error) {
      if (isNetworkError(error)) {
        enqueueOfflineItem('delete_planned_session', { id });
        notifyPlannedSessionsChanged({
          action: 'delete',
          id
        });
        return true;
      }
      console.error('Errore durante l\'eliminazione della seduta:', error);
      throw error;
    }

    notifyPlannedSessionsChanged({
      action: 'delete',
      id
    });

    return true;
  } catch (err) {
    if (isNetworkError(err)) {
      enqueueOfflineItem('delete_planned_session', { id });
      notifyPlannedSessionsChanged({
        action: 'delete',
        id
      });
      return true;
    }
    throw err;
  }
}

/**
 * Utility per formattare i secondi al km in stringa leggibile "M'SS"/km"
 * @param {number} sec - Secondi per km
 * @returns {string|null}
 */
export function formatPaceFromSec(sec) {
  if (!sec || sec <= 0 || isNaN(sec)) return null;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}'${s < 10 ? '0' : ''}${s}"/km`;
}

/**
 * Cerca le sedute pianificate candidate per un'attività rilevata (stessa data o ±windowDays).
 * Arricchisce ogni seduta con il flag isLinked (se già associata a un session_log) e isSameDate.
 * Ordina con massima priorità: non collegate e della stessa data, poi non collegate vicine, poi collegate.
 * 
 * @param {string|Date} activityDate - Data dell'attività svolta (YYYY-MM-DD o ISO)
 * @param {number} [windowDays=1] - Finestra di ricerca in giorni (default: ±1 giorno)
 * @returns {Promise<Array<object>>} Sedute pianificate candidate
 */
export function sortCandidateSessions(sessions, targetDateStr) {
  return [...sessions].sort((a, b) => {
    // 1. Non collegate prima di quelle collegate
    if (!a.isLinked && b.isLinked) return -1;
    if (a.isLinked && !b.isLinked) return 1;

    // 2. Stessa data prima di date adiacenti
    const aSame = a.date === targetDateStr;
    const bSame = b.date === targetDateStr;
    if (aSame && !bSame) return -1;
    if (!aSame && bSame) return 1;

    // 3. Sedute chiave prima
    if (a.is_key_session && !b.is_key_session) return -1;
    if (!a.is_key_session && b.is_key_session) return 1;

    return 0;
  });
}

export async function findCandidatePlannedSessions(activityDate, windowDays = 1) {
  const user = await getCachedAuthUser();
  if (!user) return [];

  const actDateStr = typeof activityDate === 'string'
    ? normalizeDateStr(activityDate)
    : getLocalDateStr(activityDate);

  const minDate = addDays(actDateStr, -Math.abs(windowDays));
  const maxDate = addDays(actDateStr, Math.abs(windowDays));

  // 1. Recupera sedute pianificate nel range
  const { data: sessions, error: sErr } = await supabase
    .from('planned_sessions')
    .select('*')
    .eq('user_id', user.id)
    .gte('date', minDate)
    .lte('date', maxDate);

  if (sErr || !sessions || sessions.length === 0) {
    return [];
  }

  // 2. Recupera i session_log che hanno già planned_id nel range
  const { data: sessionLogs } = await supabase
    .from('session_log')
    .select('id, planned_id, activity_id')
    .eq('user_id', user.id)
    .gte('date', minDate)
    .lte('date', maxDate)
    .not('planned_id', 'is', null);

  const linkedMap = new Map();
  (sessionLogs || []).forEach(log => {
    if (log.planned_id) {
      linkedMap.set(log.planned_id, log.activity_id);
    }
  });

  const candidates = sessions.map(session => ({
    ...session,
    isSameDate: session.date === actDateStr,
    isLinked: linkedMap.has(session.id),
    linkedActivityId: linkedMap.get(session.id) || null
  }));

  return sortCandidateSessions(candidates, actDateStr);
}

/**
 * Associa un'attività sincronizzata a una seduta pianificata e opzionalmente salva il feedback dell'atleta.
 * Se esiste già un session_log per l'attività o la seduta, lo aggiorna con planned_id.
 * Se non esiste, crea un nuovo record in session_log.
 * 
 * @param {object} params
 * @param {string} params.activityId - ID dell'attività svolta
 * @param {string} params.plannedId - ID della seduta pianificata
 * @param {number} [params.rpe=5] - Sforzo percepito (1-10)
 * @param {boolean} [params.warmupOk=true] - Riscaldamento regolare
 * @param {string|null} [params.sentinelCode=null] - Tag sentinella A/B/C
 * @param {string|null} [params.note=null] - Note aggiuntive
 * @param {string|null} [params.vsExpected=null] - Confronto vs previsto ('easier'|'as_expected'|'harder')
 * @returns {Promise<object>} Record session_log risultante
 */
export async function linkActivityToPlannedSession({
  activityId,
  plannedId,
  rpe = 5,
  warmupOk = true,
  sentinelCode = null,
  note = null,
  vsExpected = null,
  fatigueReason = false
}) {
  if (!activityId || !plannedId) {
    throw new Error('activityId e plannedId sono entrambi obbligatori per l\'associazione');
  }

  const user = await getCachedAuthUser();
  if (!user) throw new Error('Utente non autenticato');

  // 1. Recupera la seduta pianificata
  const { data: plannedSession } = await supabase
    .from('planned_sessions')
    .select('*')
    .eq('id', plannedId)
    .eq('user_id', user.id)
    .maybeSingle();

  // 2. Recupera l'attività per arricchimento
  const { data: activity } = await supabase
    .from('activities')
    .select('*')
    .eq('id', activityId)
    .eq('user_id', user.id)
    .maybeSingle();

  const sessionDate = activity?.start_ts
    ? (activity.start_ts || '').split('T')[0]
    : (plannedSession?.date || getLocalDateStr(new Date()));

  // Calcola vs_expected in modo automatico se non passato esplicitamente
  let computedVsExpected = vsExpected;
  if (!computedVsExpected && plannedSession?.expected_rpe != null && rpe != null) {
    const diff = Number(rpe) - Number(plannedSession.expected_rpe);
    if (diff <= -2) computedVsExpected = 'easier';
    else if (diff >= 2) computedVsExpected = 'harder';
    else computedVsExpected = 'as_expected';
  } else if (!computedVsExpected) {
    computedVsExpected = 'as_expected';
  }

  const sessionType = sentinelCode
    ? `Sentinella ${sentinelCode}`
    : (plannedSession?.type || activity?.name || 'corsa');

  // 3. Cerca record esistente in session_log per activity_id o per planned_id
  const { data: existingLogs } = await supabase
    .from('session_log')
    .select('id, planned_id, activity_id')
    .eq('user_id', user.id)
    .or(`activity_id.eq.${activityId},planned_id.eq.${plannedId}`);

  let existingId = null;
  if (existingLogs && existingLogs.length > 0) {
    existingId = existingLogs[0].id;
  }

  const payload = {
    user_id: user.id,
    date: sessionDate,
    activity_id: activityId,
    planned_id: plannedId,
    session_type: sessionType,
    rpe: Number(rpe),
    vs_expected: computedVsExpected,
    warmup_ok: warmupOk,
    completed: true,
    fatigue_reason: Boolean(fatigueReason),
    note: note || null,
    sentinel_code: sentinelCode || null
  };

  const isOffline = (typeof navigator !== 'undefined' && navigator.onLine === false);
  if (isOffline) {
    const optimisticRecord = {
      ...payload,
      id: existingId || `offline_link_${Date.now()}`,
      _offline: true
    };
    enqueueOfflineItem('link_planned_session', {
      activityId,
      plannedId,
      rpe,
      warmupOk,
      sentinelCode,
      note,
      vsExpected,
      fatigueReason
    });
    notifyPlannedSessionsChanged({
      action: 'link',
      activityId,
      plannedId,
      sessionLog: optimisticRecord
    });
    return optimisticRecord;
  }

  try {
    let savedRecord;
    if (existingId) {
      const { data, error } = await supabase
        .from('session_log')
        .update(payload)
        .eq('id', existingId)
        .select()
        .single();
      if (error) throw error;
      savedRecord = data;
    } else {
      const { data, error } = await supabase
        .from('session_log')
        .insert(payload)
        .select()
        .single();
      if (error) throw error;
      savedRecord = data;
    }

    notifyPlannedSessionsChanged({
      action: 'link',
      activityId,
      plannedId,
      sessionLog: savedRecord
    });

    return savedRecord;
  } catch (err) {
    if (isNetworkError(err)) {
      const optimisticRecord = {
        ...payload,
        id: existingId || `offline_link_${Date.now()}`,
        _offline: true
      };
      enqueueOfflineItem('link_planned_session', {
        activityId,
        plannedId,
        rpe,
        warmupOk,
        sentinelCode,
        note,
        vsExpected,
        fatigueReason
      });
      notifyPlannedSessionsChanged({
        action: 'link',
        activityId,
        plannedId,
        sessionLog: optimisticRecord
      });
      return optimisticRecord;
    }
    throw err;
  }
}

/**
 * Disaccoppia un'attività da una seduta pianificata.
 * Rimuove il legame planned_id nel record di session_log corrispondente,
 * consentendo alla seduta di tornare aperta e all'attività di essere corsa extra.
 * 
 * @param {string} plannedId - ID della seduta pianificata da disaccoppiare
 * @returns {Promise<boolean>} True se disaccoppiata con successo
 */
export async function unlinkPlannedSession(plannedId) {
  if (!plannedId) {
    throw new Error('ID seduta pianificata mancante per il disaccoppiamento');
  }

  const isOffline = (typeof navigator !== 'undefined' && navigator.onLine === false);
  if (isOffline) {
    enqueueOfflineItem('unlink_planned_session', { plannedId });
    notifyPlannedSessionsChanged({
      action: 'unlink',
      plannedId
    });
    return true;
  }

  try {
    const user = await getCachedAuthUser();
    if (!user) throw new Error('Utente non autenticato');

    // Cerca il session_log che referenzia questa planned_session
    const { data: logs, error: findErr } = await supabase
      .from('session_log')
      .select('id, activity_id')
      .eq('user_id', user.id)
      .eq('planned_id', plannedId);

    if (findErr) {
      if (isNetworkError(findErr)) {
        enqueueOfflineItem('unlink_planned_session', { plannedId });
        notifyPlannedSessionsChanged({
          action: 'unlink',
          plannedId
        });
        return true;
      }
      console.error('Errore ricerca session_log per disaccoppiamento:', findErr);
      throw findErr;
    }

    if (logs && logs.length > 0) {
      for (const log of logs) {
        const { error: updErr } = await supabase
          .from('session_log')
          .update({ planned_id: null })
          .eq('id', log.id)
          .eq('user_id', user.id);

        if (updErr) {
          if (isNetworkError(updErr)) {
            enqueueOfflineItem('unlink_planned_session', { plannedId });
            notifyPlannedSessionsChanged({
              action: 'unlink',
              plannedId
            });
            return true;
          }
          console.error('Errore disaccoppiamento session_log:', updErr);
          throw updErr;
        }
      }
    }

    notifyPlannedSessionsChanged({
      action: 'unlink',
      plannedId
    });

    return true;
  } catch (err) {
    if (isNetworkError(err)) {
      enqueueOfflineItem('unlink_planned_session', { plannedId });
      notifyPlannedSessionsChanged({
        action: 'unlink',
        plannedId
      });
      return true;
    }
    throw err;
  }
}

/**
 * Recupera la mappa delle sedute completate (session_log associati a planned_sessions)
 * con dettagli dell'attività reale registrata (km, durata, ritmo effettivo, rpe).
 * 
 * @param {string} [startDate] - Inizio range YYYY-MM-DD
 * @param {string} [endDate] - Fine range YYYY-MM-DD
 * @returns {Promise<Record<string, object>>} Mappa indicizzata per planned_id
 */
export async function getCompletedSessionsMap(startDate, endDate) {
  const user = await getCachedAuthUser();
  if (!user) return {};

  let query = supabase
    .from('session_log')
    .select('*')
    .eq('user_id', user.id)
    .not('planned_id', 'is', null);

  if (startDate) query = query.gte('date', startDate);
  if (endDate) query = query.lte('date', endDate);

  const { data: sessionLogs, error: logErr } = await query;
  if (logErr || !sessionLogs || sessionLogs.length === 0) {
    return {};
  }

  // Raccogli gli activity_id associati
  const activityIds = [...new Set(sessionLogs.map(l => l.activity_id).filter(Boolean))];
  const activitiesMap = new Map();

  if (activityIds.length > 0) {
    const { data: acts } = await supabase
      .from('activities')
      .select('id, start_ts, type, distance_m, moving_s, avg_pace_s_km, avg_hr, raw_json')
      .eq('user_id', user.id)
      .in('id', activityIds);

    (acts || []).forEach(act => {
      activitiesMap.set(String(act.id), {
        ...act,
        name: act.raw_json?.name || (act.type === 'Run' ? 'Corsa' : act.type) || 'Attività'
      });
    });
  }

  const resultMap = {};
  for (const log of sessionLogs) {
    if (!log.planned_id) continue;
    const act = log.activity_id ? activitiesMap.get(String(log.activity_id)) : null;

    const actualKm = act?.distance_m
      ? Number((act.distance_m / 1000).toFixed(2))
      : (log.weather_json?.distance_km || null);

    let actualPaceSec = act?.avg_pace_s_km;
    if (!actualPaceSec && actualKm && act?.moving_s) {
      actualPaceSec = Math.round(act.moving_s / actualKm);
    }

    const actualDriftPct = log.drift_pct != null
      ? Number(Number(log.drift_pct).toFixed(1))
      : (act ? calculateCardiacDrift(act) : null);

    resultMap[log.planned_id] = {
      sessionLog: log,
      activity: act || null,
      actualKm,
      actualMin: act?.moving_s ? Math.round(act.moving_s / 60) : null,
      actualPace: formatPaceFromSec(actualPaceSec),
      actualPaceSec,
      actualHr: act?.avg_hr || null,
      actualRpe: log.rpe,
      actualDriftPct,
      vsExpected: log.vs_expected || 'as_expected',
      isCompleted: true
    };
  }

  return resultMap;
}

/**
 * Recupera le attività sincronizzate nel periodo che non sono ancora collegate
 * ad alcuna seduta pianificata. Utile per il modale "Collega ad un'attività".
 * 
 * @param {string} [startDate] - Inizio range YYYY-MM-DD
 * @param {string} [endDate] - Fine range YYYY-MM-DD
 * @returns {Promise<Array<object>>} Attività disponibili per associazione
 */
export async function getUnlinkedActivities(startDate, endDate) {
  const user = await getCachedAuthUser();
  if (!user) return [];

  const startIso = startDate ? `${startDate}T00:00:00Z` : addDays(getLocalDateStr(new Date()), -7) + 'T00:00:00Z';
  const endIso = endDate ? `${endDate}T23:59:59Z` : getLocalDateStr(new Date()) + 'T23:59:59Z';

  // 1. Attività recenti
  const { data: rawActivities, error: actErr } = await supabase
    .from('activities')
    .select('id, start_ts, type, distance_m, moving_s, avg_pace_s_km, avg_hr, raw_json')
    .eq('user_id', user.id)
    .gte('start_ts', startIso)
    .lte('start_ts', endIso)
    .order('start_ts', { ascending: false });

  if (actErr || !rawActivities || rawActivities.length === 0) {
    return [];
  }

  const activities = rawActivities.map(act => ({
    ...act,
    name: act.raw_json?.name || (act.type === 'Run' ? 'Corsa' : act.type) || 'Attività'
  }));

  // 2. ID attività già collegate a un planned_id
  const { data: logs } = await supabase
    .from('session_log')
    .select('activity_id')
    .eq('user_id', user.id)
    .not('planned_id', 'is', null)
    .not('activity_id', 'is', null);

  const linkedSet = new Set((logs || []).map(l => String(l.activity_id)));

  return activities
    .filter(act => !linkedSet.has(String(act.id)))
    .map(act => {
      const distance_km = act.distance_m ? Number((act.distance_m / 1000).toFixed(2)) : null;
      let paceSec = act.avg_pace_s_km;
      if (!paceSec && distance_km && act.moving_s) {
        paceSec = Math.round(act.moving_s / distance_km);
      }
      return {
        ...act,
        distance_km,
        moving_min: act.moving_s ? Math.round(act.moving_s / 60) : null,
        pace_formatted: formatPaceFromSec(paceSec),
        dateStr: (act.start_ts || '').split('T')[0]
      };
    });
}

/**
 * Ricalibra a cascata i ritmi delle sedute future del piano
 * @param {number} oldV0Sec - Vecchio ritmo soglia o V0 in secondi (es. 280)
 * @param {number} newV0Sec - Nuovo ritmo soglia o V0 in secondi (es. 270)
 * @param {string} fromDateStr - Data a partire dalla quale ricalibrare (inclusa, YYYY-MM-DD)
 * @returns {Promise<{ updatedCount: number }>}
 */
export async function recalibrateFuturePlan(oldV0Sec, newV0Sec, fromDateStr) {
  const user = await getCachedAuthUser();
  if (!user) throw new Error('Utente non autenticato');

  // Recupera tutte le sedute future
  const { data: sessions, error } = await supabase
    .from('planned_sessions')
    .select('*')
    .eq('user_id', user.id)
    .gte('date', fromDateStr)
    .order('date', { ascending: true });

  if (error) throw error;
  if (!sessions || sessions.length === 0) return { updatedCount: 0 };

  const recalibrated = recalibrateFutureSessionsPaces(sessions, oldV0Sec, newV0Sec, fromDateStr);
  const originalById = new Map(sessions.map((s) => [s.id, s]));

  const rowsToUpdate = [];
  for (const sess of recalibrated) {
    const original = originalById.get(sess.id);
    if (original && (original.target_pace !== sess.target_pace || original.description !== sess.description)) {
      rowsToUpdate.push({
        ...original,
        target_pace: sess.target_pace,
        target_min: sess.target_min,
        description: sess.description,
      });
    }
  }

  if (rowsToUpdate.length > 0) {
    const { error: batchErr } = await supabase
      .from('planned_sessions')
      .upsert(rowsToUpdate, { onConflict: 'id' });
    if (batchErr) throw batchErr;
  }

  notifyPlannedSessionsChanged();
  return { updatedCount: rowsToUpdate.length };
}

// Registrazione automatica degli handler per la sincronizzazione offline
registerOfflineActionHandler('save_planned_session', (payload) => savePlannedSession(payload));
registerOfflineActionHandler('reschedule_planned_session', (id, newDate) => reschedulePlannedSession(id, newDate));
registerOfflineActionHandler('delete_planned_session', (id) => deletePlannedSession(id));
registerOfflineActionHandler('link_planned_session', (payload) => linkActivityToPlannedSession(payload));
registerOfflineActionHandler('unlink_planned_session', (plannedId) => unlinkPlannedSession(plannedId));


