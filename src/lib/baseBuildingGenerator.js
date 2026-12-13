/**
 * Modulo Generatore del Blocco di Costruzione Base (Base Building Generator)
 * Implementa la logica scientifica per blocchi su 4, 6 o 8 settimane.
 * Implementa la logica scientifica del protocollo di self-coaching.
 */

import { supabase } from './supabase';
import { getCachedAuthUser } from './authHelper';
import { getLocalDateStr, getWeekBounds, addDays, formatDateItalian } from './dateUtils';
import { getV0Baseline } from './selfCoaching';
import { adaptPlanForTerrain } from './utils/terrainAdapter';
import { enforcePhysiologicalGuardrails } from './guardrails/planGuardrails';
import { DEFAULT_QUALITY_ARCHETYPE } from './archetypes/qualityArchetypes';

/**
 * Mappatura giorni della settimana (1 = Lunedì ... 7 = Domenica)
 */
export const DAY_NAMES = [
  { id: 1, key: 'mon', short: 'Lun', label: 'Lunedì' },
  { id: 2, key: 'tue', short: 'Mar', label: 'Martedì' },
  { id: 3, key: 'wed', short: 'Mer', label: 'Mercoledì' },
  { id: 4, key: 'thu', short: 'Gio', label: 'Giovedì' },
  { id: 5, key: 'fri', short: 'Ven', label: 'Venerdì' },
  { id: 6, key: 'sat', short: 'Sab', label: 'Sabato' },
  { id: 7, key: 'sun', short: 'Dom', label: 'Domenica' }
];

/**
 * Giorni di default raccomandati per frequenza
 */
export const DEFAULT_DAYS_BY_FREQUENCY = {
  3: [1, 3, 6],       // Lun, Mer, Sab
  4: [1, 3, 5, 7],    // Lun, Mer, Ven, Dom
  5: [1, 2, 4, 6, 7]  // Lun, Mar, Gio, Sab, Dom
};

/**
 * Restituisce la data del prossimo lunedì disponibile (o lunedì odierno se oggi è lunedì)
 * @param {Date|string} [baseDate=new Date()]
 * @returns {string} Data in formato YYYY-MM-DD
 */
export function getDefaultNextMonday(baseDate = new Date()) {
  const todayStr = getLocalDateStr(baseDate);
  const bounds = getWeekBounds(todayStr);
  if (bounds.week_start === todayStr) {
    return bounds.week_start;
  }
  return addDays(bounds.week_start, 7);
}

/**
 * Profili di progressione volumetrica percentuali rispetto a V0 per le durate supportate:
 * - 4 settimane (3 carico + 1 scarico): W1=100%, W2=105%, W3=110%, W4=85%
 * - 6 settimane (2 blocchi 2+1): W1=100%, W2=105%, W3=85%, W4=105%, W5=110%, W6=90%
 * - 8 settimane (2 blocchi 3+1): W1=100%, W2=105%, W3=110%, W4=85%, W5=105%, W6=110%, W7=115%, W8=90%
 */
