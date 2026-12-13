/**
 * Missed Key Session Guardrail & Reorganizer
 * Task 3: Gestione deterministica e scientifica della seduta chiave saltata.
 * Conforme ad ADR-01 (Funzioni Pure, Senza Side-Effects).
 */

import { addDays } from './dateUtils';

/**
 * Tipi di seduta considerati "chiave" nel microciclo
 */
export const KEY_SESSION_TYPES = ['lungo', 'soglia', 'ripetute', 'medio', 'gara'];

/**
 * Rileva se nel giorno precedente (o negli ultimi 2 giorni) era programmata
 * una seduta chiave che non è stata registrata né completata.
 * 
 * @param {Array<object>} plannedSessions - Tutte le planned_sessions del periodo
 * @param {Record<string, object>} completedSessionsMap - Mappa id_seduta -> attività
 * @param {string} todayDateStr - Data odierna YYYY-MM-DD
 * @returns {object|null} La seduta chiave saltata, oppure null
 */
export function detectMissedKeySession(plannedSessions = [], completedSessionsMap = {}, todayDateStr) {
  if (!Array.isArray(plannedSessions) || !todayDateStr) return null;

  // Controlliamo prioritariamente ieri (e al massimo l'altro ieri)
  const yesterdayStr = addDays(todayDateStr, -1);
  const twoDaysAgoStr = addDays(todayDateStr, -2);

  const pastUncompletedKey = plannedSessions.find(s => {
    if (!s || !s.date) return false;
    // Solo date passate recenti
    if (s.date !== yesterdayStr && s.date !== twoDaysAgoStr) return false;
    
    // Deve essere una seduta chiave
    const isKey = Boolean(s.is_key_session) || KEY_SESSION_TYPES.includes((s.type || '').toLowerCase());
    if (!isKey) return false;

    // Se è già completata o associata, non è saltata
    if (completedSessionsMap[s.id] || s.completed) return false;

    return true;
  });

  return pastUncompletedKey || null;
}

/**
 * Risolve la decisione dell'atleta su come gestire la seduta saltata
 * @param {object} params
 * @param {'RECOVER_TODAY'|'SHIFT_TOMORROW'|'DROP'} params.action
 * @param {object} params.missedSession
 * @param {object} [params.todaySession]
 * @param {string} params.todayDate
 */
export function resolveMissedSessionPlan({ action, missedSession, todaySession, todayDate }) {
  if (!missedSession) {
    return { type: 'NONE' };
  }

  if (action === 'RECOVER_TODAY') {
    return {
      type: 'RECOVER_TODAY',
      sessionToUpdate: {
        ...missedSession,
        date: todayDate,
        notes: (missedSession.notes ? missedSession.notes + ' ' : '') + `[Recuperata da ${missedSession.date}]`
      },
      // Se oggi c'era già una seduta pianificata secondaria (es. corsa facile o riposo), va archiviata o sostituita
      sessionToArchiveOrDeleteId: todaySession?.id || null,
      advice: 'Hai scelto di recuperare la seduta oggi. Ricordati di mantenere adeguato riposo domani per assorbire lo stimolo.'
    };
  }

  if (action === 'SHIFT_TOMORROW') {
    const tomorrowStr = addDays(todayDate, 1);
    return {
      type: 'SHIFT_TOMORROW',
      sessionToUpdate: {
        ...missedSession,
        date: tomorrowStr,
        notes: (missedSession.notes ? missedSession.notes + ' ' : '') + `[Riprogrammata per il ${tomorrowStr}]`
      },
      advice: 'Seduta riprogrammata a domani. Verifica che il resto della settimana non accumuli due stimoli di qualità consecutivi.'
    };
  }

  // DROP: Scelta metodologicamente corretta consigliata dai migliori coach
  return {
    type: 'DROP',
    droppedSessionId: missedSession.id,
    advice: 'Non rincorrere i km: la costanza e la freschezza muscolare battono il recupero forzato. Avanti con il piano!'
  };
}
