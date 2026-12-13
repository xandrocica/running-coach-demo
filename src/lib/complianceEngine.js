/**
 * Compliance Engine (Eseguito vs Pianificato)
 * Task 2: Valutazione deterministica della fedeltà al ritmo e volume.
 * Conforme alle regole di protocollo (ADR-01, Funzioni Pure, Zero Side Effects).
 */

import { formatPaceString } from './workoutExport';

/**
 * Converte un passo stringa (es. '4:30' o '4:30/km') in secondi al km
 */
function paceStringToSeconds(paceStr) {
  if (!paceStr) return null;
  const match = String(paceStr).match(/(\d+):(\d+)/);
  if (match) {
    return parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
  }
  return null;
}

/**
 * Valuta la compliance di una seduta eseguita rispetto a quella pianificata
 * @param {object} plannedSession - Record dalla tabella planned_sessions
 * @param {object} activity - Record da activities o strava_activities
 * @returns {object} { status, badgeColor, title, message, paceDiffSec, distanceDeltaKm, actualPaceStr, targetPaceStr }
 */
export function evaluateSessionCompliance(plannedSession, activity) {
  if (!plannedSession || !activity) {
    return {
      status: 'unknown',
      badgeColor: 'neutral',
      title: 'Dati Insufficienti',
      message: 'Impossibile calcolare il confronto tra programmato ed eseguito.',
      paceDiffSec: null,
      distanceDeltaKm: null,
      actualPaceStr: null,
      targetPaceStr: null
    };
  }

  // Estrazione distanza reale in km
  const actualKm = activity.distance 
    ? (Number(activity.distance) / 1000) 
    : (Number(activity.distance_km) || 0);

  // Estrazione tempo reale in secondi
  const actualSec = Number(activity.moving_time) || Number(activity.elapsed_time) || ((Number(activity.duration_min) || 0) * 60);

  // Calcolo passo reale al km
  const actualPaceSec = actualKm > 0 && actualSec > 0 
    ? Math.round(actualSec / actualKm) 
    : null;

  // Calcolo passo target pianificato
  let targetPaceSec = null;
  if (plannedSession.target_pace) {
    targetPaceSec = paceStringToSeconds(plannedSession.target_pace);
  } else if (Number(plannedSession.target_km) > 0 && Number(plannedSession.target_min) > 0) {
    targetPaceSec = Math.round((Number(plannedSession.target_min) * 60) / Number(plannedSession.target_km));
  }

  const plannedKm = Number(plannedSession.target_km) || actualKm;
  const distanceDeltaKm = Math.round((actualKm - plannedKm) * 10) / 10;
  const actualPaceStr = actualPaceSec ? formatPaceString(actualPaceSec) : null;
  const targetPaceStr = targetPaceSec ? formatPaceString(targetPaceSec) : null;

  if (!actualPaceSec || !targetPaceSec) {
    return {
      status: 'completed',
      badgeColor: 'success',
      title: 'Seduta Completata',
      message: `${actualKm.toFixed(1)} km completati.`,
      paceDiffSec: null,
      distanceDeltaKm,
      actualPaceStr,
      targetPaceStr
    };
  }

  // Delta: Negativo = più veloce del previsto; Positivo = più lento del previsto
  const paceDiffSec = actualPaceSec - targetPaceSec;
  const sessionType = (plannedSession.type || 'facile').toLowerCase();

  // 1. CORSE FACILI / LUNGHI / RIGENERANTI
  if (sessionType === 'facile' || sessionType === 'lungo' || sessionType === 'riposo') {
    if (paceDiffSec < -15) {
      const diffAbs = Math.abs(paceDiffSec);
      return {
        status: 'too_fast',
        badgeColor: 'warning',
        title: 'Lento Troppo Veloce ⚠️',
        message: `Hai corso ${diffAbs}"/km più veloce del target (${actualPaceStr} vs ${targetPaceStr}). Nei lenti rallenta: correre troppo forte accumula fatica e compromette la qualità delle sedute chiave.`,
        paceDiffSec,
        distanceDeltaKm,
        actualPaceStr,
        targetPaceStr
      };
    }

    if (paceDiffSec <= 20) {
      return {
        status: 'optimal',
        badgeColor: 'success',
        title: 'Ritmo Perfetto',
        message: `Ottima disciplina aerobica (${actualPaceStr} vs target ${targetPaceStr}). Hai stimolato il metabolismo lipidico preservando le gambe.`,
        paceDiffSec,
        distanceDeltaKm,
        actualPaceStr,
        targetPaceStr
      };
    }

    return {
      status: 'very_easy',
      badgeColor: 'info',
      title: 'Corsa Molto Rigenerante',
      message: `Passo rilassato (${actualPaceStr}). Ideale per smaltire tossine muscolari.`,
      paceDiffSec,
      distanceDeltaKm,
      actualPaceStr,
      targetPaceStr
    };
  }

  // 2. SEDUTE DI QUALITÀ / SOGLIA / GARA / MEDIO
  if (sessionType === 'soglia' || sessionType === 'medio' || sessionType === 'gara') {
    if (Math.abs(paceDiffSec) <= 8) {
      return {
        status: 'optimal',
        badgeColor: 'success',
        title: 'Target Centrato in Pieno 🎯',
        message: `Precisione millimetrica sul passo (${actualPaceStr} vs ${targetPaceStr}). Eccellente controllo dello sforzo!`,
        paceDiffSec,
        distanceDeltaKm,
        actualPaceStr,
        targetPaceStr
      };
    }

    if (paceDiffSec < -8) {
      const diffAbs = Math.abs(paceDiffSec);
      return {
        status: 'fast',
        badgeColor: 'info',
        title: 'Ritmo Più Veloce',
        message: `Hai girato ${diffAbs}"/km più forte del previsto (${actualPaceStr} vs ${targetPaceStr}). Verifica che le sensazioni e la FC non siano andate fuori scala.`,
        paceDiffSec,
        distanceDeltaKm,
        actualPaceStr,
        targetPaceStr
      };
    }

    return {
      status: 'slower',
      badgeColor: 'warning',
      title: 'Sotto Ritmo Target',
      message: `Passo medio più lento di ${paceDiffSec}"/km rispetto all'obiettivo (${actualPaceStr} vs ${targetPaceStr}). Possibile fatica residua o condizioni meteo/dislivello avverse.`,
      paceDiffSec,
      distanceDeltaKm,
      actualPaceStr,
      targetPaceStr
    };
  }

  // 3. RIPETUTE / INTERVALLI / ALTRO
  return {
    status: 'optimal',
    badgeColor: 'success',
    title: 'Intervalli Eseguiti',
    message: `Seduta completata con ${actualKm.toFixed(1)} km totali (${actualPaceStr} medio complessivo).`,
    paceDiffSec,
    distanceDeltaKm,
    actualPaceStr,
    targetPaceStr
  };
}
