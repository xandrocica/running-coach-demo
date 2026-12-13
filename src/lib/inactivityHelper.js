import { supabase } from './supabase';
import { getLocalDateStr, addDays } from './dateUtils';
import { savePlannedSession, notifyPlannedSessionsChanged } from './trainingPlanService';

/**
 * Tipi di allenamento considerati di qualità o intensità elevata
 * da convertire in corsa facile durante la settimana di rientro.
 */
const QUALITY_OR_INTENSE_TYPES = new Set([
  'ripetute',
  'tempo',
  'soglia',
  'test',
  'medio',
  'fartlek',
  'interval',
  'salita',
  'gara'
]);

/**
 * Calcola i giorni di inattività trascorsi dall'ultima attività e determina
 * se proporre il rientro graduale (soglia default >= 8 giorni).
 *
 * @param {Object} params
 * @param {string|null} params.lastActivityDate Data YYYY-MM-DD dell'ultima corsa
 * @param {string} [params.todayDate] Data odierna YYYY-MM-DD
 * @param {number} [params.thresholdDays=8] Giorni minimi di fermo
 * @param {Array} [params.upcomingSessions=[]] Sedute pianificate nei prossimi 7gg
 * @returns {{ hasGap: boolean, daysSinceLastActivity: number | null, isEligible: boolean }}
 */
export function detectInactivityGap({
  lastActivityDate,
  todayDate = getLocalDateStr(new Date()),
  thresholdDays = 8,
  upcomingSessions = []
} = {}) {
  if (!lastActivityDate) {
    return {
      hasGap: false,
      daysSinceLastActivity: null,
      isEligible: false
    };
  }

  const cleanLastDateStr = String(lastActivityDate).split('T')[0];
  const cleanTodayStr = String(todayDate).split('T')[0];

  const lastDt = new Date(cleanLastDateStr + 'T00:00:00Z');
  const todayDt = new Date(cleanTodayStr + 'T00:00:00Z');

  const diffMs = todayDt.getTime() - lastDt.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  const hasGap = diffDays >= thresholdDays;

  // L'atleta è eleggibile se c'è un gap reale e ha almeno una seduta attiva (non riposo) nei prossimi 7gg
  const hasActiveUpcomingSessions = Array.isArray(upcomingSessions) &&
    upcomingSessions.some(s => s && s.type && s.type !== 'riposo');

  return {
    hasGap,
    daysSinceLastActivity: diffDays >= 0 ? diffDays : 0,
    isEligible: hasGap && hasActiveUpcomingSessions
  };
}

/**
 * Adatta le sedute dei prossimi 7 giorni per un rientro graduale in sicurezza:
 * - Riduzione del volume (default -30%)
 * - Conversione sedute di qualità in corsa facile Z1/Z2
 * - Disattivazione is_key_session
 * - Normalizzazione RPE a livello moderato/facile (default 4)
 * - Mantenimento dei giorni di riposo invariati
 *
 * @param {Array} upcomingSessions Array di sedute pianificate
 * @param {Object} [options={}]
 * @param {number} [options.reductionPct=30] Percentuale di scarico (30 = -30%)
 * @param {number} [options.minKm=4] Minimo chilometraggio per seduta
 * @param {number} [options.minMin=25] Minima durata per seduta in minuti
 * @param {number} [options.defaultRpe=4] RPE target per corsa facile
 * @returns {Array} Sedute adattate
 */
/**
 * Calcola la riduzione percentuale sicura a scaglioni in base ai giorni di stop
 * (previene rientri troppo aggressivi dopo stop prolungati > 28 giorni).
 */
export function getTieredReturnReductionPct(gapDays) {
  const days = Number(gapDays);
  if (!Number.isFinite(days) || days <= 0) return 30;
  if (days <= 14) return 25;
  if (days <= 28) return 40;
  return 50;
}

