import { getWeekBounds, getLocalDateStr, addDays } from '../dateUtils';
import { supabase } from '../supabase';
import { getCachedAuthUser } from '../authHelper';
import { saveGoal } from './goalsService';
import { calculateAerobicEfficiency } from '../sentinels';
import { adaptPlanForTerrain } from '../utils/terrainAdapter';
import { enforcePhysiologicalGuardrails } from '../guardrails/planGuardrails';
import { DEFAULT_QUALITY_ARCHETYPE, buildQualitySessionForArchetype } from '../archetypes/qualityArchetypes';
import { buildLongRunForArchetype } from '../archetypes/longRunModulator';
import { evaluateArchetypeCompatibility } from '../archetypes/archetypeCompatibility';

/**
 * Generatore Deterministico Scientifico del Piano Gara (Periodizzazione a 3 Fasi)
 * Conforme alle regole del protocollo di self-coaching.
 * 
 * Suddivide le settimane disponibili in:
 * - Base Aerobica (accumulo volume con blocchi 3 carico + 1 scarico)
 * - Costruzione / Soglia (lavori anaerobici e variazioni)
 * - Specifica Gara (ripetute a ritmo gara e lunghi qualificati)
 * - Tapering / Scarico Finale (ultime 1-2 settimane)
 */

export const RACE_DISTANCES = [
  { id: '5k', name: '5K', distance_m: 5000, defaultWeeks: 6 },
  { id: '10k', name: '10K', distance_m: 10000, defaultWeeks: 8 },
  { id: '21k', name: 'Mezza Maratona (21.1 km)', distance_m: 21097, defaultWeeks: 10 },
  { id: '42k', name: 'Maratona (42.2 km)', distance_m: 42195, defaultWeeks: 14 }
];

/**
 * Calcola la durata in settimane tra la data odierna (o inizio) e la data gara
 */
export function calculateWeeksToRace(raceDateStr, startDateStr = null) {
  if (!raceDateStr) return 8;
  const today = startDateStr ? new Date(startDateStr) : new Date();
  const race = new Date(raceDateStr);
  const diffTime = race.getTime() - today.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  const weeks = Math.max(3, Math.round(diffDays / 7));
  return weeks;
}

/**
 * Genera l'anteprima del piano gara periodizzato
 */