export const VOLUME_PROGRESSION_PROFILES = {
  4: [
    { week: 1, factor: 1.0, isRecovery: false, label: 'Carico 1' },
    { week: 2, factor: 1.05, isRecovery: false, label: 'Carico 2 (Test T1)' },
    { week: 3, factor: 1.10, isRecovery: false, label: 'Picco Carico' },
    { week: 4, factor: 0.85, isRecovery: true, label: 'Scarico Finale (Test T2)' }
  ],
  6: [
    { week: 1, factor: 1.0, isRecovery: false, label: 'Carico 1.1' },
    { week: 2, factor: 1.05, isRecovery: false, label: 'Carico 1.2 (Test T1)' },
    { week: 3, factor: 0.85, isRecovery: true, label: 'Scarico Intermedio' },
    { week: 4, factor: 1.05, isRecovery: false, label: 'Carico 2.1' },
    { week: 5, factor: 1.10, isRecovery: false, label: 'Picco Carico' },
    { week: 6, factor: 0.90, isRecovery: true, label: 'Scarico Finale (Test T2)' }
  ],
  8: [
    { week: 1, factor: 1.0, isRecovery: false, label: 'Carico 1.1' },
    { week: 2, factor: 1.05, isRecovery: false, label: 'Carico 1.2 (Test T1)' },
    { week: 3, factor: 1.10, isRecovery: false, label: 'Carico 1.3' },
    { week: 4, factor: 0.85, isRecovery: true, label: 'Scarico Intermedio' },
    { week: 5, factor: 1.05, isRecovery: false, label: 'Carico 2.1' },
    { week: 6, factor: 1.10, isRecovery: false, label: 'Carico 2.2' },
    { week: 7, factor: 1.15, isRecovery: false, label: 'Picco Carico' },
    { week: 8, factor: 0.90, isRecovery: true, label: 'Scarico Finale (Test T2)' }
  ]
};

/**
 * Normalizza e calcola l'elenco dei giorni settimanali attivi
 * Converte 0 in 7 (Domenica ISO) e garantisce esattamente `daysPerWeek` giorni ordinati
 * @param {Array<number>} preferredDays 
 * @param {number} daysPerWeek 
 * @returns {Array<number>}
 */
function resolveActiveDays(preferredDays = [1, 3, 6], daysPerWeek = 3) {
  const safeDays = Array.isArray(preferredDays) && preferredDays.length > 0
    ? preferredDays
    : [1, 3, 6];

  // Normalizza domenica (0 -> 7), deduplica e ordina
  const normalized = Array.from(new Set(safeDays.map(d => (Number(d) === 0 ? 7 : Number(d))))).sort((a, b) => a - b);

  if (normalized.length === daysPerWeek) {
    return normalized;
  }

  if (normalized.length > daysPerWeek) {
    // Mantiene l'ultimo giorno (weekend/lungo) e prende i primi (daysPerWeek - 1)
    const lastDay = normalized[normalized.length - 1];
    const firstDays = normalized.slice(0, daysPerWeek - 1);
    return [...firstDays, lastDay].sort((a, b) => a - b);
  }

  // Se mancano giorni, integra da un ordine di preferenza standard
  const standardPriority = [1, 3, 5, 6, 2, 4, 7];
  const result = [...normalized];
  for (const d of standardPriority) {
    if (!result.includes(d)) {
      result.push(d);
      if (result.length === daysPerWeek) break;
    }
  }
  return result.sort((a, b) => a - b);
}

/**
 * Genera il piano scientifico deterministico del Blocco di Costruzione Base
 * 
 * @param {object} params
 * @param {string|Date} [params.startDate] - Data di inizio
 * @param {number} [params.durationWeeks=4] - Durata del blocco in settimane (4, 6 o 8)
 * @param {number} [params.initialV0Km=30] - Volume iniziale di riferimento V0 in km
 * @param {number} [params.initialV0] - Alias per initialV0Km
 * @param {number} [params.daysPerWeek=3] - Frequenza settimanale sedute (2-7)
 * @param {number} [params.frequencyDays] - Alias per daysPerWeek
 * @param {Array<number>} [params.preferredDays=[1, 3, 6]] - Giorni preferiti (1=Lun ... 7=Dom o 0=Dom)
 * @param {number} [params.athletePaceSec=330] - Passo medio atleta in sec/km
 * @returns {object} { weeks, totalSessions, totalKm, summary, startDate, endDate, sessions, ... }
 */
