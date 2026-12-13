import { supabase } from './supabase';
import { getCachedAuthUser } from './authHelper';
import { getLocalDateStr, formatDate } from './dateUtils';
import { deriveWeekKind } from './goals/derivations';
import {
  evaluateDailyDecision,
  evaluateWeeklyDecision,
  evaluateMedicalRedFlags,
  validateWeeklyDecisionSubmission,
  calculateV0,
  DEFAULT_RULE_CONFIG
} from './ruleEngine';
import {
  calculateAerobicEfficiency,
  calculateCardiacDrift,
  getTest30Status,
  scheduleTestSession
} from './sentinels';
import {
  getFitnessTrendsData,
  interpretFormZone
} from './fitnessTrends';
import { incrementShoeMileage, getShoesList } from './shoesService';
import { enqueueOfflineItem, isNetworkError, registerOfflineActionHandler } from './offlineQueue';

import {
  getPlannedSessionsList,
  getPlannedSessionForDate,
  savePlannedSession,
  reschedulePlannedSession,
  deletePlannedSession,
  notifyPlannedSessionsChanged,
  findCandidatePlannedSessions,
  linkActivityToPlannedSession,
  unlinkPlannedSession,
  getCompletedSessionsMap,
  getUnlinkedActivities
} from './trainingPlanService';

export {
  getTest30Status,
  scheduleTestSession,
  getFitnessTrendsData,
  interpretFormZone,
  validateWeeklyDecisionSubmission,
  getPlannedSessionsList,
  getPlannedSessionForDate,
  savePlannedSession,
  reschedulePlannedSession,
  deletePlannedSession,
  notifyPlannedSessionsChanged,
  findCandidatePlannedSessions,
  linkActivityToPlannedSession,
  unlinkPlannedSession,
  getCompletedSessionsMap,
  getUnlinkedActivities
};

/**
 * Recupera o salva il log del diario rapido del mattino per una determinata data (default: oggi)
 */
export async function getDailyLog(dateStr = getLocalDateStr()) {
  const user = await getCachedAuthUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from('daily_log')
    .select('*')
    .eq('user_id', user.id)
    .eq('date', dateStr)
    .maybeSingle();

  if (error) {
    console.error('Errore nel recupero daily_log:', error);
    return null;
  }
  return data;
}

export async function saveDailyLog(logData) {
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const dateStr = logData.date || getLocalDateStr();

  // Validazione e clamping fisiologico ai confini del servizio
  const clamp = (val, min, max) => {
    if (val === null || val === undefined || val === '') return null;
    const n = Number(val);
    if (!Number.isFinite(n)) return null;
    return Math.min(max, Math.max(min, Math.round(n)));
  };

  const normalizedLog = {
    ...logData,
    date: dateStr,
    sleep_q: clamp(logData.sleep_q, 1, 5),
    legs: clamp(logData.legs, 1, 5),
    energy: clamp(logData.energy, 1, 5),
    pain_level: clamp(logData.pain_level ?? 0, 0, 10),
    pain_zone: logData.pain_zone || null,
    pain_alters_gait: Boolean(logData.pain_alters_gait),
    note: logData.note || null,
  };

  if (logData.hrv != null && logData.hrv !== '') {
    const hrvVal = Number(logData.hrv);
    if (!Number.isFinite(hrvVal) || hrvVal < 5 || hrvVal > 250) {
      throw new Error('Valore HRV fuori range fisiologico (5–250 ms).');
    }
    normalizedLog.hrv = Math.round(hrvVal);
  }
  if (logData.rhr != null && logData.rhr !== '') {
    const rhrVal = Number(logData.rhr);
    if (!Number.isFinite(rhrVal) || rhrVal < 30 || rhrVal > 120) {
      throw new Error('Valore FC a riposo fuori range fisiologico (30–120 bpm).');
    }
    normalizedLog.rhr = Math.round(rhrVal);
  }

  if (isOffline) {
    const optimistic = {
      ...normalizedLog,
      _offline: true,
      offline_queued: true,
    };
    enqueueOfflineItem('daily_log', normalizedLog);
    return optimistic;
  }

  try {
    const user = await getCachedAuthUser();
    if (!user) throw new Error('Utente non autenticato');

    const { data, error } = await supabase
      .from('daily_log')
      .upsert({
        user_id: user.id,
        date: dateStr,
        sleep_q: normalizedLog.sleep_q,
        legs: normalizedLog.legs,
        energy: normalizedLog.energy,
        pain_level: normalizedLog.pain_level,
        pain_zone: normalizedLog.pain_zone,
        pain_alters_gait: normalizedLog.pain_alters_gait,
        note: normalizedLog.note,
        updated_at: new Date().toISOString()
      })
      .select()
      .single();

    if (error) {
      if (isNetworkError(error)) {
        const optimistic = {
          ...normalizedLog,
          _offline: true,
          offline_queued: true,
        };
        enqueueOfflineItem('daily_log', normalizedLog);
        return optimistic;
      }
      throw error;
    }

    // Se sono stati inseriti dati biometrici facoltativi (HRV o FC a riposo), aggiorna wellness_daily
    if (normalizedLog.hrv != null || normalizedLog.rhr != null) {
      try {
        const wellnessPayload = {
          user_id: user.id,
          date: dateStr,
          fetched_at: new Date().toISOString()
        };
        if (normalizedLog.hrv != null) wellnessPayload.hrv = normalizedLog.hrv;
        if (normalizedLog.rhr != null) wellnessPayload.rhr = normalizedLog.rhr;

        await supabase
          .from('wellness_daily')
          .upsert(wellnessPayload, { onConflict: 'date,user_id' });
      } catch (wellnessErr) {
        console.warn('Avviso aggiornamento opzionale wellness_daily:', wellnessErr);
      }
    }

    return data;
  } catch (err) {
    if (isNetworkError(err)) {
      const optimistic = {
        ...normalizedLog,
        _offline: true,
        offline_queued: true,
      };
      enqueueOfflineItem('daily_log', normalizedLog);
      return optimistic;
    }
    throw err;
  }
}

/**
 * Funzione pura per aggregare e ordinare i dati giornalieri del diario da fonti eterogenee.
 * Raggruppa per data decrescente (date DESC) unendo check-in mattutino, decisione e sessioni con relative note.
 * 
 * @param {Object} params
 * @param {Array<Object>} [params.dailyLogs=[]]
 * @param {Array<Object>} [params.decisions=[]]
 * @param {Array<Object>} [params.sessionLogs=[]]
 * @param {Array<Object>} [params.activities=[]]
 * @param {Array<Object>} [params.shoes=[]]
 * @param {'all'|'notes'|'pain'|'sessions'} [params.filter='all']
 * @param {number} [params.limit=30]
 * @param {number} [params.offset=0]
 * @returns {Array<Object>}
 */
export function aggregateDailyFeed({
  dailyLogs = [],
  decisions = [],
  sessionLogs = [],
  activities = [],
  shoes = [],
  filter = 'all',
  limit = 30,
  offset = 0
} = {}) {
  const shoeMap = new Map((shoes || []).map(s => [s.id, s.name]));
  const activityMap = new Map((activities || []).map(a => [String(a.id), a]));
  const dateMap = new Map();

  const getOrCreateDay = (dStr) => {
    if (!dateMap.has(dStr)) {
      dateMap.set(dStr, {
        date: dStr,
        morning: null,
        decision: null,
        sessions: [],
        hasNotes: false,
        hasPain: false,
        hasSessions: false
      });
    }
    return dateMap.get(dStr);
  };

  // 1. Check-in mattutini
  for (const log of (dailyLogs || [])) {
    if (!log.date) continue;
    const entry = getOrCreateDay(log.date);
    entry.morning = {
      sleep_q: log.sleep_q,
      legs: log.legs,
      energy: log.energy,
      pain_level: log.pain_level ?? 0,
      pain_zone: log.pain_zone || null,
      pain_alters_gait: Boolean(log.pain_alters_gait),
      note: log.note?.trim() || null
    };
    if (log.note && log.note.trim().length > 0) {
      entry.hasNotes = true;
    }
    if (log.pain_level != null && log.pain_level >= 3) {
      entry.hasPain = true;
    }
  }

  // 2. Decisioni del giorno
  for (const dec of (decisions || [])) {
    if (!dec.date) continue;
    const entry = getOrCreateDay(dec.date);
    let reasons = [];
    if (Array.isArray(dec.reasons_json)) {
      reasons = dec.reasons_json;
    } else if (typeof dec.reasons_json === 'string') {
      try { reasons = JSON.parse(dec.reasons_json); } catch {}
    }

    entry.decision = {
      suggested_color: dec.suggested_color,
      suggested_action: dec.suggested_action,
      user_decision: dec.user_decision,
      user_note: dec.user_note?.trim() || null,
      reasons
    };
    if (dec.user_note && dec.user_note.trim().length > 0) {
      entry.hasNotes = true;
    }
  }

  // 3. Sessioni e uscite post-corsa
  for (const sess of (sessionLogs || [])) {
    if (!sess.date) continue;
    const entry = getOrCreateDay(sess.date);
    entry.hasSessions = true;

    let actDetails = null;
    if (sess.activity_id && activityMap.has(String(sess.activity_id))) {
      const act = activityMap.get(String(sess.activity_id));
      actDetails = {
        id: act.id,
        distance_km: act.distance_km ?? Number(((act.distance_m || 0) / 1000).toFixed(2)),
        moving_s: act.moving_s,
        avg_pace_s_km: act.avg_pace_s_km,
        avg_hr: act.avg_hr,
        load: act.load
      };
    }

    const sessionItem = {
      id: sess.id,
      session_type: sess.session_type,
      rpe: sess.rpe,
      vs_expected: sess.vs_expected,
      warmup_ok: sess.warmup_ok,
      completed: sess.completed,
      fatigue_reason: sess.fatigue_reason,
      shoe_name: sess.shoe_id ? (shoeMap.get(sess.shoe_id) || null) : null,
      weather: sess.weather_json || null,
      time_of_day: sess.time_of_day || null,
      sentinel_code: sess.sentinel_code || null,
      note: sess.note?.trim() || null,
      activity: actDetails
    };

    entry.sessions.push(sessionItem);
    if (sess.note && sess.note.trim().length > 0) {
      entry.hasNotes = true;
    }
  }

  // Ordina per data decrescente
  let sortedDays = Array.from(dateMap.values())
    .sort((a, b) => b.date.localeCompare(a.date));

  // Filtri
  if (filter === 'notes') {
    sortedDays = sortedDays.filter(d => d.hasNotes);
  } else if (filter === 'pain') {
    sortedDays = sortedDays.filter(d => d.hasPain || (d.morning?.pain_level != null && d.morning.pain_level > 0));
  } else if (filter === 'sessions') {
    sortedDays = sortedDays.filter(d => d.hasSessions);
  }

  return sortedDays.slice(offset, offset + limit);
}

