/**
 * Modulo unificato di formattazione e parsing temporale/prestazionale
 * Unifica le conversioni per passo (pace), durata e velocità in tutta l'applicazione.
 */

/**
 * Converte secondi a km in stringa formato "M:SS" min/km (es. 300 -> "5:00", 299.6 -> "5:00").
 * Arrotonda prima i secondi totali per evitare bug tipo "4:60".
 * @param {number} seconds - Secondi per km
 * @param {{ style?: 'colon' | 'apostrophe' }} [options]
 * @returns {string} Passo formattato
 */
export function formatPace(seconds, { style = 'colon' } = {}) {
  if (!seconds || typeof seconds !== 'number' || seconds <= 0 || !isFinite(seconds)) return '--:--';
  const totalSecs = Math.round(seconds);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  const padded = secs.toString().padStart(2, '0');
  return style === 'apostrophe' ? `${mins}'${padded}"` : `${mins}:${padded}`;
}

/**
 * Calcolatore centralizzato delle 5 Zone Cardio (Z1–Z5) con metodo Karvonen (se FC a riposo presente)
 * o fallback %FCmax. Restituisce null se maxHr non è in range fisiologico.
 */
export function calculateHrZones(maxHr, restingHr = null) {
  const mhr = Number(maxHr);
  if (!Number.isFinite(mhr) || mhr < 110 || mhr > 230) return null;
  const rhr = Number(restingHr);
  const useKarvonen = Number.isFinite(rhr) && rhr >= 30 && rhr < mhr;

  const hrAtPct = (pct) =>
    useKarvonen ? Math.round(rhr + (mhr - rhr) * pct) : Math.round(mhr * pct);

  return {
    method: useKarvonen ? 'karvonen' : 'percent_hrmax',
    z1: { label: 'Z1 Recupero', min: hrAtPct(0.5), max: hrAtPct(0.6) },
    z2: { label: 'Z2 Aerobica', min: hrAtPct(0.6), max: hrAtPct(0.7) },
    z3: { label: 'Z3 Tempo/Medio', min: hrAtPct(0.7), max: hrAtPct(0.8) },
    z4: { label: 'Z4 Soglia', min: hrAtPct(0.8), max: hrAtPct(0.9) },
    z5: { label: 'Z5 VO2Max', min: hrAtPct(0.9), max: mhr },
  };
}

/**
 * Converte velocità in m/s in stringa passo "M:SS" min/km
 * @param {number} speedMps - Velocità in metri al secondo
 * @returns {string} Passo formattato
 */
export function formatSpeedToPace(speedMps) {
  if (!speedMps || typeof speedMps !== 'number' || speedMps <= 0 || !isFinite(speedMps)) return '--:--';
  const paceSecondsPerKm = 1000 / speedMps;
  return formatPace(paceSecondsPerKm);
}

/**
 * Converte durata in secondi in stringa "HH:MM:SS" o "MM:SS" (es. 3665 -> "01:01:05", 2999 -> "49:59")
 * @param {number} seconds - Durata totale in secondi
 * @param {boolean} [forceHours=false] - Forza visualizzazione ore anche se 0
 * @returns {string} Durata formattata
 */