export function generateRacePlanPreview({
  raceName = 'Gara Obiettivo',
  raceDate,
  distanceM = 10000,
  targetTimeS = null,
  initialV0Km = 30,
  daysPerWeek = 4,
  preferredDays = [1, 3, 5, 7], // 1=Lun, 3=Mer, 5=Ven, 7=Dom
  thresholdPaceSec = 270, // 4'30"/km
  hasRecentTest = true,
  qualityArchetype = DEFAULT_QUALITY_ARCHETYPE,
  terrainConfig = null,
  athleteProfile = {},
  enforceGuardrails = true,
  startDate = null
}) {
  const todayStr = startDate || getLocalDateStr(new Date());
  const startMonday = getWeekBounds(todayStr).week_start;
  const weeksCount = calculateWeeksToRace(raceDate, startMonday);

  const parsedV0 = Number(initialV0Km);
  const v0 = Number.isFinite(parsedV0) && parsedV0 > 0 ? Math.max(8, parsedV0) : 20;
  const nDays = Math.max(3, Math.min(6, Number(daysPerWeek) || 4));
  const tPace = Number(thresholdPaceSec) || 270;
  const activePainLevel = Number(athleteProfile?.pain_level || 0);
  const isBeginnerVolume = v0 < 20;

  // Calcolo passo target di gara al km
  const racePaceSec = targetTimeS && distanceM > 0 
    ? Math.round(targetTimeS / (distanceM / 1000))
    : Math.round(tPace * 1.05);

  // Proporzione Fasi
  // Ultime 1-2 settimane: Taper
  const taperWeeks = weeksCount >= 10 ? 2 : 1;
  const remainingWeeks = weeksCount - taperWeeks;
  
  // Ripartizione del rimanente: ~40% Base, ~35% Costruzione, ~25% Specifica
  const baseWeeks = Math.max(1, Math.round(remainingWeeks * 0.4));
  const buildWeeks = Math.max(1, Math.round(remainingWeeks * 0.35));
  const specificWeeks = Math.max(1, remainingWeeks - baseWeeks - buildWeeks);

  const weeks = [];
  const allSessions = [];

  // Traccia il volume di carico pre-scarico così lo scarico -20% non fa decadere le settimane successive
  let loadVolume = v0;
  let currentVolume = v0;

  for (let w = 1; w <= weeksCount; w++) {
    const weekStart = addDays(startMonday, (w - 1) * 7);
    const weekEnd = addDays(weekStart, 6);

    // Identifica la fase
    let phaseName = 'Base Aerobica';
    let phaseKind = 'base';
    let isRecoveryWeek = (w % 4 === 0 && w < weeksCount - 1); // Ogni 4 settimane scarico 3+1

    if (w <= baseWeeks) {
      phaseName = 'Base Aerobica';
      phaseKind = 'base';
    } else if (w <= baseWeeks + buildWeeks) {
      phaseName = 'Costruzione & Soglia';
      phaseKind = 'build';
    } else if (w <= weeksCount - taperWeeks) {
      phaseName = 'Specifica Gara';
      phaseKind = 'specific';
    } else {
      phaseName = w === weeksCount ? 'Settimana Gara' : 'Scarico / Taper';
      phaseKind = 'taper';
      isRecoveryWeek = true;
    }

    // Progressione volume corretta: controlla taper prima di recoveryWeek e avanza da `loadVolume`
    if (w === 1) {
      loadVolume = v0;
      currentVolume = activePainLevel >= 3 ? Math.round(v0 * 0.7 * 10) / 10 : v0;
    } else if (phaseKind === 'taper') {
      const taperFactor = w === weeksCount ? 0.65 : 0.75;
      currentVolume = Math.round(loadVolume * taperFactor * 10) / 10;
    } else if (isRecoveryWeek) {
      currentVolume = Math.round(loadVolume * 0.8 * 10) / 10; // -20% scarico
    } else {
      loadVolume = Math.round(loadVolume * 1.05 * 10) / 10; // +5% progressivo dal carico pre-scarico
      currentVolume = loadVolume;
    }

    // Distribuzione sessioni nella settimana
    const weekSessions = [];
    const longRunDay = preferredDays[preferredDays.length - 1] || 7; // Ultimo giorno del set (es. Domenica)
    const qualityDay = preferredDays[1] || preferredDays[0] || 3; // Secondo giorno (es. Mercoledì)

    const sessionKmBase = currentVolume / nDays;
    const longKm = Math.min(currentVolume * 0.4, Math.round(sessionKmBase * 1.5 * 10) / 10);
    const regularKm = Math.round(((currentVolume - longKm) / (nDays - 1)) * 10) / 10;

    preferredDays.slice(0, nDays).forEach((dayNum, idx) => {
      // Calcola la data esatta del giorno (1=Lun ... 7=Dom)
      const dayOffset = (dayNum >= 1 && dayNum <= 7) ? dayNum - 1 : 6;
      const sessionDate = addDays(weekStart, dayOffset);

      let type = 'facile';
      let desc = 'Corsa facile di fondo lento per costruzione aerobica';
      let km = regularKm;
      let isKey = false;
      let expectedRpe = 4;

      // Test 30' solo se test assente, volume adeguato (>= 20 km/sett) e assenza di dolore S5 >= 3
      if (w === 1 && !hasRecentTest && !isBeginnerVolume && activePainLevel < 3 && idx === 1) {
        type = 'test';
        desc = "Test 30' All-Out: riscaldamento + 30 min continui al massimo ritmo per calibrare le soglie (solo in assenza di dolore)";
        km = Math.min(8, Math.max(5, regularKm));
        isKey = true;
        expectedRpe = 9;
      } else if (w === 1 && activePainLevel >= 5) {
        type = 'riposo';
        desc = 'STOP cautelativo per dolore S5 >= 5/10 attivo: riposo assoluto e valutazione specialistica.';
        km = 0;
        isKey = false;
        expectedRpe = 1;
      } else if (w === weeksCount && sessionDate === raceDate) {
        // GARA
        type = 'gara';
        desc = `🏁 GARA: ${raceName} (${(distanceM / 1000).toFixed(1)} km) - Obiettivo Target!`;
        km = Number((distanceM / 1000).toFixed(1));
        isKey = true;
        expectedRpe = 10;
      } else if (dayNum === longRunDay) {
        // LUNGO (Sentinella C) modulato in base all'archetipo selezionato
        const longRunConfig = buildLongRunForArchetype({
          archetypeId: qualityArchetype,
          targetKm: longKm,
          racePaceSec,
          phaseKind,
          targetDistM: distanceM
        });
        type = 'lungo';
        desc = longRunConfig.description;
        km = longKm;
        isKey = true;
        expectedRpe = longRunConfig.expectedRpe;
      } else if (dayNum === qualityDay && !isRecoveryWeek) {
        // QUALITÀ / SOGLIA / RIPETUTE orientate all'archetipo metodologico
        const qualityWorkout = buildQualitySessionForArchetype({
          archetypeId: qualityArchetype,
          targetKm: regularKm,
          weeklyVolumeKm: currentVolume,
          thresholdPaceSec: tPace,
          phaseKind
        });

        type = qualityWorkout.type;
        desc = qualityWorkout.description;
        isKey = qualityWorkout.isKeySession;
        expectedRpe = qualityWorkout.expectedRpe;
      } else {
        // CORSA FACILE / RIGENERANTE
        type = 'facile';
        desc = `Fondo lento rigenerante (${regularKm} km) a respirazione facile`;
        expectedRpe = 4;
      }

      const sessionObj = {
        date: sessionDate,
        type,
        description: desc,
        target_km: km,
        target_min: Math.round(km * (tPace * 1.15) / 60),
        is_key_session: isKey,
        expected_rpe: expectedRpe,
        source: 'race_plan_generator'
      };

      weekSessions.push(sessionObj);
      allSessions.push(sessionObj);
    });

    weeks.push({
      weekNum: w,
      weekStart,
      weekEnd,
      phaseName,
      phaseKind,
      isRecoveryWeek,
      totalKm: Math.round(weekSessions.reduce((acc, s) => acc + s.target_km, 0) * 10) / 10,
      sessions: weekSessions
    });
  }

  const compatibility = evaluateArchetypeCompatibility({
    archetypeId: qualityArchetype,
    distanceM,
    daysPerWeek: nDays,
    v0Km: v0,
    athleteProfile
  });

  const rawPlan = {
    raceName,
    raceDate,
    distanceM,
    targetTimeS,
    weeksCount,
    totalSessions: allSessions.length,
    totalKm: Math.round(allSessions.reduce((acc, s) => acc + s.target_km, 0)),
    weeks,
    sessions: allSessions,
    qualityArchetype,
    compatibility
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
 * Applica e salva il piano gara periodizzato nel database
 */
export async function applyRacePlan(plan, { saveAsGoal = true } = {}) {
  const user = await getCachedAuthUser();
  if (!user) throw new Error('Utente non autenticato');

  // 1. Salva o aggiorna l'obiettivo se richiesto
  if (saveAsGoal && plan.raceDate) {
    await saveGoal({
      name: plan.raceName || 'Gara Obiettivo',
      kind: 'target',
      race_date: plan.raceDate,
      distance_m: plan.distanceM,
      target_time_s: plan.targetTimeS,
      priority: 'A',
      plan_source: 'manual',
      status: 'planned',
      notes: `Piano generato da Athena Coach (${plan.weeksCount} settimane periodizzate).`
    }).catch(err => console.warn('Avviso salvataggio goal gara:', err));
  }

  // 2. Rimuove sedute programmate esistenti nell'intervallo
  if (plan.sessions.length > 0) {
    const startDate = plan.sessions[0].date;
    const endDate = plan.sessions[plan.sessions.length - 1].date;

    await supabase
      .from('planned_sessions')
      .delete()
      .eq('user_id', user.id)
      .gte('date', startDate)
      .lte('date', endDate)
      .catch(err => console.warn('Avviso eliminazione sedute precedenti:', err));

    // 3. Inserimento in blocco
    const toInsert = plan.sessions.map(s => ({
      user_id: user.id,
      date: s.date,
      type: s.type,
      description: s.description,
      target_km: s.target_km,
      target_min: s.target_min,
      is_key_session: s.is_key_session,
      expected_rpe: s.expected_rpe,
      source: 'race_plan_generator'
    }));

    const { data, error } = await supabase
      .from('planned_sessions')
      .insert(toInsert)
      .select();

    if (error) throw error;

    // Notifica l'evento per sincronizzare l'app
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('planned-sessions-updated'));
    }

    return data;
  }

  return [];
}
