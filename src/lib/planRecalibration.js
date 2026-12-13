/**
 * Plan Pace Recalibration Engine
 * Task 4: Aggiornamento a cascata dei ritmi futuri del piano su miglioramento o ricalibrazione del V0.
 * Conforme ad ADR-01 (Funzioni Pure, Testabili in Isolamento).
 */

import { formatPaceString } from './workoutExport';

/**
 * Converte un passo stringa (es. '4:30', '4:30/km', '4:30 min/km') in secondi
 */
function paceToSec(paceStr) {
  if (!paceStr) return null;
  const match = String(paceStr).match(/(\d+):(\d+)/);
  if (match) {
    return parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
  }
  return null;
}

/**
 * Ricalibra i ritmi delle sedute future in base al rapporto di variazione del V0.
 * 
 * @param {Array<object>} sessions - Tutte le planned_sessions
 * @param {number} oldV0Sec - Vecchio V0 o passo soglia in secondi (es. 280s = 4:40)
 * @param {number} newV0Sec - Nuovo V0 o passo soglia in secondi (es. 270s = 4:30)
 * @param {string} fromDateStr - Data a partire dalla quale ricalibrare (inclusa, YYYY-MM-DD)
 * @returns {Array<object>} Nuovo array di sedute con quelle future aggiornate
 */
export function recalibrateFutureSessionsPaces(sessions = [], oldV0Sec, newV0Sec, fromDateStr) {
  if (!Array.isArray(sessions) || sessions.length === 0) return [];
  
  const oldSec = Number(oldV0Sec);
  const newSec = Number(newV0Sec);

  if (!oldSec || !newSec || oldSec <= 0 || newSec <= 0 || oldSec === newSec) {
    return sessions;
  }

  const ratio = newSec / oldSec;

  return sessions.map(session => {
    // Non toccare sedute passate o già completate
    if (!session || !session.date || session.date < fromDateStr || session.completed) {
      return session;
    }

    // Se la seduta è un riposo, lasciala invariata
    if ((session.type || '').toLowerCase() === 'riposo') {
      return session;
    }

    const currentPaceSec = session.target_pace 
      ? paceToSec(session.target_pace)
      : (session.target_km && session.target_min ? Math.round((session.target_min * 60) / session.target_km) : null);

    if (!currentPaceSec) {
      return session;
    }

    const updatedPaceSec = Math.round(currentPaceSec * ratio);
    const updatedPaceStr = formatPaceString(updatedPaceSec);
    const updatedPaceDisplay = updatedPaceStr.replace(/\s*(?:min\/km|\/km)\s*$/i, '');

    // Ricalcolo minuti target se c'è distanza
    let updatedMin = session.target_min;
    if (session.target_km && Number(session.target_km) > 0) {
      updatedMin = Math.round((updatedPaceSec * Number(session.target_km)) / 60);
    }

    // Aggiornamento descrizione testuale
    let updatedDesc = session.description || '';
    if (updatedDesc.includes('[Ritmo:')) {
      updatedDesc = updatedDesc.replace(/\[Ritmo:\s*[^\]]+\]/i, `[Ritmo: ${updatedPaceDisplay} min/km]`);
    }

    // Aggiornamento frazioni "@ X:XX" se presenti
    if (/@\s*\d+:\d+/i.test(updatedDesc)) {
      const oldMatch = updatedDesc.match(/@\s*(\d+:\d+)/i);
      if (oldMatch) {
        const oldIntervalPaceSec = paceToSec(oldMatch[1]);
        if (oldIntervalPaceSec) {
          const newIntervalPaceSec = Math.round(oldIntervalPaceSec * ratio);
          const newIntervalPaceClean = formatPaceString(newIntervalPaceSec).replace(/\s*(?:min\/km|\/km)\s*$/i, '');
          updatedDesc = updatedDesc.replace(new RegExp(`@\\s*${oldMatch[1]}`, 'gi'), `@ ${newIntervalPaceClean}`);
        }
      }
    }

    return {
      ...session,
      target_pace: updatedPaceStr,
      target_min: updatedMin,
      description: updatedDesc
    };
  });
}
