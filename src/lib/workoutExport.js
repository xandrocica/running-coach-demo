/**
 * Workout Blocks Parser & Export (Garmin / Intervals.icu)
 * Task 1: Traduzione della seduta in blocchi strutturati per l'orologio.
 * Conforme a ADR-01 (Funzioni Pure & Zero Client Secrets).
 */

import { normalizePaceInput } from './formatters';

/**
 * Normalizza un valore o stringa di ritmo in formato standard 'M:SS/km'
 * @param {string|number} pace 
 * @returns {string|null}
 */
export function formatPaceString(pace) {
  if (pace === null || pace === undefined || pace === '') return null;

  if (typeof pace === 'number') {
    const mins = Math.floor(pace / 60);
    const secs = Math.round(pace % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}/km`;
  }

  const str = String(pace).trim();
  const cleaned = str.replace(/\s*(?:min\/km|\/km)\s*$/i, '');
  
  if (cleaned.includes(':')) {
    const [m, s] = cleaned.split(':');
    const minNum = parseInt(m, 10);
    const secNum = parseInt(s, 10);
    if (!isNaN(minNum) && !isNaN(secNum)) {
      return `${minNum}:${secNum < 10 ? '0' : ''}${secNum}/km`;
    }
  }

  const norm = normalizePaceInput(str);
  if (norm) {
    return norm.endsWith('/km') ? norm : `${norm}/km`;
  }
  return `${str}/km`;
}

/**
 * Calcola il ritmo teorico da min totali e km totali
 */
function derivePaceFromKmAndMin(km, min) {
  const k = Number(km);
  const m = Number(min);
  if (k > 0 && m > 0) {
    const paceSec = Math.round((m * 60) / k);
    return formatPaceString(paceSec);
  }
  return null;
}

/**
 * Analizza la descrizione e i metadati di una planned_session
 * e restituisce una rappresentazione a blocchi ordinati per l'orologio.
 * @param {object} session
 */
export function parseWorkoutBlocks(session = {}) {
  const rawDesc = session.description || '';
  const type = (session.type || 'facile').toLowerCase();
  const totalKm = Number(session.target_km) || 0;
  const totalMin = Number(session.target_min) || 0;

  // Estrazione ritmo target esplicito se presente nei tag [Ritmo: 4:30 min/km]
  let explicitPace = null;
  const paceTagMatch = rawDesc.match(/\[Ritmo:\s*([^\]]+)\]/i);
  if (paceTagMatch) {
    explicitPace = formatPaceString(paceTagMatch[1]);
  } else if (session.target_pace) {
    explicitPace = formatPaceString(session.target_pace);
  }

  // Risoluzione ritmo di fallback da tempo e distanza
  const derivedPace = derivePaceFromKmAndMin(totalKm, totalMin);
  const basePace = explicitPace || derivedPace || '5:00/km';

  // 1. Riconoscimento Ripetute / Frazioni (es. "5x1000m @ 4:20/km (rec. 60s jog)")
  const intervalRegex = /(\d+)\s*x\s*(\d+(?:\.\d+)?\s*(?:m|km|k)?)(?:\s*@\s*([^,\(\)\+]+))?(?:\s*\((?:rec\.?|recupero)\s*([^\)]+)\))?/i;
  const intervalMatch = rawDesc.match(intervalRegex);

  // 2. Riconoscimento Riscaldamento (es. "2km riscaldamento" o "1.5km risc")
  const warmupRegex = /(\d+(?:\.\d+)?)\s*(?:km|k)?\s*(?:risc|riscaldamento|warmup)/i;
  const warmupMatch = rawDesc.match(warmupRegex);

  // 3. Riconoscimento Defaticamento (es. "2km defaticamento" o "2km def")
  const cooldownRegex = /(\d+(?:\.\d+)?)\s*(?:km|k)?\s*(?:def|defaticamento|cooldown)/i;
  const cooldownMatch = rawDesc.match(cooldownRegex);

  const isInterval = Boolean(intervalMatch || type === 'ripetute' || type === 'soglia');

  if (isInterval && intervalMatch) {
    const reps = parseInt(intervalMatch[1], 10);
    const workDistRaw = intervalMatch[2].trim();
    const rawWorkPace = intervalMatch[3] ? intervalMatch[3].trim() : null;
    const rawRec = intervalMatch[4] ? intervalMatch[4].trim() : '90s';

    let workPace = explicitPace;
    if (rawWorkPace && /\d+:\d+/.test(rawWorkPace)) {
      workPace = formatPaceString(rawWorkPace.match(/\d+:\d+/)[0]);
    } else if (!workPace) {
      workPace = basePace;
    }

    // Estrazione pulita di tempo recupero (es. "60s" da "60s jog")
    let recoveryTime = rawRec;
    let recoveryHint = 'Jog / Camminata attiva';
    const recTimeMatch = rawRec.match(/^(\d+(?:[':.]\d+)?(?:s|m|''|')?)/i);
    if (recTimeMatch) {
      recoveryTime = recTimeMatch[1].trim();
      const hint = rawRec.slice(recTimeMatch[0].length).replace(/^[\s\-_,]+/, '').trim();
      if (hint) recoveryHint = hint;
    }

    const warmupDist = warmupMatch ? parseFloat(warmupMatch[1]) : (totalKm >= 8 ? 2 : 1.5);
    const cooldownDist = cooldownMatch ? parseFloat(cooldownMatch[1]) : (totalKm >= 8 ? 2 : 1.5);

    return {
      type,
      isInterval: true,
      totalKm,
      totalMin,
      warmup: {
        distanceKm: warmupDist,
        label: 'Riscaldamento',
        paceHint: 'Facile / Z1-Z2'
      },
      mainSet: {
        reps,
        workFraction: workDistRaw,
        workPace: workPace,
        recoveryTime: recoveryTime,
        recoveryHint: recoveryHint
      },
      cooldown: {
        distanceKm: cooldownDist,
        label: 'Defaticamento',
        paceHint: 'Rigenerante / Molto Facile'
      }
    };
  }

  // Sessione Continua (Facile, Lungo, Medio, Gara, Riposo)
  return {
    type,
    isInterval: false,
    totalKm,
    totalMin,
    warmup: null,
    mainSet: {
      reps: 1,
      workFraction: `${totalKm.toFixed(1)} km`,
      workPace: basePace,
      recoveryTime: null,
      recoveryHint: null
    },
    cooldown: null
  };
}

/**
 * Converte la seduta nel formato testuale standard di Intervals.icu / Garmin Workout Text.
 * Questa sintassi viene interpretata nativamente dagli orologi collegati (Garmin, Suunto, Coros).
 * @param {object} session 
 * @returns {string}
 */
export function generateIntervalsWorkoutText(session = {}) {
  const blocks = parseWorkoutBlocks(session);

  if (blocks.isInterval) {
    const { warmup, mainSet, cooldown } = blocks;
    const paceClean = (mainSet.workPace || '4:30/km').replace(/\s*(?:min\/km|\/km)\s*$/i, '');
    
    // Normalizzazione durata o distanza del recupero
    let recClean = (mainSet.recoveryTime || '60s').replace(/jog|passo|camminata/gi, '').trim();
    if (!recClean.endsWith('s') && !recClean.endsWith('m') && !recClean.endsWith('km')) {
      recClean = recClean.includes("'") ? recClean.replace("'", 'm') : `${recClean}s`;
    }

    return [
      `Warmup`,
      `- ${warmup.distanceKm.toFixed(1)}km Easy`,
      ``,
      `Main Set ${mainSet.reps}x`,
      `- ${mainSet.workFraction} @ ${paceClean}/km`,
      `- ${recClean} Easy`,
      ``,
      `Cooldown`,
      `- ${cooldown.distanceKm.toFixed(1)}km Easy`
    ].join('\n');
  }

  // Seduta continua
  const paceClean = (blocks.mainSet.workPace || '5:30/km').replace(/\s*(?:min\/km|\/km)\s*$/i, '');
  return [
    `Warmup`,
    `- 5m Easy`,
    ``,
    `Run`,
    `- ${blocks.totalKm.toFixed(1)}km @ ${paceClean}/km`,
    ``,
    `Cooldown`,
    `- 5m Easy`
  ].join('\n');
}

/**
 * Invia l'allenamento pianificato a Intervals.icu come Evento/Workout nel calendario
 * @param {object} session
 * @param {object} credentials { athleteId, apiKey }
 */
export async function pushWorkoutToIntervals(session, { athleteId, apiKey }) {
  if (!athleteId || !apiKey) {
    throw new Error('Credenziali Intervals.icu non configurate');
  }

  const workoutText = generateIntervalsWorkoutText(session);
  const basicAuthHeader = 'Basic ' + btoa(`API_KEY:${apiKey.trim()}`);
  const dateStr = session.date;

  const payload = {
    category: 'WORKOUT',
    start_date_local: `${dateStr}T07:00:00`,
    type: 'Run',
    name: `${(session.type || 'Corsa').toUpperCase()} · Athena Coach`,
    description: workoutText,
    moving_time: (Number(session.target_min) || 45) * 60
  };

  const res = await fetch(`https://intervals.icu/api/v1/athlete/${athleteId.trim()}/events`, {
    method: 'POST',
    headers: {
      'Authorization': basicAuthHeader,
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Errore Intervals.icu (${res.status}): ${errText}`);
  }

  return await res.json();
}