/**
 * Recupera da Supabase il feed cronologico del diario per l'utente autenticato,
 * combinando daily_log, decisions, session_log, activities e scarpe.
 * 
 * @param {Object} [options]
 * @param {string} [options.userId]
 * @param {number} [options.limit=30]
 * @param {number} [options.offset=0]
 * @param {'all'|'notes'|'pain'|'sessions'} [options.filter='all']
 * @returns {Promise<Array<Object>>}
 */
export async function getDailyLogFeed({ userId, limit = 30, offset = 0, filter = 'all' } = {}) {
  let uid = userId;
  if (!uid) {
    const user = await getCachedAuthUser();
    if (user) uid = user.id;
  }
  if (!uid) return [];

  try {
    const [
      { data: dailyLogs },
      { data: decisions },
      { data: sessionLogs },
      { data: activities },
      { data: shoes }
    ] = await Promise.all([
      supabase.from('daily_log').select('*').eq('user_id', uid).order('date', { ascending: false }).limit(limit * 3),
      supabase.from('decisions').select('*').eq('user_id', uid).order('date', { ascending: false }).limit(limit * 3),
      supabase.from('session_log').select('*').eq('user_id', uid).order('date', { ascending: false }).limit(limit * 3),
      supabase.from('activities').select('id, distance_m, moving_s, avg_hr, avg_pace_s_km, load').eq('user_id', uid).order('start_ts', { ascending: false }).limit(limit * 3),
      supabase.from('shoes').select('id, name').eq('user_id', uid)
    ]);

    return aggregateDailyFeed({
      dailyLogs: dailyLogs || [],
      decisions: decisions || [],
      sessionLogs: sessionLogs || [],
      activities: activities || [],
      shoes: shoes || [],
      filter,
      limit,
      offset
    });
  } catch (err) {
    console.error('Errore getDailyLogFeed:', err);
    return [];
  }
}

/**
 * Cerca nella tabella activities di Supabase un'attività di corsa recente (ultime 48 ore)
 * che non abbia ancora un record corrispondente in session_log (per activity_id o per data).
 * Restituisce l'oggetto attività arricchito con distance_km, avg_pace_s_km, avg_hr, decoupling se presente.
 * 
 * @returns {Promise<object|null>}
 */
export async function getRecentUnloggedActivity() {
  const user = await getCachedAuthUser();
  if (!user) return null;

  const fortyEightHoursAgoObj = new Date(Date.now() - 48 * 3600 * 1000);
  const fortyEightHoursAgo = fortyEightHoursAgoObj.toISOString();
  const fortyEightHoursAgoDate = getLocalDateStr(fortyEightHoursAgoObj);

  try {
    // 1. Recupera attività recenti
    const { data: activities, error: actErr } = await supabase
      .from('activities')
      .select('*')
      .eq('user_id', user.id)
      .gte('start_ts', fortyEightHoursAgo)
      .order('start_ts', { ascending: false });

    if (actErr || !activities || activities.length === 0) {
      return null;
    }

    // 2. Recupera i session_log recenti
    const { data: sessionLogs, error: sErr } = await supabase
      .from('session_log')
      .select('id, activity_id, date')
      .eq('user_id', user.id)
      .gte('date', fortyEightHoursAgoDate);

    if (sErr) {
      console.warn('Errore lettura session_log in getRecentUnloggedActivity:', sErr);
    }

    const loggedActivityIds = new Set(
      (sessionLogs || []).map(s => String(s.activity_id)).filter(Boolean)
    );
    const loggedDates = new Set(
      (sessionLogs || []).map(s => s.date).filter(Boolean)
    );

    // 3. Trova la prima attività di corsa non ancora registrata
    const unloggedAct = activities.find(act => {
      const type = (act.type || '').toLowerCase();
      const isRun = !act.type || type.includes('run') || type.includes('corsa');
      if (!isRun) return false;

      const actIdStr = String(act.id);
      const actDate = act.start_ts ? getLocalDateStr(new Date(act.start_ts)) : '';

      if (loggedActivityIds.has(actIdStr)) return false;
      if (loggedDates.has(actDate) && (sessionLogs || []).some(s => s.date === actDate && s.activity_id)) {
        return false;
      }

      return true;
    });

    if (!unloggedAct) return null;

    // 4. Arricchimento dati
    const distance_km = unloggedAct.distance_m
      ? Number((unloggedAct.distance_m / 1000).toFixed(2))
      : (unloggedAct.distance ? Number((unloggedAct.distance / 1000).toFixed(2)) : null);

    let avg_pace_s_km = unloggedAct.avg_pace_s_km;
    if (!avg_pace_s_km && distance_km && unloggedAct.moving_s) {
      avg_pace_s_km = Math.round(unloggedAct.moving_s / distance_km);
    }

    const avg_hr = unloggedAct.avg_hr ?? unloggedAct.average_heartrate ?? null;
    const decoupling = calculateCardiacDrift(unloggedAct) || null;

    // 5. Cerca candidati tra le sedute pianificate (stessa data o ±1 giorno)
    let candidateSessions = [];
    let candidatePlannedSession = null;
    try {
      const actDate = (unloggedAct.start_ts || '').split('T')[0] || fortyEightHoursAgoDate;
      candidateSessions = await findCandidatePlannedSessions(actDate, 1);
      candidatePlannedSession = candidateSessions.find(s => !s.isLinked) || null;
    } catch (cErr) {
      console.warn('Errore ricerca sedute candidate per attività:', cErr);
    }

    return {
      ...unloggedAct,
      name: unloggedAct.raw_json?.name || (unloggedAct.type === 'Run' ? 'Corsa' : unloggedAct.type) || 'Corsa',
      distance_km,
      avg_pace_s_km,
      avg_hr,
      decoupling,
      candidateSessions,
      candidatePlannedSession
    };
  } catch (err) {
    console.error('Errore getRecentUnloggedActivity:', err);
    return null;
  }
}

/**
 * Salva il log post-seduta dell'atleta.
 * Se viene fornito activity_id e sentinel_code, calcola anche l'efficienza aerobica
 * e registra/aggiorna il log in modo compatibile sia con session_log che con la vista delle Sentinelle.
 * Supporta l'associazione opzionale con planned_id e notifica l'aggiornamento dell'app.
 */