export function formatDuration(seconds, forceHours = false) {
  if (!seconds || typeof seconds !== 'number' || seconds < 0 || !isFinite(seconds)) return '0:00';
  const totalSecs = Math.round(seconds);
  const hrs = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;

  if (hrs > 0 || forceHours) {
    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

// Alias per retrocompatibilità con Runalyze
export const formatSecondsToTime = formatDuration;

/**
 * Normalizza una stringa di passo inserita dall'utente in qualsiasi formato comune:
 * supporta "7:09", "7'09\"", "7’09”", "7.09", "7,09", "7:09/km", "7:09 min/km".
 * Restituisce sempre la stringa standard normalizzata (es. "7:09") oppure l'input ripulito.
 * 
 * @param {string} input - Testo inserito dall'atleta
 * @param {boolean} [withUnit=false] - Se aggiungere suffisso " min/km"
 * @returns {string} Passo normalizzato
 */
export function normalizePaceInput(input, withUnit = false) {
  if (!input || typeof input !== 'string') return '';
  const trimmed = input.trim();
  if (!trimmed) return '';

  // Rimuove suffissi /km o min/km se presenti
  let clean = trimmed.replace(/\s*(?:min\/km|\/km)\s*$/i, '');
  
  // Sostituisce apici singoli/doppi o unicode (’, ”, ', ") con ':'
  clean = clean.replace(/['’](\d{1,2})["”]?/, ':$1');
  
  // Sostituisce punti o virgole usati come separatore minuti/secondi (es. 7.09, 7,09) con ':'
  clean = clean.replace(/^(\d{1,2})[.,](\d{2})$/, '$1:$2');

  // Match formato M:SS o MM:SS
  const match = clean.match(/^(\d{1,2}):(\d{2})$/);
  if (match) {
    const mins = parseInt(match[1], 10);
    const secs = parseInt(match[2], 10);
    if (secs < 60) {
      const formatted = `${mins}:${match[2]}`;
      return withUnit ? `${formatted} min/km` : formatted;
    }
  }

  return trimmed;
}

/**
 * Converte stringa oraria "MM:SS", "M:SS", "HH:MM:SS" (o formati con apici 7'09", punti 7.09) in secondi totali
 * @param {string|number} timeInput - Stringa temporale
 * @returns {number|null} Secondi interi o null se non valida
 */
export function parseTimeToSeconds(timeInput) {
  if (typeof timeInput === 'number' && !isNaN(timeInput)) {
    return Math.round(timeInput);
  }
  if (!timeInput || typeof timeInput !== 'string') return null;

  let trimmed = timeInput.trim();
  if (/^\d+$/.test(trimmed)) {
    return parseInt(trimmed, 10);
  }

  // Rimuove unità tipo min/km o /km
  trimmed = trimmed.replace(/\s*(?:min\/km|\/km)\s*$/i, '');

  // Gestione apici 7'09" o 7’09”
  trimmed = trimmed.replace(/['’](\d{1,2})["”]?/, ':$1');
  // Gestione punti/virgole 7.09 o 7,09
  trimmed = trimmed.replace(/^(\d{1,2})[.,](\d{2})$/, '$1:$2');

  const parts = trimmed.split(':');
  if (parts.length === 2) {
    const mins = parseInt(parts[0], 10);
    const secs = parseInt(parts[1], 10);
    if (isNaN(mins) || isNaN(secs) || secs < 0 || secs >= 60 || mins < 0) return null;
    return mins * 60 + secs;
  }
  if (parts.length === 3) {
    const hrs = parseInt(parts[0], 10);
    const mins = parseInt(parts[1], 10);
    const secs = parseInt(parts[2], 10);
    if (isNaN(hrs) || isNaN(mins) || isNaN(secs) || mins < 0 || mins >= 60 || secs < 0 || secs >= 60 || hrs < 0) return null;
    return hrs * 3600 + mins * 60 + secs;
  }
  return null;
}

// Alias per compatibilità
export const parsePaceToSeconds = parseTimeToSeconds;

/**
 * Estrae e formatta un titolo pulito per una seduta pianificata,
 * rimuovendo eventuali tag ritmo interni tipo [Ritmo: 7:09 min/km] ed evitando
 * che vengano mostrati tag grezzi o stringhe vuote.
 * 
 * @param {object} session - Oggetto seduta pianificata
 * @returns {string} Titolo formattato (es. "Corsa Facile" o "Fondo Lento")
 */
export function formatPlannedSessionTitle(session) {
  if (!session) return '';
  const typeLabels = {
    facile: 'Corsa Facile',
    lungo: 'Lungo Rigenerante',
    medio: 'Corsa Media',
    soglia: 'Corsa a Soglia',
    ripetute: 'Ripetute / Intervalli',
    gara: 'Gara Target',
    riposo: 'Riposo Totale',
    test: 'Test Fisiologico'
  };
  let desc = (session.description || '').replace(/\[Ritmo:\s*[^\]]+\]\s*/i, '').trim();
  const typeName = typeLabels[session.type] || session.type || 'Allenamento';
  return desc || typeName;
}

// Re-export pipe date unificata (DD-MM-YYYY)
export { formatDate, formatDateTime, formatDateItalian } from './dateUtils';