export function applyReturnToRunWeek(upcomingSessions = [], options = {}) {
  const {
    gapDays = null,
    reductionPct: explicitReductionPct,
    minKm = 4,
    minMin = 25,
    defaultRpe = 4
  } = options;

  const reductionPct =
    explicitReductionPct !== undefined
      ? explicitReductionPct
      : gapDays != null
        ? getTieredReturnReductionPct(gapDays)
        : 30;

  // Per pause > 28 giorni, limita la prima settimana di rientro a max 3 uscite di corsa
  const maxRunsForGap = gapDays != null && Number(gapDays) > 28 ? 3 : Infinity;
  let scheduledRunsCount = 0;

  return upcomingSessions.map(session => {
    if (!session) return session;

    // Se è riposo, non modificare
    if (session.type === 'riposo') {
      return { ...session };
    }

    scheduledRunsCount += 1;
    if (scheduledRunsCount > maxRunsForGap) {
      return {
        ...session,
        type: 'riposo',
        is_key_session: false,
        target_km: 0,
        target_min: 0,
        expected_rpe: 1,
        description: `[Rientro Graduale -${reductionPct}%] Riposo extra dopo pausa prolungata (>28gg)`,
        is_return_to_run: true,
      };
    }

    const isQuality = session.is_key_session || QUALITY_OR_INTENSE_TYPES.has(String(session.type).toLowerCase());

    // Ricalcolo chilometri
    let newKm = session.target_km;
    if (typeof session.target_km === 'number' && session.target_km > 0) {
      const reducedKm = Math.round((session.target_km * (100 - reductionPct)) / 10) / 10;
      // Se il chilometraggio originale era già inferiore al minimo, non forzarlo verso l'alto
      newKm = session.target_km < minKm
        ? Number(reducedKm.toFixed(1))
        : Number(Math.max(minKm, reducedKm).toFixed(1));
    }

    // Ricalcolo minuti
    let newMin = session.target_min;
    if (typeof session.target_min === 'number' && session.target_min > 0) {
      const reducedMin = Math.round((session.target_min * (100 - reductionPct)) / 100);
      newMin = session.target_min < minMin
        ? reducedMin
        : Math.max(minMin, reducedMin);
    }

    // Descrizione con tag trasparente
    const tag = `[Rientro Graduale -${reductionPct}%]`;
    let newDesc = session.description || '';
    if (!newDesc.includes('[Rientro Graduale')) {
      newDesc = isQuality
        ? `${tag} Riattivazione facile aerobica (${newKm || 6} km) al posto della qualità`
        : `${tag} ${newDesc || `Corsa facile ${newKm || ''} km`}`.trim();
    }

    return {
      ...session,
      type: isQuality ? 'facile' : session.type,
      is_key_session: false,
      expected_rpe: isQuality ? defaultRpe : Math.min(session.expected_rpe || defaultRpe, defaultRpe),
      target_km: newKm,
      target_min: newMin,
      description: newDesc,
      is_return_to_run: true
    };
  });
}

/**
 * Recupera l'ultima data di attività (corsa) registrata nel database
 * confrontando sia la tabella 'activities' che 'session_log'.
 *
 * @param {string} userId
 * @returns {Promise<string|null>} Data YYYY-MM-DD dell'ultima corsa
 */
export async function getLastRunActivityDate(userId) {
  if (!userId) return null;

  try {
    const [actRes, sessRes] = await Promise.all([
      supabase
        .from('activities')
        .select('start_ts, type')
        .eq('user_id', userId)
        .order('start_ts', { ascending: false })
        .limit(10),
      supabase
        .from('session_log')
        .select('date')
        .eq('user_id', userId)
        .order('date', { ascending: false })
        .limit(1)
    ]);

    const dates = [];

    // Trova l'attività più recente di tipo corsa
    if (actRes.data && actRes.data.length > 0) {
      const runAct = actRes.data.find(a => {
        const t = (a.type || '').toLowerCase();
        return !a.type || t.includes('run') || t.includes('corsa');
      });
      if (runAct?.start_ts) {
        dates.push(runAct.start_ts.split('T')[0]);
      }
    }

    // Ultimo session_log registrato
    if (sessRes.data && sessRes.data.length > 0 && sessRes.data[0].date) {
      dates.push(sessRes.data[0].date.split('T')[0]);
    }

    if (dates.length === 0) return null;

    // Ordina decrescente e restituisce la più recente
    dates.sort((a, b) => b.localeCompare(a));
    return dates[0];
  } catch (err) {
    console.warn('Errore nel recupero ultima data attività per inattività:', err);
    return null;
  }
}

/**
 * Recupera le sedute pianificate per i prossimi 7 giorni (da oggi a oggi+6).
 *
 * @param {string} userId
 * @param {string} todayIso YYYY-MM-DD
 * @returns {Promise<Array>}
 */
export async function getUpcomingWeekPlannedSessions(userId, todayIso) {
  if (!userId || !todayIso) return [];

  const endDate = addDays(todayIso, 6);

  try {
    const { data, error } = await supabase
      .from('planned_sessions')
      .select('*')
      .eq('user_id', userId)
      .gte('date', todayIso)
      .lte('date', endDate)
      .order('date', { ascending: true });

    if (error) {
      console.warn('Errore recupero planned_sessions per rientro graduale:', error);
      return [];
    }
    return data || [];
  } catch (err) {
    console.warn('Eccezione in getUpcomingWeekPlannedSessions:', err);
    return [];
  }
}

/**
 * Applica il protocollo di rientro graduale salvando le sedute modificate.
 *
 * @param {string} userId
 * @param {string} todayIso
 * @param {number} [reductionPct=30]
 * @returns {Promise<Array>} Sedute aggiornate
 */
export async function applyReturnToRunProtocol(userId, todayIso, optionsOrReductionPct = 30) {
  if (!userId || !todayIso) return [];

  const rawSessions = await getUpcomingWeekPlannedSessions(userId, todayIso);
  if (!rawSessions || rawSessions.length === 0) return [];

  const adaptOptions =
    typeof optionsOrReductionPct === 'object' && optionsOrReductionPct !== null
      ? optionsOrReductionPct
      : { reductionPct: optionsOrReductionPct };

  const adaptedSessions = applyReturnToRunWeek(rawSessions, adaptOptions);

  const updatedResults = [];
  for (const session of adaptedSessions) {
    // Salva tramite savePlannedSession che gestisce validazione Zod, offline queue e notifiche
    const saved = await savePlannedSession(session);
    updatedResults.push(saved);
  }

  // Notifica la sincronizzazione delle sedute
  notifyPlannedSessionsChanged({
    action: 'batch_update',
    source: 'return_to_run_week',
    count: updatedResults.length
  });

  return updatedResults;
}