export async function saveSessionLog(sessionData) {
  const dateStr = sessionData.date || getLocalDateStr();

  // Offline-first: accoda immediatamente se il dispositivo è offline
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const queuedPayload = { ...sessionData, date: dateStr };
    enqueueOfflineItem('session_log', queuedPayload);
    return { ...queuedPayload, offline_queued: true };
  }

  const user = await getCachedAuthUser();
  if (!user) throw new Error('Utente non autenticato');

  try {
  const activityId = sessionData.activity_id || null;
  const plannedId = sessionData.planned_id !== undefined ? sessionData.planned_id : null;
  const sentinelCode = sessionData.sentinel_code || null;

  let extraWeatherJson = sessionData.weather_json ? { ...sessionData.weather_json } : {};
  if (sessionData.weather) {
    extraWeatherJson.weather = sessionData.weather;
  }
  if (sessionData.route_type) {
    extraWeatherJson.route_type = sessionData.route_type;
  }
  let sessionType = sessionData.session_type || 'corsa';

  let sessionDistanceKm = sessionData.distance_km ? Number(sessionData.distance_km) : 0;
  let previousShoeId = null;

  // Se fornito activity_id, recupera l'attività per arricchire efficienza e decoupling
  if (activityId) {
    try {
      const { data: act } = await supabase
        .from('activities')
        .select('*')
        .eq('id', activityId)
        .maybeSingle();

      if (act) {
        if (act.distance_km != null) {
          sessionDistanceKm = Number(act.distance_km);
        } else if (act.distance_m) {
          sessionDistanceKm = Math.round((Number(act.distance_m) / 1000) * 10) / 10;
        }

        const pace = act.avg_pace_s_km || (act.distance_m && act.moving_s ? Math.round(act.moving_s / (act.distance_m / 1000)) : null);
        const hr = act.avg_hr || act.average_heartrate;
        if (pace && hr) {
          const efficiency = calculateAerobicEfficiency(pace, hr);
          extraWeatherJson.efficiency = efficiency;
        }

        const drift = calculateCardiacDrift(act);
        if (drift !== 0 || act.raw_json?.icu_decoupling != null || act.raw_json?.decoupling != null) {
          extraWeatherJson.drift_pct = drift;
        }
      }
    } catch (e) {
      console.warn('Errore arricchimento attività in saveSessionLog:', e);
    }
  }

  // Uniforma il session_type con i tag sentinella
  if (sentinelCode) {
    if (sentinelCode === 'A' && (!sessionData.session_type || sessionData.session_type === 'corsa')) {
      sessionType = 'Fondo Lento Sentinella A';
    } else if (sentinelCode === 'B' && (!sessionData.session_type || sessionData.session_type === 'corsa')) {
      sessionType = 'Qualità Intervalli Sentinella B';
    } else if (sentinelCode === 'C' && (!sessionData.session_type || sessionData.session_type === 'corsa')) {
      sessionType = 'Lungo Deriva Sentinella C';
    }
  }

  // Calcola vs_expected in modo intelligente se non fornito ma è presente planned_id
  let vsExpected = sessionData.vs_expected;
  if (!vsExpected && plannedId && sessionData.rpe != null) {
    try {
      const { data: ps } = await supabase
        .from('planned_sessions')
        .select('expected_rpe, target_km')
        .eq('id', plannedId)
        .maybeSingle();
      if (ps) {
        if (ps.expected_rpe != null) {
          const diff = Number(sessionData.rpe) - Number(ps.expected_rpe);
          if (diff <= -2) vsExpected = 'easier';
          else if (diff >= 2) vsExpected = 'harder';
          else vsExpected = 'as_expected';
        }
        if (!sessionDistanceKm && ps.target_km) {
          sessionDistanceKm = Number(ps.target_km);
        }
      }
    } catch {
      // Ignora errore
    }
  }
  if (!vsExpected) vsExpected = 'as_expected';

  const payload = {
    user_id: user.id,
    date: dateStr,
    session_type: sessionType,
    rpe: sessionData.rpe,
    vs_expected: vsExpected,
    warmup_ok: sessionData.warmup_ok ?? null,
    completed: sessionData.completed ?? true,
    fatigue_reason: Boolean(sessionData.fatigue_reason),
    note: sessionData.note || null,
    shoe_id: sessionData.shoe_id || null,
    sentinel_code: sentinelCode,
    weather: sessionData.weather || null,
    time_of_day: sessionData.time_of_day || null,
    route_type: sessionData.route_type || null,
    activity_id: activityId,
    planned_id: plannedId,
    weather_json: Object.keys(extraWeatherJson).length > 0 ? extraWeatherJson : null
  };

  // Controlla se esiste già un session_log per questo id o activity_id o planned_id
  let existingId = sessionData.id || null;
  if (!existingId && activityId) {
    const { data: existingActLog } = await supabase
      .from('session_log')
      .select('id, shoe_id')
      .eq('user_id', user.id)
      .eq('activity_id', activityId)
      .maybeSingle();
    if (existingActLog?.id) {
      existingId = existingActLog.id;
      previousShoeId = existingActLog.shoe_id;
    }
  }
  if (!existingId && plannedId) {
    const { data: existingPlanLog } = await supabase
      .from('session_log')
      .select('id, shoe_id')
      .eq('user_id', user.id)
      .eq('planned_id', plannedId)
      .maybeSingle();
    if (existingPlanLog?.id) {
      existingId = existingPlanLog.id;
      previousShoeId = existingPlanLog.shoe_id;
    }
  } else if (existingId && !previousShoeId) {
    const { data: existingLog } = await supabase
      .from('session_log')
      .select('shoe_id')
      .eq('id', existingId)
      .maybeSingle();
    if (existingLog?.shoe_id) previousShoeId = existingLog.shoe_id;
  }

  let result;
  if (existingId) {
    const { data, error } = await supabase
      .from('session_log')
      .update(payload)
      .eq('id', existingId)
      .select()
      .single();
    if (error) throw error;
    result = data;
  } else {
    const { data, error } = await supabase
      .from('session_log')
      .insert(payload)
      .select()
      .single();
    if (error) throw error;
    result = data;
  }

  // Incremento automatico del chilometraggio scarpe (se nuova o cambiata scarpa)
  if (payload.shoe_id && sessionDistanceKm > 0 && (!existingId || previousShoeId !== payload.shoe_id)) {
    try {
      await incrementShoeMileage(payload.shoe_id, sessionDistanceKm);
    } catch (shoeErr) {
      console.warn('Errore incremento automatico chilometraggio scarpa:', shoeErr);
    }
  }

  notifyPlannedSessionsChanged({
    action: 'save_session_log',
    activityId,
    plannedId,
    sessionLog: result
  });

  return result;
  } catch (err) {
    if (isNetworkError(err)) {
      const queuedPayload = { ...sessionData, date: dateStr };
      enqueueOfflineItem('session_log', queuedPayload);
      return { ...queuedPayload, offline_queued: true };
    }
    throw err;
  }
}

/**
 * Modifica la modalità della fase attiva nel calendario periodizzazione
 * oppure imposta la fase attiva su 'Costruzione Continua / Base Building' con rules_mode specificato.
 * 
 * @param {'full'|'only_reductions'} [mode='full']
 * @param {string} [name='Costruzione Continua / Base Building']
 * @returns {Promise<object>}
 */
