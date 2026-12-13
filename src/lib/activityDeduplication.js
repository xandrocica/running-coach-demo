/**
 * Algoritmo di Deduplicazione Attività Multi-Fonte (Intervals.icu vs Strava)
 * Task 9.2 - Laboratorio Self-Coaching Athena
 * Conforme ad ADR-05 (Priorità Assoluta a Intervals.icu per TSS, Decoupling e HR Zones)
 */

/**
 * Converte qualsiasi formato timestamp in millisecondi epoch
 * @param {string|Date|number} ts 
 * @returns {number}
 */
export function getTimestampMs(ts) {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  const dt = new Date(ts);
  const time = dt.getTime();
  return isNaN(time) ? 0 : time;
}

/**
 * Estrae la distanza in metri da un oggetto attività eterogeneo
 * @param {object} act 
 * @returns {number}
 */
export function getDistanceMeters(act) {
  if (!act || typeof act !== 'object') return 0;
  if (typeof act.distance_m === 'number') return act.distance_m;
  if (typeof act.distance === 'number') return act.distance;
  if (typeof act.distance_km === 'number') return act.distance_km * 1000;
  return 0;
}

/**
 * Verifica se due attività corrispondono alla stessa identica uscita fisica.
 * Criterio del protocollo:
 * 1. Differenza temporale di avvio <= ±5 minuti (300 secondi)
 * 2. Differenza di distanza <= ±100 metri
 * 
 * @param {object} actA 
 * @param {object} actB 
 * @param {object} [options]
 * @param {number} [options.maxTimeDiffSec=300] - Finestra temporale massima in secondi (default 5 min)
 * @param {number} [options.maxDistanceDiffM=100] - Differenza distanza massima in metri (default 100m)
 * @returns {boolean}
 */
export function areActivitiesDuplicate(actA, actB, options = {}) {
  if (!actA || !actB) return false;

  const maxTimeDiffSec = options.maxTimeDiffSec ?? 300;
  const maxDistanceDiffM = options.maxDistanceDiffM ?? 100;

  const timeA = getTimestampMs(actA.start_ts || actA.start_date);
  const timeB = getTimestampMs(actB.start_ts || actB.start_date);

  if (!timeA || !timeB) return false;

  const diffTimeSec = Math.abs(timeA - timeB) / 1000;
  if (diffTimeSec > maxTimeDiffSec) {
    return false;
  }

  const distA = getDistanceMeters(actA);
  const distB = getDistanceMeters(actB);

  // Se entrambe hanno distanza registrata, verifica che la discrepanza sia <= maxDistanceDiffM
  if (distA > 0 && distB > 0) {
    const diffDistM = Math.abs(distA - distB);
    if (diffDistM > maxDistanceDiffM) {
      return false;
    }
  }

  return true;
}

/**
 * Cerca un duplicato per una determinata attività all'interno di una lista candidata
 * @param {object} targetAct 
 * @param {Array<object>} candidateList 
 * @param {object} [options]
 * @returns {{ isDuplicate: boolean, matchedActivity: object | null, diffTimeSec: number, diffDistanceM: number }}
 */
export function findDuplicateActivity(targetAct, candidateList = [], options = {}) {
  if (!targetAct || !Array.isArray(candidateList)) {
    return { isDuplicate: false, matchedActivity: null, diffTimeSec: 0, diffDistanceM: 0 };
  }

  const timeTarget = getTimestampMs(targetAct.start_ts || targetAct.start_date);
  const distTarget = getDistanceMeters(targetAct);

  for (const candidate of candidateList) {
    // Non confrontare l'attività con se stessa se hanno lo stesso ID
    if (candidate.id && targetAct.id && String(candidate.id) === String(targetAct.id)) {
      continue;
    }

    if (areActivitiesDuplicate(targetAct, candidate, options)) {
      const timeCand = getTimestampMs(candidate.start_ts || candidate.start_date);
      const distCand = getDistanceMeters(candidate);

      return {
        isDuplicate: true,
        matchedActivity: candidate,
        diffTimeSec: Math.abs(timeTarget - timeCand) / 1000,
        diffDistanceM: Math.abs(distTarget - distCand)
      };
    }
  }

  return { isDuplicate: false, matchedActivity: null, diffTimeSec: 0, diffDistanceM: 0 };
}

/**
 * Filtra e riconcilia una lista di attività in arrivo (incoming) rispetto a quelle già presenti nel database (existing).
 * Applica rigorosamente ADR-05:
 * - Se arriva Strava ma esiste già Intervals per la stessa corsa: scarta Strava (priorità a Intervals.icu).
 * - Se arriva Intervals ed esiste già Strava: esegue l'upgrade dell'attività da Strava ad Intervals.
 * - Se arriva lo stesso source: scarta i duplicati temporali ridondanti.
 * 
 * @param {Array<object>} incomingActivities - Nuove attività da inserire/sincronizzare
 * @param {Array<object>} existingActivities - Attività già salvate in tabella activities
 * @param {object} [options]
 * @returns {{ toInsert: Array<object>, toUpgrade: Array<{ existingId: string, upgradedActivity: object }>, toSkip: Array<{ activity: object, reason: string, matchedWith: object }> }}
 */
export function deduplicateActivitiesList(incomingActivities = [], existingActivities = [], options = {}) {
  const toInsert = [];
  const toUpgrade = [];
  const toSkip = [];

  // Mantiene traccia di tutte le attività attive per evitare duplicati anche all'interno dello stesso batch incoming
  const pool = [...existingActivities];

  for (const incoming of incomingActivities) {
    const matchResult = findDuplicateActivity(incoming, pool, options);

    if (!matchResult.isDuplicate) {
      toInsert.push(incoming);
      pool.push(incoming);
      continue;
    }

    const matched = matchResult.matchedActivity;
    const incomingSource = incoming.source || (incoming.id?.startsWith('strava_') ? 'strava' : 'intervals');
    const matchedSource = matched.source || (matched.id?.startsWith('strava_') ? 'strava' : 'intervals');

    // CASO 1: Incoming è Strava, ma esiste già Intervals -> SCARTA Strava (ADR-05)
    if (incomingSource === 'strava' && matchedSource === 'intervals') {
      toSkip.push({
        activity: incoming,
        reason: 'intervals_priority',
        matchedWith: matched
      });
      continue;
    }

    // CASO 2: Incoming è Intervals ed esiste una precedente Strava -> UPGRADE (ADR-05)
    if (incomingSource === 'intervals' && matchedSource === 'strava') {
      toUpgrade.push({
        existingId: matched.id,
        upgradedActivity: incoming
      });
      // Sostituisce nel pool locale per i successivi controlli del batch
      const idx = pool.findIndex(p => p.id === matched.id);
      if (idx !== -1) {
        pool[idx] = incoming;
      }
      continue;
    }

    // CASO 3: Stessa fonte o duplicato generico -> SCARTA
    toSkip.push({
      activity: incoming,
      reason: 'duplicate_same_run',
      matchedWith: matched
    });
  }

  return { toInsert, toUpgrade, toSkip };
}