export function generateBaseBuildingPlan({
  startDate,
  durationWeeks = 4,
  initialV0Km,
  initialV0,
  daysPerWeek,
  frequencyDays,
  preferredDays = [1, 3, 6],
  athletePaceSec = 330,
  qualityArchetype = DEFAULT_QUALITY_ARCHETYPE,
  terrainConfig = null,
  athleteProfile = {},
  enforceGuardrails = true
} = {}) {
  const duration = Number(durationWeeks);
  if (![4, 6, 8].includes(duration)) {
    throw new Error(`Durata blocco non supportata (${duration} sett). Ammessi: 4, 6 o 8 settimane.`);
  }

  const rawV0 = initialV0Km != null ? initialV0Km : (initialV0 != null ? initialV0 : 30);
  const v0 = Math.max(5, Number(rawV0) || 30);

  const rawDays = daysPerWeek != null ? daysPerWeek : (frequencyDays != null ? frequencyDays : 3);
  const nDays = Math.max(2, Math.min(7, Number(rawDays) || 3));
  const paceSec = Math.max(180, Number(athletePaceSec) || 330);

  // Allinea l'inizio del blocco al lunedì della settimana specificata (o corrente)
  const baseDateStr = startDate ? getLocalDateStr(startDate) : getLocalDateStr(new Date());
  const startMonday = getWeekBounds(baseDateStr).week_start;
  const endSunday = addDays(startMonday, duration * 7 - 1);

  const activeDays = resolveActiveDays(preferredDays, nDays);
  const progressionProfile = VOLUME_PROGRESSION_PROFILES[duration];

  const weeks = [];
  let totalKmAccumulator = 0;
  let totalSessionsCount = 0;

  for (let w = 0; w < duration; w++) {
    const weekNumber = w + 1;
    const weekProfile = progressionProfile[w];
    const weekMonday = addDays(startMonday, w * 7);
    const weekSunday = addDays(weekMonday, 6);

    // Volume target della settimana arrotondato a 1 decimale
    const targetKm = Math.round(v0 * weekProfile.factor * 10) / 10;
    const isTestWeek1 = weekNumber === 2;
    const isTestWeek2 = weekNumber === duration;

    // Indice dell'ultimo giorno preferito (Lungo - Sentinella C)
    const longSessionDayIdx = activeDays.length - 1;
    // Indice infrasettimanale centrale (Sentinella A o Test 30')
    const midWeekDayIdx = Math.floor((activeDays.length - 1) / 2);

    const weekSessions = [];

    // Calcolo preventivo km Sentinella C (~35% del volume settimanale)
    const longKm = Math.round(targetKm * 0.35 * 10) / 10;

    for (let dayIdx = 0; dayIdx < activeDays.length; dayIdx++) {
      const dayNum = activeDays[dayIdx];
      const offsetDays = dayNum - 1; // 1 (Lun) -> 0, 7 (Dom) -> 6
      const sessionDate = addDays(weekMonday, offsetDays);
      const dayMeta = DAY_NAMES.find(d => d.id === dayNum) || { label: 'Giorno', short: 'G' };

      if (dayIdx === longSessionDayIdx) {
        // Sentinella C (Corsa Lunga)
        const km = longKm;
        const targetMin = Math.round((km * paceSec) / 60);
        weekSessions.push({
          date: sessionDate,
          dayOfWeek: dayNum,
          dayName: dayMeta.label,
          dayShort: dayMeta.short,
          type: 'lungo',
          title: 'Lungo Aerobico (Sentinella C)',
          description: 'Lungo Sentinella C - Verifica tenuta aerobica e deriva cardiaca',
          target_km: km,
          target_min: targetMin,
          is_key_session: true,
          expected_rpe: 6,
          sentinel_tag: 'C',
          badge: '🏃‍♂️ Sentinella C',
          source: 'base_building_generator'
        });
      } else if (dayIdx === midWeekDayIdx && (isTestWeek1 || isTestWeek2)) {
        // Collocazione Test 30 minuti T1 o T2 infrasettimanale
        const isT1 = isTestWeek1;
        weekSessions.push({
          date: sessionDate,
          dayOfWeek: dayNum,
          dayName: dayMeta.label,
          dayShort: dayMeta.short,
          type: 'test',
          title: isT1 ? 'Test 30 Minuti (T1 Baseline)' : 'Test 30 Minuti (T2 Verifica Finale)',
          description: isT1
            ? 'Test 30 minuti T1 - Misurazione baseline soglia aerobica'
            : 'Test 30 minuti T2 - Misurazione incremento capacità misurata a fine blocco',
          target_km: 6,
          target_min: 30,
          is_key_session: true,
          expected_rpe: 8,
          sentinel_tag: isT1 ? 'T1' : 'T2',
          badge: isT1 ? "⏱️ Test 30' (T1)" : "⏱️ Test 30' (T2)",
          source: 'base_building_generator'
        });
      } else if (dayIdx === midWeekDayIdx && !isTestWeek1 && !isTestWeek2) {
        // Sentinella A (Fondo Lento) infrasettimanale (~25% del volume)
        const km = Math.round(targetKm * 0.25 * 10) / 10;
        const targetMin = Math.round((km * paceSec) / 60);
        weekSessions.push({
          date: sessionDate,
          dayOfWeek: dayNum,
          dayName: dayMeta.label,
          dayShort: dayMeta.short,
          type: 'facile',
          title: 'Fondo Lento (Sentinella A)',
          description: 'Fondo Lento Sentinella A - Monitoraggio efficienza aerobica passo/FC',
          target_km: km,
          target_min: targetMin,
          is_key_session: true,
          expected_rpe: 4,
          sentinel_tag: 'A',
          badge: '🛡️ Sentinella A',
          source: 'base_building_generator'
        });
      } else {
        // Sedute facili o complementari (placeholder per volume residuo)
        weekSessions.push({
          date: sessionDate,
          dayOfWeek: dayNum,
          dayName: dayMeta.label,
          dayShort: dayMeta.short,
          type: 'facile',
          title: 'Corsa Facile Rigenerante',
          description: 'Corsa Facile di rigenerazione',
          target_km: 0, // Verrà assegnato nel bilanciamento dei volumi residui
          target_min: 0,
          is_key_session: false,
          expected_rpe: 4,
          sentinel_tag: null,
          badge: null,
          source: 'base_building_generator'
        });
      }
    }

    // Bilanciamento del volume residuo tra le sedute facili non ancora quantificate
    const unassignedSessions = weekSessions.filter(s => s.target_km === 0);
    const assignedKmSum = weekSessions.reduce((sum, s) => sum + s.target_km, 0);
    const remainingKm = Math.round((targetKm - assignedKmSum) * 10) / 10;

    if (unassignedSessions.length > 0) {
      const basePerSession = Math.round((remainingKm / unassignedSessions.length) * 10) / 10;
      unassignedSessions.forEach((session, idx) => {
        if (idx === unassignedSessions.length - 1) {
          // L'ultima seduta assorbe gli arrotondamenti al decimale
          const currentSum = weekSessions
            .filter(s => s !== session)
            .reduce((sum, s) => sum + s.target_km, 0);
          session.target_km = Math.max(2, Math.round((targetKm - currentSum) * 10) / 10);
        } else {
          session.target_km = Math.max(2, basePerSession);
        }
        session.target_min = Math.round((session.target_km * paceSec) / 60);
      });
    }

    // Calcolo effettivo volume e statistiche settimana
    const weekActualKm = Math.round(weekSessions.reduce((sum, s) => sum + s.target_km, 0) * 10) / 10;
    totalKmAccumulator += weekActualKm;
    totalSessionsCount += weekSessions.length;

    const deltaPercent = Math.round((weekProfile.factor - 1) * 100);
    const weekType = weekProfile.isRecovery
      ? 'recovery'
      : weekProfile.factor >= 1.10
      ? 'peak'
      : 'load';

    weeks.push({
      weekNumber,
      factor: weekProfile.factor,
      label: weekProfile.label,
      isRecovery: weekProfile.isRecovery,
      type: weekType,
      deltaPercent,
      startDate: weekMonday,
      endDate: weekSunday,
      targetKm: weekActualKm,
      sessions: weekSessions
    });
  }

  const allSessions = weeks.flatMap(w => w.sessions);
  const totalKm = Math.round(totalKmAccumulator * 10) / 10;
  const peakVolume = Math.max(...weeks.map(w => w.targetKm));
  const avgVolume = Math.round((totalKm / duration) * 10) / 10;

  const coachNote = duration === 4
    ? "Questo ciclo di 4 settimane (3 carico + 1 scarico) è il formato ottimale per consolidare la capacità aerobica con minimo rischio di sovraccarico. Include il Test 30' di ingresso (T1) e il Test 30' di uscita (T2) nella settimana di scarico per quantificare oggettivamente l'avanzamento fisiologico."
    : duration === 6
    ? "Il blocco di 6 settimane introduce uno scarico intermedio alla 3ª settimana (-15%), permettendo al sistema muscolo-scheletrico di assorbire l'incremento prima di spingere verso il picco della 5ª settimana (+15%) e il test finale T2."
    : "Il macroblocco di 8 settimane struttura due onde complete 3+1. Rappresenta la preparazione di massima densità mitocondriale per costruire una riserva aerobica solida e duratura.";

  const rawPlan = {
    startDate: startMonday,
    endDate: endSunday,
    durationWeeks: duration,
    initialV0: v0,
    initialV0Km: v0,
    daysPerWeek: nDays,
    frequencyDays: nDays,
    preferredDays: activeDays,
    totalKm,
    totalPlannedKm: totalKm,
    totalSessions: totalSessionsCount,
    peakVolume,
    avgVolume,
    coachNote,
    qualityArchetype,
    summary: {
      durationWeeks: duration,
      initialV0Km: v0,
      daysPerWeek: nDays,
      preferredDays: activeDays,
      totalKm,
      totalSessions: totalSessionsCount,
      peakWeeklyKm: peakVolume,
      recoveryWeeks: weeks.filter(w => w.isRecovery).map(w => w.weekNumber),
      hasTestT1: true,
      hasTestT2: true
    },
    weeks,
    sessions: allSessions
  };

  // Pipeline di post-elaborazione: Terreno e Guardrail Fisiologici
  let processedPlan = rawPlan;
  if (terrainConfig) {
    processedPlan = adaptPlanForTerrain(processedPlan, terrainConfig);
  }
  if (enforceGuardrails) {
    processedPlan = enforcePhysiologicalGuardrails(processedPlan, {
      ...athleteProfile,
      daysPerWeek: nDays,
      v0Km: v0
    });
  }

  return processedPlan;
}