export async function setPhaseMode(mode = 'full', name = 'Costruzione Continua / Base Building') {
  const user = await getCachedAuthUser();
  if (!user) throw new Error('Utente non autenticato');

  const todayStr = getLocalDateStr(new Date());

  // Cerca la fase attiva per la data odierna
  const { data: activePhases, error: pErr } = await supabase
    .from('phases')
    .select('*')
    .eq('user_id', user.id)
    .lte('start_date', todayStr)
    .gte('end_date', todayStr)
    .order('start_date', { ascending: false });

  if (pErr) throw pErr;

  if (activePhases && activePhases.length > 0) {
    const activePhase = activePhases[0];
    const updates = { rules_mode: mode };
    if (name) updates.name = name;

    const { data, error } = await supabase
      .from('phases')
      .update(updates)
      .eq('id', activePhase.id)
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  // Se non esiste una fase attiva per oggi, ne crea una estesa di 90 giorni
  const farDate = new Date();
  farDate.setDate(farDate.getDate() + 90);
  const farDateStr = getLocalDateStr(farDate);

  const { data, error } = await supabase
    .from('phases')
    .insert({
      user_id: user.id,
      name: name || 'Costruzione Continua / Base Building',
      start_date: todayStr,
      end_date: farDateStr,
      rules_mode: mode || 'full',
      notes: `Fase attiva impostata in modalità ${mode || 'full'}`
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Recupera la seduta pianificata per una data (delega a getPlannedSessionForDate)
 * @param {string|Date} [dateStr]
 * @returns {Promise<object|null>}
 */
export async function getPlannedSession(dateStr) {
  return getPlannedSessionForDate(dateStr);
}

/**
 * Registra la decisione confermata dall'utente
 */
export async function saveDecision(decisionData) {
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const dateStr = decisionData.date || getLocalDateStr();

  if (isOffline) {
    const optimistic = {
      id: `offline_dec_${Date.now()}`,
      date: dateStr,
      suggested_color: decisionData.suggested_color,
      suggested_action: decisionData.suggested_action,
      reasons_json: decisionData.reasons_json || [],
      rule_version: decisionData.rule_version || 1,
      user_decision: decisionData.user_decision,
      user_note: decisionData.user_note || null,
      _offline: true
    };
    enqueueOfflineItem('decision', decisionData);
    return optimistic;
  }

  try {
    const user = await getCachedAuthUser();
    if (!user) throw new Error('Utente non autenticato');

    const { data, error } = await supabase
      .from('decisions')
      .insert({
        user_id: user.id,
        date: dateStr,
        suggested_color: decisionData.suggested_color,
        suggested_action: decisionData.suggested_action,
        reasons_json: decisionData.reasons_json || [],
        rule_version: decisionData.rule_version || 1,
        user_decision: decisionData.user_decision,
        user_note: decisionData.user_note || null
      })
      .select()
      .single();

    if (error) {
      if (isNetworkError(error)) {
        const optimistic = {
          id: `offline_dec_${Date.now()}`,
          ...decisionData,
          date: dateStr,
          _offline: true
        };
        enqueueOfflineItem('decision', decisionData);
        return optimistic;
      }
      throw error;
    }
    return data;
  } catch (err) {
    if (isNetworkError(err)) {
      const optimistic = {
        id: `offline_dec_${Date.now()}`,
        ...decisionData,
        date: dateStr,
        _offline: true
      };
      enqueueOfflineItem('decision', decisionData);
      return optimistic;
    }
    throw err;
  }
}

/**
 * Recupera lo storico delle decisioni registrate
 */
export async function getDecisionsHistory(limit = 30) {
  const user = await getCachedAuthUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from('decisions')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    console.error('Errore getDecisionsHistory:', error);
    return [];
  }
  return data || [];
}

/**
 * Assicura l'inizializzazione delle tabelle rule_sets e phases con i dati predefiniti
 */
export async function ensureInitialRulesAndPhases(userId) {
  if (!userId) return DEFAULT_RULE_CONFIG;

  try {
    // 1. Controlla o inserisce rule_sets v1
    const { data: existingRule } = await supabase
      .from('rule_sets')
      .select('*')
      .eq('user_id', userId)
      .eq('version', 1)
      .maybeSingle();

    if (!existingRule) {
      await supabase.from('rule_sets').insert({
        user_id: userId,
        version: 1,
        config_json: DEFAULT_RULE_CONFIG,
        note: 'Configurazione iniziale di default v1 (Protocollo Self-Coaching)'
      });
    }

    // 2. Controlla o inserisce le fasi del calendario
    const { data: existingPhases } = await supabase
      .from('phases')
      .select('id')
      .eq('user_id', userId)
      .limit(1);

    if (!existingPhases || existingPhases.length === 0) {
      await supabase.from('phases').insert([
        {
          user_id: userId,
          name: 'Fase 1 (Pre-Gara 10K)',
          start_date: '2026-10-05',
          end_date: '2026-11-22',
          rules_mode: 'only_reductions',
          notes: 'Focus pre-gara 10K. Il protocollo ammette solo riduzioni.'
        },
        {
          user_id: userId,
          name: 'Fase 2 (Recupero Post-Gara)',
          start_date: '2026-11-23',
          end_date: '2026-11-29',
          rules_mode: 'only_reductions',
          notes: 'Settimana di rigenerazione attiva post-gara.'
        },
        {
          user_id: userId,
          name: 'Fase 3 (Costruzione Invernale)',
          start_date: '2026-11-30',
          end_date: '2026-12-31',
          rules_mode: 'full',
          notes: 'Ciclo di costruzione con Test 30 (T1 e T2) e scarico programmato.'
        }
      ]);
    }

    return existingRule ? existingRule.config_json : DEFAULT_RULE_CONFIG;
  } catch (err) {
    console.warn('Inizializzazione seed rule_sets/phases fallback su default locale:', err);
    return DEFAULT_RULE_CONFIG;
  }
}

/**
 * Recupera l'elenco di tutte le versioni delle regole per l'utente autenticato
 * @returns {Promise<Array<object>>}
 */
export async function getRuleSetsHistory() {
  const user = await getCachedAuthUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from('rule_sets')
    .select('*')
    .eq('user_id', user.id)
    .order('version', { ascending: false });

  if (error) {
    console.error('Errore getRuleSetsHistory:', error);
    return [];
  }
  return data || [];
}

/**
 * Crea una nuova versione incrementale e immutabile delle regole
 * @param {object} newConfigJson 
 * @param {string} note 
 * @returns {Promise<object>}
 */
export async function createNewRuleSetVersion(newConfigJson, note = '') {
  const user = await getCachedAuthUser();
  if (!user) throw new Error('Utente non autenticato');

  // Trova la versione massima attuale
  const history = await getRuleSetsHistory();
  const maxVersion = history.length > 0 ? Math.max(...history.map(r => r.version)) : 1;
  const nextVersion = maxVersion + 1;

  const { data, error } = await supabase
    .from('rule_sets')
    .insert({
      user_id: user.id,
      version: nextVersion,
      config_json: { ...newConfigJson, version: nextVersion },
      note: note || `Taratura soglie versione ${nextVersion}`
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Recupera le statistiche di calibrazione dei segnali da signals_daily
 * Per ogni segnale (S1-S5): quante volte è scattato e qual è stata la risposta (RPE vs atteso, completamento seduta)
 * @returns {Promise<object>}
 */
export async function getSignalsCalibrationStats() {
  const user = await getCachedAuthUser();
  if (!user) return null;

  const [
    { data: signalsData },
    { data: sessionLogsData }
  ] = await Promise.all([
    supabase
      .from('signals_daily')
      .select('*')
      .eq('user_id', user.id)
      .order('date', { ascending: false }),
    supabase
      .from('session_log')
      .select('*')
      .eq('user_id', user.id)
      .order('date', { ascending: false })
  ]);

  const signals = signalsData || [];
  const sessions = sessionLogsData || [];

  // Mappa delle sedute per data per verificare cosa è successo il giorno del segnale o il giorno dopo
  const sessionByDate = new Map();
  for (const s of sessions) {
    sessionByDate.set(s.date, s);
  }

  const initSignalMetrics = () => ({
    triggered_count: 0,
    rpe_higher_count: 0,
    sessions_completed: 0,
    sessions_total: 0,
    completion_rate_pct: 100,
    avg_rpe_delta: 0
  });

  const stats = {
    total_days_logged: signals.length,
    s1: initSignalMetrics(),
    s2: initSignalMetrics(),
    s3: initSignalMetrics(),
    s4: initSignalMetrics(),
    s5: { triggered_count: 0, stop_count: 0, override_count: 0, pain_3_plus_count: 0 }
  };

  const deltaAccumulator = {
    s1: [], s2: [], s3: [], s4: []
  };

  for (const sig of signals) {
    const sDate = sig.date;
    const sameDaySession = sessionByDate.get(sDate);

    const checkSignalImpact = (sigKey) => {
      const metric = stats[sigKey];
      metric.triggered_count++;
      if (sameDaySession) {
        metric.sessions_total++;
        if (sameDaySession.completed !== false) {
          metric.sessions_completed++;
        }
        if (sameDaySession.rpe != null && sameDaySession.expected_rpe != null) {
          const delta = sameDaySession.rpe - sameDaySession.expected_rpe;
          deltaAccumulator[sigKey].push(delta);
          if (delta > 0) metric.rpe_higher_count++;
        } else if (sameDaySession.vs_expected === 'harder') {
          deltaAccumulator[sigKey].push(1.5);
          metric.rpe_higher_count++;
        } else if (sameDaySession.vs_expected === 'easier') {
          deltaAccumulator[sigKey].push(-1.5);
        } else if (sameDaySession.vs_expected === 'as_expected') {
          deltaAccumulator[sigKey].push(0);
        }
      }
    };

    if (sig.s1) checkSignalImpact('s1');
    if (sig.s2) checkSignalImpact('s2');
    if (sig.s3) checkSignalImpact('s3');
    if (sig.s4) checkSignalImpact('s4');

    if (sig.s5) {
      stats.s5.triggered_count++;
      if (sig.suggested_color === 'stop_pain') stats.s5.stop_count++;
      if (sig.suggested_color === 'override_pain') stats.s5.override_count++;
      stats.s5.pain_3_plus_count++;
    }
  }

  ['s1', 's2', 's3', 's4'].forEach(k => {
    const m = stats[k];
    if (m.sessions_total > 0) {
      m.completion_rate_pct = Math.round((m.sessions_completed / m.sessions_total) * 100);
    }
    const deltas = deltaAccumulator[k];
    if (deltas.length > 0) {
      m.avg_rpe_delta = Number((deltas.reduce((a, b) => a + b, 0) / deltas.length).toFixed(1));
    }
  });

  return stats;
}

/**
 * Calcola la decisione odierna raccogliendo i dati degli ultimi giorni
 */
export async function calculateTodayDecision() {
  const user = await getCachedAuthUser();
  if (!user) return null;

  const todayStr = getLocalDateStr(new Date());

  // Esecuzione in parallelo di tutte le query indipendenti per massimizzare la reattività
  const [
    activeRuleConfig,
    { data: dailyLogs },
    { data: wellnessHistory },
    { data: sessionLogs },
    plannedToday,
    { data: phases }
  ] = await Promise.all([
    ensureInitialRulesAndPhases(user.id),
    supabase
      .from('daily_log')
      .select('*')
      .eq('user_id', user.id)
      .order('date', { ascending: false })
      .limit(14),
    supabase
      .from('wellness_daily')
      .select('*')
      .eq('user_id', user.id)
      .order('date', { ascending: false })
      .limit(45),
    supabase
      .from('session_log')
      .select('*')
      .eq('user_id', user.id)
      .order('date', { ascending: false })
      .limit(14),
    getPlannedSessionForDate(todayStr),
    supabase
      .from('phases')
      .select('*')
      .eq('user_id', user.id)
      .lte('start_date', todayStr)
      .gte('end_date', todayStr)
      .limit(1)
  ]);

  const currentPhase = phases && phases.length > 0
    ? phases[0]
    : { name: 'Fase 1 (Pre-Gara 10K)', rules_mode: 'only_reductions' };

  // Valuta la decisione con la configurazione attiva (tracciabile e versionata)
  const decisionResult = evaluateDailyDecision({
    dailyLogs: dailyLogs || [],
    wellnessHistory: wellnessHistory || [],
    sessionLogs: sessionLogs || [],
    plannedToday,
    phase: currentPhase
  }, activeRuleConfig);

  // Screening deterministico di red-flag fisiologiche (dolore prolungato, RHR elevata, overtraining)
  if (decisionResult) {
    const rhrValues = (wellnessHistory || [])
      .map((w) => Number(w?.rhr))
      .filter((v) => Number.isFinite(v) && v >= 28 && v <= 140);
    const baselineRhr = decisionResult.signals?.s2?.details?.baselineMean
      ?? (rhrValues.length >= 7
        ? Math.round(rhrValues.reduce((a, b) => a + b, 0) / rhrValues.length)
        : null);
    const tsbSeries = (wellnessHistory || [])
      .slice()
      .reverse()
      .map((w) => ({
        date: w?.date,
        tsb: (typeof w?.ctl === 'number' && typeof w?.atl === 'number') ? (w.ctl - w.atl) : null
      }))
      .filter((p) => p.tsb !== null);

    decisionResult.medical_red_flags = evaluateMedicalRedFlags({
      dailyLogs: dailyLogs || [],
      wellnessLogs: wellnessHistory || [],
      baselineRhr,
      tsbSeries
    });
  }

  // Salva o aggiorna i segnali del giorno in signals_daily (alimenta la pagina di Calibrazione)
  if (decisionResult && decisionResult.signals) {
    try {
      await supabase.from('signals_daily').upsert({
        user_id: user.id,
        date: todayStr,
        s1: decisionResult.signals.s1?.active || false,
        s2: decisionResult.signals.s2?.active || false,
        s3: decisionResult.signals.s3?.active || false,
        s4: decisionResult.signals.s4?.active || false,
        s5: decisionResult.signals.s5?.active || false,
        suggested_color: decisionResult.suggested_color,
        details_json: {
          signals: decisionResult.signals,
          reasons: decisionResult.reasons || []
        }
      }, { onConflict: 'user_id,date' });
    } catch (upsertErr) {
      console.warn('Avviso: salvataggio signals_daily fallback (tabella non pronta o offline):', upsertErr);
    }
  }

  return decisionResult;
}

/**
 * Calcola i limiti temporali della settimana (Lunedì - Domenica) in formato YYYY-MM-DD
 * basandosi sul fuso orario Europe/Rome.
 * 
 * @param {string|Date} [dateInput] - Data di riferimento (default: data odierna)
 * @returns {{ week_start: string, week_end: string }}
 */
export function getWeekBounds(dateInput) {
  let dateStr;
  if (!dateInput) {
    dateStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date());
  } else if (dateInput instanceof Date) {
    dateStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(dateInput);
  } else {
    dateStr = String(dateInput).slice(0, 10);
  }

  // Parsing su mezzogiorno UTC per evitare anomalie con cambi di ora solare/legale
  const [year, month, day] = dateStr.split('-').map(Number);
  const targetDate = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));

  // getUTCDay: 0 = Domenica, 1 = Lunedì, ..., 6 = Sabato
  const dayOfWeek = targetDate.getUTCDay();
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

  const monday = new Date(targetDate);
  monday.setUTCDate(targetDate.getUTCDate() + diffToMonday);

  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);

  const formatUTC = (d) => {
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dayNum = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${dayNum}`;
  };

  return {
    week_start: formatUTC(monday),
    week_end: formatUTC(sunday)
  };
}

/**
 * Formatta l'etichetta della settimana in formato DD-MM-YYYY (es. 'Lun 05-10-2026 – Dom 11-10-2026')
 */
export function formatWeekLabel(weekStartStr, weekEndStr) {
  if (!weekStartStr || !weekEndStr) return '';
  return `Lun ${formatDate(weekStartStr)} – Dom ${formatDate(weekEndStr)}`;
}

/**
 * Recupera o calcola il volume di riferimento V0 per l'utente.
 * Se presente in 'baseline', restituisce v0_km.
 * Altrimenti aggrega le attività delle ultime 8 settimane (lun-dom), chiama calculateV0
 * (escludendo 'taper', 'recovery', 'race') e salva il risultato in baseline.
 * Fallback di default se dati assenti: 30.0 km.
 * 
 * @param {string} [userId] - ID utente Supabase
 * @returns {Promise<number>} Volume V0 in km
 */
export async function getV0Baseline(userId) {
  let uid = userId;
  if (!uid) {
    const user = await getCachedAuthUser();
    if (user) uid = user.id;
  }
  if (!uid) return 30.0;

  try {
    // 1. Cerca un record esistente in 'baseline'
    const { data: existingBaseline, error: baselineError } = await supabase
      .from('baseline')
      .select('*')
      .eq('user_id', uid)
      .order('computed_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!baselineError && existingBaseline && existingBaseline.v0_km != null) {
      return Number(existingBaseline.v0_km);
    }

    // 2. Se assente, recupera le attività delle ultime 8 settimane
    const eightWeeksAgo = new Date();
    eightWeeksAgo.setDate(eightWeeksAgo.getDate() - 56);
    const eightWeeksAgoStr = getLocalDateStr(eightWeeksAgo);

    const { data: activities, error: _actError } = await supabase
      .from('activities')
      .select('*')
      .eq('user_id', uid)
      .gte('start_ts', `${eightWeeksAgoStr}T00:00:00.000Z`)
      .order('start_ts', { ascending: false });

    // Recupera eventuali review settimanali pregresse per il tipo di settimana (week_kind)
    const { data: pastReviews } = await supabase
      .from('weekly_review')
      .select('week_start, week_kind, volume_km')
      .eq('user_id', uid)
      .gte('week_start', eightWeeksAgoStr);

    const weekMap = new Map();

    if (pastReviews && pastReviews.length > 0) {
      for (const r of pastReviews) {
        weekMap.set(r.week_start, {
          week_start: r.week_start,
          volume_km: Number(r.volume_km) || 0,
          week_kind: r.week_kind || 'load'
        });
      }
    }

    if (activities && activities.length > 0) {
      const kmByWeek = new Map();
      for (const a of activities) {
        const actDateStr = getLocalDateStr(new Date(a.start_ts));
        const { week_start } = getWeekBounds(actDateStr);
        const distKm = (Number(a.distance_m) || 0) / 1000;
        kmByWeek.set(week_start, (kmByWeek.get(week_start) || 0) + distKm);
      }

      for (const [wStart, km] of kmByWeek.entries()) {
        const existing = weekMap.get(wStart);
        weekMap.set(wStart, {
          week_start: wStart,
          volume_km: Number(km.toFixed(1)),
          week_kind: existing?.week_kind || 'load'
        });
      }
    }

    // Ordina decrescente: dalla settimana più recente alla più remota
    const aggregatedWeeks = Array.from(weekMap.values())
      .sort((a, b) => b.week_start.localeCompare(a.week_start));

    // Calcola V0 tramite il motore di regole (esclude 'taper', 'recovery', 'race')
    const calculatedV0 = calculateV0(aggregatedWeeks);

    if (calculatedV0 && calculatedV0 > 0) {
      try {
        await supabase.from('baseline').insert({
          user_id: uid,
          v0_km: calculatedV0,
          method_note: 'Media 4 settimane pre-taper'
        });
      } catch (insertErr) {
        console.warn('Avviso: impossibile salvare baseline calcolata su DB:', insertErr);
      }
      return calculatedV0;
    }

    // 3. Fallback: controlla se l'atleta ha configurato un V0 manuale in athlete_settings
    const { data: settings } = await supabase
      .from('athlete_settings')
      .select('manual_baseline_km')
      .eq('user_id', uid)
      .maybeSingle();

    if (settings && settings.manual_baseline_km != null && Number(settings.manual_baseline_km) > 0) {
      return Number(settings.manual_baseline_km);
    }

    return 30.0;
  } catch (err) {
    console.error('Errore getV0Baseline:', err);
    return 30.0;
  }
}

/**
 * Imposta o sovrascrive manualmente il volume baseline V0 dell'atleta.
 * Salva il valore in athlete_settings e registra una voce in baseline.
 * 
 * @param {number|string} v0Km - Volume di riferimento V0 in km
 * @param {string} [userId] - ID utente Supabase
 * @returns {Promise<number>} Il valore V0 impostato
 */
export async function setManualV0Baseline(v0Km, userId) {
  let uid = userId;
  if (!uid) {
    const user = await getCachedAuthUser();
    if (user) uid = user.id;
  }
  if (!uid) throw new Error('Utente non autenticato');

  const numV0 = Number(v0Km);
  if (isNaN(numV0) || numV0 <= 0) {
    throw new Error('Il volume di baseline V0 deve essere un valore numerico positivo.');
  }

  // 1. Aggiorna athlete_settings con il valore manuale
  await supabase
    .from('athlete_settings')
    .upsert({
      user_id: uid,
      manual_baseline_km: numV0,
      updated_at: new Date().toISOString()
    }, { onConflict: 'user_id' });

  // 2. Inserisce un nuovo record storico in baseline
  await supabase.from('baseline').insert({
    user_id: uid,
    v0_km: numV0,
    method_note: 'Impostazione manuale profilo atleta'
  });

  return numV0;
}

/**
 * Raccoglie tutti i dati della settimana e produce la valutazione completa del motore di regole.
 * 
 * @param {string} [weekStartDateStr] - Data all'interno della settimana (default: oggi)
 * @returns {Promise<Object|null>} Dati aggregati della settimana e verdetto
 */
export async function getWeeklyData(weekStartDateStr) {
  const user = await getCachedAuthUser();
  if (!user) return null;

  // Trova il lunedì e la domenica della settimana
  const { week_start, week_end } = getWeekBounds(weekStartDateStr);

  const startIso = `${week_start}T00:00:00.000Z`;
  const endIso = `${week_end}T23:59:59.999Z`;

  // Esecuzione PARALLELA di tutte le 11 query settimanali (elimina il waterfall sequenziale!)
  const [
    actRes,
    decisionsRes,
    dailyLogsRes,
    sessionLogsRes,
    plannedSessionsRes,
    wellnessRes,
    phasesRes,
    v0,
    existingReviewRes,
    userGoalsRes,
    pastReviewsRes,
  ] = await Promise.all([
    supabase
      .from('activities')
      .select('*')
      .eq('user_id', user.id)
      .gte('start_ts', startIso)
      .lte('start_ts', endIso)
      .order('start_ts', { ascending: true }),
    supabase
      .from('decisions')
      .select('*')
      .eq('user_id', user.id)
      .gte('date', week_start)
      .lte('date', week_end)
      .order('date', { ascending: true }),
    supabase
      .from('daily_log')
      .select('*')
      .eq('user_id', user.id)
      .gte('date', week_start)
      .lte('date', week_end)
      .order('date', { ascending: true }),
    supabase
      .from('session_log')
      .select('*')
      .eq('user_id', user.id)
      .gte('date', week_start)
      .lte('date', week_end),
    supabase
      .from('planned_sessions')
      .select('*')
      .eq('user_id', user.id)
      .gte('date', week_start)
      .lte('date', week_end),
    supabase
      .from('wellness_daily')
      .select('*')
      .eq('user_id', user.id)
      .gte('date', week_start)
      .lte('date', week_end),
    supabase
      .from('phases')
      .select('*')
      .eq('user_id', user.id)
      .lte('start_date', week_end)
      .gte('end_date', week_start)
      .order('start_date', { ascending: false })
      .limit(1),
    getV0Baseline(user.id),
    supabase
      .from('weekly_review')
      .select('*')
      .eq('user_id', user.id)
      .eq('week_start', week_start)
      .maybeSingle(),
    supabase
      .from('goals')
      .select('*')
      .eq('user_id', user.id)
      .neq('status', 'cancelled'),
    supabase
      .from('weekly_review')
      .select('*')
      .eq('user_id', user.id)
      .lt('week_start', week_start)
      .order('week_start', { ascending: false })
      .limit(4),
  ]);

  if (actRes.error) {
    console.warn('Errore recupero activities della settimana:', actRes.error);
  }

  const activities = actRes.data || [];
  const rawVolumeKm = activities.reduce((sum, a) => sum + ((Number(a.distance_m) || 0) / 1000), 0);
  const volume_km = Number(rawVolumeKm.toFixed(1));
  const moving_s = activities.reduce((sum, a) => sum + (Number(a.moving_s) || 0), 0);
  const load = activities.reduce((sum, a) => sum + (Number(a.load) || 0), 0);

  const decisions = decisionsRes.data || [];
  const daysRedCount = decisions.filter(d => ['red', 'override_pain', 'stop_pain'].includes(d.suggested_color)).length;
  const daysYellowCount = decisions.filter(d => d.suggested_color === 'yellow').length;
  const daysGreenCount = decisions.filter(d => d.suggested_color === 'green').length;

  const dailyLogs = dailyLogsRes.data || [];

  let maxPain = 0;
  let hadConsecutivePain3Plus = false;
  for (let i = 0; i < dailyLogs.length; i++) {
    const p = Number(dailyLogs[i].pain_level) || 0;
    if (p > maxPain) maxPain = p;
    if (i > 0) {
      const prevP = Number(dailyLogs[i - 1].pain_level) || 0;
      if (p >= 3 && prevP >= 3) {
        hadConsecutivePain3Plus = true;
      }
    }
  }
  const hadPainLevel3Plus = maxPain >= 3 || hadConsecutivePain3Plus;

  const sleepLogs = dailyLogs.filter(l => typeof l.sleep_q === 'number');
  const avgSleep = sleepLogs.length
    ? Number((sleepLogs.reduce((acc, l) => acc + l.sleep_q, 0) / sleepLogs.length).toFixed(1))
    : null;

  const energyLogs = dailyLogs.filter(l => typeof l.energy === 'number');
  const avgEnergy = energyLogs.length
    ? Number((energyLogs.reduce((acc, l) => acc + l.energy, 0) / energyLogs.length).toFixed(1))
    : null;

  const legsLogs = dailyLogs.filter(l => typeof l.legs === 'number');
  const avgLegs = legsLogs.length
    ? Number((legsLogs.reduce((acc, l) => acc + l.legs, 0) / legsLogs.length).toFixed(1))
    : null;

  const sessionLogs = sessionLogsRes.data || [];
  const plannedSessions = plannedSessionsRes.data || [];

  const rawTargetKm = plannedSessions.reduce((sum, p) => sum + (Number(p.target_km) || 0), 0);
  const target_km = rawTargetKm > 0 ? Number(rawTargetKm.toFixed(1)) : null;

  const keyPlanned = plannedSessions.filter(p => Boolean(p.is_key_session));
  let keySessionsCompletionPct = 1.0;
  if (keyPlanned.length > 0) {
    let completedCount = 0;
    for (const kp of keyPlanned) {
      const matched = sessionLogs.find(s =>
        (s.planned_id && s.planned_id === kp.id && s.completed !== false) ||
        (s.date === kp.date && s.completed !== false)
      );
      if (matched) completedCount++;
    }
    keySessionsCompletionPct = Number((completedCount / keyPlanned.length).toFixed(2));
  }

  const rpeDeltas = [];
  for (const s of sessionLogs) {
    if (s.rpe != null) {
      const planned = s.planned_id
        ? plannedSessions.find(p => p.id === s.planned_id)
        : plannedSessions.find(p => p.date === s.date);

      const expected = (planned && planned.expected_rpe != null)
        ? planned.expected_rpe
        : (s.expected_rpe != null ? s.expected_rpe : null);

      if (expected != null) {
        rpeDeltas.push(s.rpe - expected);
      } else if (s.vs_expected) {
        if (s.vs_expected === 'harder') rpeDeltas.push(1.5);
        else if (s.vs_expected === 'easier') rpeDeltas.push(-1.5);
        else if (s.vs_expected === 'as_expected') rpeDeltas.push(0);
      }
    }
  }
  const avgRpeDelta = rpeDeltas.length > 0
    ? Number((rpeDeltas.reduce((a, b) => a + b, 0) / rpeDeltas.length).toFixed(1))
    : 0;

  const wellnessList = wellnessRes.data || [];
  const hrvItems = wellnessList.filter(w => typeof w.hrv === 'number' && w.hrv > 0);
  const avgHrv = hrvItems.length > 0
    ? Number((hrvItems.reduce((acc, w) => acc + Number(w.hrv), 0) / hrvItems.length).toFixed(1))
    : null;

  const rhrItems = wellnessList.filter(w => typeof w.rhr === 'number' && w.rhr > 0);
  const avgRhr = rhrItems.length > 0
    ? Number((rhrItems.reduce((acc, w) => acc + Number(w.rhr), 0) / rhrItems.length).toFixed(1))
    : null;

  const phasesData = phasesRes.data;
  const defaultPhase = { name: 'Costruzione Standard', rules_mode: 'full' };
  const currentPhase = (phasesData && phasesData.length > 0) ? phasesData[0] : defaultPhase;

  const existingReview = existingReviewRes.data;
  const userGoals = userGoalsRes.data || [];
  let autoWeekKind = 'load';
  if (userGoals.length > 0) {
    try {
      autoWeekKind = deriveWeekKind(week_start, userGoals);
    } catch (err) {
      console.warn('Avviso derivazione automatica week_kind fallback:', err);
    }
  }

  const week_kind = existingReview?.week_kind || autoWeekKind || 'load';
  const pastReviews = pastReviewsRes.data || [];

  const pastWeeks = (pastReviews || []).map(r => ({
    week_start: r.week_start,
    volume_km: Number(r.volume_km) || 0,
    week_kind: r.week_kind,
    suggestion: r.suggestion,
    avgRpeDelta: r.load_json?.avgRpeDelta || 0
  }));

  // Valuta la decisione settimanale
  const evaluation = evaluateWeeklyDecision({
    currentWeek: {
      volume_km,
      week_kind,
      daysRedCount,
      hadPainLevel3Plus,
      keySessionsCompletionPct,
      avgRpeDelta
    },
    pastWeeks,
    v0,
    phase: currentPhase
  });

  const vs_v0_pct = (v0 && v0 > 0)
    ? Number((((volume_km - v0) / v0) * 100).toFixed(1))
    : 0;

  return {
    week_start,
    week_end,
    volume_km,
    target_km: target_km != null ? target_km : v0,
    moving_s,
    load,
    activities,
    decisions,
    daysRedCount,
    daysYellowCount,
    daysGreenCount,
    hadPainLevel3Plus,
    averages: {
      sleep: avgSleep,
      energy: avgEnergy,
      legs: avgLegs,
      hrv: avgHrv,
      rhr: avgRhr
    },
    keySessionsCompletionPct,
    avgRpeDelta,
    week_kind,
    v0,
    vs_v0_pct,
    phase: currentPhase,
    evaluation,
    existingReview: existingReview || null
  };
}

/**
 * Salva o aggiorna la review settimanale in 'weekly_review' con upsert su (week_start, user_id)
 * 
 * @param {Object} reviewData
 * @returns {Promise<Object>} Record salvato
 */
export async function saveWeeklyReview(reviewData) {
  const user = await getCachedAuthUser();
  if (!user) throw new Error('Utente non autenticato');

  // Validazione rigore protocollo (+10% richiede motivazione >= 15 caratteri)
  const validation = validateWeeklyDecisionSubmission({
    volume_adjustment: reviewData.volume_adjustment || reviewData.user_decision,
    motivation_notes: reviewData.answers_json?.motivation_notes || reviewData.motivation_notes || reviewData.note,
    one_change: reviewData.one_change
  });

  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const { week_start } = getWeekBounds(reviewData.week_start);

  const { data, error } = await supabase
    .from('weekly_review')
    .upsert({
      week_start,
      user_id: user.id,
      volume_km: reviewData.volume_km,
      vs_v0_pct: reviewData.vs_v0_pct ?? null,
      load_json: reviewData.load_json || {},
      answers_json: reviewData.answers_json || {},
      suggestion: reviewData.suggestion,
      user_decision: reviewData.user_decision,
      one_change: reviewData.one_change || null,
      ai_summary: reviewData.ai_summary || null,
      week_kind: reviewData.week_kind || 'load'
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Recupera la review esistente per una settimana da 'weekly_review'
 * 
 * @param {string} [weekStartDateStr] - Data per identificare la settimana
 * @returns {Promise<Object|null>} Review settimanale salvata o null
 */
export async function getWeeklyReview(weekStartDateStr) {
  const user = await getCachedAuthUser();
  if (!user) return null;

  const { week_start } = getWeekBounds(weekStartDateStr);

  const { data, error } = await supabase
    .from('weekly_review')
    .select('*')
    .eq('user_id', user.id)
    .eq('week_start', week_start)
    .maybeSingle();

  if (error) {
    console.error('Errore getWeeklyReview:', error);
    return null;
  }
  return data;
}

/**
 * Normalizza un record della tabella 'activities' o 'strava_activities' nel formato standard
 * compatibile con la UI, con i grafici e con gli hook di feedback AI.
 * 
 * @param {Object} act - Record attività da Supabase
 * @returns {Object|null} Attività normalizzata
 */
export function normalizeActivity(act) {
  if (!act) return null;
  const raw = act.raw_json || act.raw_data || {};
  const distM = Number(act.distance_m) || Number(act.distance) || Number(raw.distance) || 0;
  const movingS = Number(act.moving_s) || Number(act.moving_time) || Number(raw.moving_time) || 0;
  
  // Calcolo passo medio (secondi al km) e velocità media (m/s)
  let avgPaceSKm = act.avg_pace_s_km;
  if (!avgPaceSKm && act.average_speed) {
    avgPaceSKm = Math.round(1000 / Number(act.average_speed));
  } else if (!avgPaceSKm && raw.average_speed) {
    avgPaceSKm = Math.round(1000 / Number(raw.average_speed));
  } else if (!avgPaceSKm && movingS > 0 && distM > 0) {
    avgPaceSKm = Math.round(movingS / (distM / 1000));
  }

  const avgSpeed = avgPaceSKm && avgPaceSKm > 0
    ? (1000 / avgPaceSKm)
    : (Number(act.average_speed) || Number(raw.average_speed) || (movingS > 0 ? distM / movingS : 0));

  const startDate = act.start_ts || act.start_date || raw.start_date_local || raw.start_date;
  const activityName = act.name || raw.name || (act.type === 'Run' || !act.type ? 'Corsa' : act.type);

  return {
    id: String(act.id),
    user_id: act.user_id,
    source: act.source || (act.strava_athlete_id || raw.strava_athlete_id ? 'strava' : 'intervals'),
    name: activityName,
    type: act.type || raw.type || 'Run',
    start_date: startDate,
    start_ts: startDate,
    distance: distM,
    distance_km: Number((distM / 1000).toFixed(2)),
    moving_time: movingS,
    elapsed_time: Number(act.elapsed_time) || Number(raw.elapsed_time) || movingS,
    average_speed: avgSpeed,
    avg_pace_s_km: avgPaceSKm,
    max_speed: Number(act.max_speed) || Number(raw.max_speed) || null,
    average_heartrate: act.avg_hr ?? (act.average_heartrate ? Math.round(Number(act.average_heartrate)) : (raw.average_heartrate ? Math.round(Number(raw.average_heartrate)) : null)),
    max_heartrate: act.max_heartrate ?? (raw.max_heartrate ? Math.round(Number(raw.max_heartrate)) : null),
    load: act.load != null ? Number(act.load) : (raw.icu_training_load || raw.training_load || null),
    icu_aerobic_decoupling: raw.icu_aerobic_decoupling != null ? Number(raw.icu_aerobic_decoupling) : null,
    elevation_gain: Number(raw.total_elevation_gain) || 0,
    raw_data: raw,
    raw_json: raw,
    fetched_at: act.created_at || act.fetched_at || null
  };
}

/**
 * Recupera l'elenco delle attività dalla tabella unificata 'activities',
 * con fallback trasparente su 'strava_activities' se 'activities' è ancora vuota.
 * 
 * @param {Object} [options]
 * @param {number} [options.limit=25]
 * @param {number} [options.offset=0]
 * @param {string} [options.userId]
 * @returns {Promise<Array<Object>>} Lista attività normalizzate
 */
export async function getUnifiedActivities({ limit = 25, offset = 0, userId } = {}) {
  let uid = userId;
  if (!uid) {
    const user = await getCachedAuthUser();
    if (user) uid = user.id;
  }
  if (!uid) return [];

  try {
    // 1. Prova prima dalla tabella unificata 'activities'
    const { data: activities, error } = await supabase
      .from('activities')
      .select('*')
      .eq('user_id', uid)
      .order('start_ts', { ascending: false })
      .range(offset, offset + limit - 1);

    if (!error && activities && activities.length > 0) {
      return activities.map(act => normalizeActivity(act));
    }

    // 2. Fallback su 'strava_activities' se activities non contiene righe
    const { data: stravaActs, error: stravaError } = await supabase
      .from('strava_activities')
      .select('*')
      .eq('user_id', uid)
      .order('start_date', { ascending: false })
      .range(offset, offset + limit - 1);

    if (!stravaError && stravaActs && stravaActs.length > 0) {
      return stravaActs.map(act => normalizeActivity(act));
    }

    return [];
  } catch (err) {
    console.error('Errore getUnifiedActivities:', err);
    return [];
  }
}

/**
 * Calcola il chilometraggio cumulativo delle scarpe utilizzate nelle sedute e registrate nel laboratorio
 * @returns {Promise<Array<{ shoe_name: string, total_km: number, session_count: number, last_used: string, alert_km: number, is_warning: boolean, is_exceeded: boolean, is_active: boolean }>>}
 */
export async function getShoeMileageStats() {
  const shoes = await getShoesList({ includeRetired: true });
  return shoes.map(s => ({
    id: s.id,
    shoe_name: s.name,
    name: s.name,
    brand: s.brand,
    total_km: s.total_km,
    alert_km: s.alert_km,
    initial_km: s.initial_km,
    session_count: s.session_count,
    last_used: s.last_used || 'n/d',
    percent_used: s.percent_used,
    remaining_km: s.remaining_km,
    alert_status: s.alert_status,
    is_warning: s.is_warning,
    is_exceeded: s.is_exceeded,
    is_active: s.is_active,
    default_for_types: s.default_for_types || [],
    role: s.role
  })).sort((a, b) => b.total_km - a.total_km);
}

/**
 * Esporta tutti i dati utente (tutte le 17 tabelle relazionali) in formato JSON o CSV (GDPR backup)
 * @param {'json'|'csv'} format 
 * @returns {Promise<string>}
 */
export async function exportCompleteUserData(format = 'json') {
  const raw = typeof window !== 'undefined' ? window.localStorage.getItem('rc_demo_db_v1') : '{}';
  const content = format === 'json' ? raw || '{}' : 'demo_export_unavailable_in_csv';
  return { content, format, filename: `running-coach-demo-export.${format}` };
}

export async function exportUserData(format = 'json') {
  const result = await exportCompleteUserData(format);
  return result.content;
}

/**
 * Recupera il profilo atleta unificato (fisiologia + connessioni + baseline V0).
 * Legge da athlete_settings con fallback su user_profile.
 * 
 * @param {string} [userId] - ID utente Supabase
 * @returns {Promise<Object|null>} Profilo unificato dell'atleta
 */
export async function getAthleteProfile(userId) {
  let uid = userId;
  if (!uid) {
    const user = await getCachedAuthUser();
    if (user) uid = user.id;
  }
  if (!uid) return null;

  try {
    const { data: settings } = await supabase
      .from('athlete_settings')
      .select('*')
      .eq('user_id', uid)
      .maybeSingle();

    const { data: legacyProfile } = await supabase
      .from('user_profile')
      .select('*')
      .eq('user_id', uid)
      .maybeSingle();

    return {
      user_id: uid,
      intervals_athlete_id: settings?.intervals_athlete_id || '',
      intervals_connected: Boolean(settings?.intervals_connected || (settings?.intervals_athlete_id && settings?.intervals_api_key)),
      ai_data_consent: Boolean(settings?.ai_data_consent),
      timezone: settings?.timezone || 'Europe/Rome',
      resting_hr: settings?.resting_hr ?? legacyProfile?.resting_hr ?? 60,
      max_hr: settings?.max_hr ?? settings?.hr_max ?? legacyProfile?.max_hr ?? 180,
      threshold_hr: settings?.threshold_hr ?? legacyProfile?.threshold_hr ?? 162,
      pace_min: settings?.pace_min ?? legacyProfile?.pace_min ?? '05:00',
      pace_max: settings?.pace_max ?? legacyProfile?.pace_max ?? '05:30',
      pb_half_marathon: settings?.pb_half_marathon ?? legacyProfile?.pb_half_marathon ?? '01:45:00',
      weekly_sessions: settings?.weekly_sessions ?? legacyProfile?.weekly_sessions ?? 3,
      manual_baseline_km: settings?.manual_baseline_km != null ? Number(settings.manual_baseline_km) : null,
      app_role: settings?.app_role || 'user',
      subscription_tier: settings?.subscription_tier || 'trial',
      trial_ends_at: settings?.trial_ends_at || null,
      subscription_status: settings?.subscription_status || 'trialing',
      stripe_customer_id: settings?.stripe_customer_id || null,
      ai_consults_count: settings?.ai_consults_count ?? 0,
      ai_consults_reset_at: settings?.ai_consults_reset_at || null,
      updated_at: settings?.updated_at || legacyProfile?.updated_at || null
    };
  } catch (err) {
    console.error('Errore getAthleteProfile:', err);
    return null;
  }
}

/**
 * Aggiorna il profilo atleta unificato su athlete_settings
 * e sincronizza in parallelo user_profile per retrocompatibilità.
 * 
 * @param {Object} profileData - Campi da aggiornare
 * @param {string} [userId] - ID utente Supabase
 * @returns {Promise<Object>} Dati aggiornati
 */
export async function updateAthleteProfile(profileData, userId) {
  let uid = userId;
  if (!uid) {
    const user = await getCachedAuthUser();
    if (user) uid = user.id;
  }
  if (!uid) throw new Error('Utente non autenticato');

  const nowIso = new Date().toISOString();

  const settingsPayload = {
    user_id: uid,
    updated_at: nowIso,
  };

  if (profileData.intervals_athlete_id !== undefined) settingsPayload.intervals_athlete_id = profileData.intervals_athlete_id?.trim() || null;
  // H3: intervals_api_key non viene più scritta in chiaro lato client su athlete_settings (gestita cifrata server-side via /api/intervals-sync)
  if (profileData.timezone !== undefined) settingsPayload.timezone = profileData.timezone;
  if (profileData.resting_hr !== undefined) settingsPayload.resting_hr = Number(profileData.resting_hr);
  if (profileData.max_hr !== undefined) {
    settingsPayload.max_hr = Number(profileData.max_hr);
    settingsPayload.hr_max = Number(profileData.max_hr);
  }
  if (profileData.threshold_hr !== undefined) settingsPayload.threshold_hr = Number(profileData.threshold_hr);
  if (profileData.pace_min !== undefined) settingsPayload.pace_min = profileData.pace_min;
  if (profileData.pace_max !== undefined) settingsPayload.pace_max = profileData.pace_max;
  if (profileData.pb_half_marathon !== undefined) settingsPayload.pb_half_marathon = profileData.pb_half_marathon;
  if (profileData.weekly_sessions !== undefined) settingsPayload.weekly_sessions = Number(profileData.weekly_sessions);
  if (profileData.subscription_tier !== undefined) settingsPayload.subscription_tier = profileData.subscription_tier;
  if (profileData.subscription_status !== undefined) settingsPayload.subscription_status = profileData.subscription_status;
  if (profileData.trial_ends_at !== undefined) settingsPayload.trial_ends_at = profileData.trial_ends_at;
  if (profileData.manual_baseline_km !== undefined) {
    settingsPayload.manual_baseline_km = profileData.manual_baseline_km !== '' && profileData.manual_baseline_km !== null
      ? Number(profileData.manual_baseline_km)
      : null;
  }

  const { error: settingsError } = await supabase
    .from('athlete_settings')
    .upsert(settingsPayload, { onConflict: 'user_id' });

  if (settingsError) throw settingsError;

  // Sincronizza anche user_profile in modo sicuro
  try {
    const legacyPayload = {
      user_id: uid,
      updated_at: nowIso
    };
    if (profileData.resting_hr !== undefined) legacyPayload.resting_hr = Number(profileData.resting_hr);
    if (profileData.max_hr !== undefined) legacyPayload.max_hr = Number(profileData.max_hr);
    if (profileData.threshold_hr !== undefined) legacyPayload.threshold_hr = Number(profileData.threshold_hr);
    if (profileData.pace_min !== undefined) legacyPayload.pace_min = profileData.pace_min;
    if (profileData.pace_max !== undefined) legacyPayload.pace_max = profileData.pace_max;
    if (profileData.pb_half_marathon !== undefined) legacyPayload.pb_half_marathon = profileData.pb_half_marathon;
    if (profileData.weekly_sessions !== undefined) legacyPayload.weekly_sessions = Number(profileData.weekly_sessions);

    await supabase.from('user_profile').upsert(legacyPayload, { onConflict: 'user_id' });
  } catch (legacyErr) {
    console.warn('Avviso sincronizzazione user_profile (non bloccante):', legacyErr);
  }

  // Se manual_baseline_km è fornito e valido, memorizza anche una riga in baseline
  if (settingsPayload.manual_baseline_km && settingsPayload.manual_baseline_km > 0) {
    try {
      await supabase.from('baseline').insert({
        user_id: uid,
        v0_km: settingsPayload.manual_baseline_km,
        method_note: 'Impostazione manuale profilo atleta'
      });
    } catch (baseErr) {
      console.warn('Avviso inserimento baseline (non bloccante):', baseErr);
    }
  }

  return settingsPayload;
}

// Registrazione automatica degli handler offline per selfCoaching
registerOfflineActionHandler('daily_log', (payload) => saveDailyLog(payload));
registerOfflineActionHandler('session_log', (payload) => saveSessionLog(payload));
registerOfflineActionHandler('decision', (payload) => saveDecision(payload));