/**
 * Alias per compatibilità con il componente frontend BaseBuildingWizard
 */
export function generateBaseBuildingPreview(params) {
  return generateBaseBuildingPlan(params);
}

/**
 * Applica il piano di Costruzione Base persistendolo su Supabase:
 * Supporta sia la firma a oggetto singolo `{ plan, userId, clearExisting }`
 * sia la firma a parametri separati `(plan, options)`.
 * 
 * 1. Cancella le sedute pianificate esistenti nel periodo (se clearExisting/replaceExisting = true)
 * 2. Inserisce le nuove sedute in `public.planned_sessions` (source = 'base_building_generator')
 * 3. Crea o aggiorna la fase attiva in `public.phases`
 * 
 * @param {object} arg1
 * @param {object} [arg2]
 * @returns {Promise<{ success: boolean, count: number, phaseId: string, sessions?: object[] }>}
 */
export async function applyBaseBuildingPlan(arg1, arg2) {
  let plan;
  let userId;
  let clearExisting = true;
  let phaseName;

  if (arg1 && arg1.plan) {
    plan = arg1.plan;
    userId = arg1.userId;
    if (arg1.clearExisting !== undefined) clearExisting = arg1.clearExisting;
    if (arg1.replaceExisting !== undefined) clearExisting = arg1.replaceExisting;
    phaseName = arg1.phaseName;
  } else {
    plan = arg1;
    if (arg2) {
      if (arg2.clearExisting !== undefined) clearExisting = arg2.clearExisting;
      if (arg2.replaceExisting !== undefined) clearExisting = arg2.replaceExisting;
      userId = arg2.userId;
      phaseName = arg2.phaseName;
    }
  }

  if (!plan || !plan.weeks || !Array.isArray(plan.weeks)) {
    throw new Error('Oggetto plan non valido o incompleto');
  }

  let uid = userId;
  if (!uid) {
    const user = await getCachedAuthUser();
    if (!user) {
      throw new Error('Utente non autenticato in Supabase');
    }
    uid = user.id;
  }

  const startDate = plan.startDate;
  const endDate = plan.endDate;
  const durationWeeks = plan.durationWeeks || plan.weeks.length;
  const computedPhaseName = phaseName || `Costruzione Base (${durationWeeks} sett)`;

  // 1. Cancellazione sedute esistenti nell'intervallo se richiesto
  if (clearExisting && startDate && endDate) {
    const { error: delErr } = await supabase
      .from('planned_sessions')
      .delete()
      .eq('user_id', uid)
      .gte('date', startDate)
      .lte('date', endDate);

    if (delErr) {
      console.warn('Avviso cancellazione vecchie sedute:', delErr);
    }
  }

  // 2. Inserimento sedute pianificate
  const sessionsToInsert = (plan.sessions || plan.weeks.flatMap(w => w.sessions)).map(s => ({
    user_id: uid,
    date: s.date,
    type: s.type,
    description: s.description || null,
    target_km: s.target_km != null ? Number(s.target_km) : null,
    target_min: s.target_min != null ? Math.round(Number(s.target_min)) : null,
    is_key_session: Boolean(s.is_key_session),
    expected_rpe: s.expected_rpe != null ? Number(s.expected_rpe) : null,
    source: 'base_building_generator'
  }));

  let insertedData = [];
  if (sessionsToInsert.length > 0) {
    const { data: inserted, error: insErr } = await supabase
      .from('planned_sessions')
      .insert(sessionsToInsert)
      .select();

    if (insErr) {
      console.error('Errore durante inserimento in planned_sessions:', insErr);
      throw insErr;
    }
    insertedData = inserted || sessionsToInsert;
  }

  // 3. Creazione o aggiornamento fase in public.phases
  let phaseId = null;
  const { data: existingPhases, error: searchErr } = await supabase
    .from('phases')
    .select('id')
    .eq('user_id', uid)
    .gte('end_date', startDate)
    .lte('start_date', endDate)
    .limit(1);

  if (!searchErr && existingPhases && existingPhases.length > 0) {
    phaseId = existingPhases[0].id;
    const { error: updErr } = await supabase
      .from('phases')
      .update({
        name: computedPhaseName,
        rules_mode: 'full',
        start_date: startDate,
        end_date: endDate,
        notes: `Fase generata dal Blocco di Costruzione Base (${durationWeeks} sett)`
      })
      .eq('id', phaseId);

    if (updErr) {
      console.error('Errore aggiornamento phase:', updErr);
      throw updErr;
    }
  } else {
    const { data: newPhase, error: createErr } = await supabase
      .from('phases')
      .insert({
        user_id: uid,
        name: computedPhaseName,
        rules_mode: 'full',
        start_date: startDate,
        end_date: endDate,
        notes: `Fase generata dal Blocco di Costruzione Base (${durationWeeks} sett)`
      })
      .select('id')
      .single();

    if (createErr) {
      console.error('Errore creazione phase:', createErr);
      throw createErr;
    }
    phaseId = newPhase?.id || null;
  }

  return {
    success: true,
    count: sessionsToInsert.length,
    phaseId,
    sessions: insertedData
  };
}

export { getV0Baseline };
