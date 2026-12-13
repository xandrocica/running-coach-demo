/**
 * Modulo unificato di gestione temporale e timezone
 * Garantisce l'allineamento con il fuso orario predefinito Europe/Rome.
 */

export const DEFAULT_TIMEZONE = 'Europe/Rome';

/**
 * Restituisce la data locale nel fuso specificato in formato YYYY-MM-DD
 * Risolve il bug di date che cambiano a tarda sera con .toISOString()
 * @param {Date|string|number} [dateInput=new Date()] - Data di riferimento
 * @param {string} [timeZone=DEFAULT_TIMEZONE] - Fuso orario
 * @returns {string} Data formato YYYY-MM-DD
 */
export function getLocalDateStr(dateInput = new Date(), timeZone = DEFAULT_TIMEZONE) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (isNaN(date.getTime())) {
    return new Date().toISOString().split('T')[0];
  }
  // en-CA formatta nativamente come YYYY-MM-DD
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

/**
 * Calcola l'intervallo lunedì - domenica per la settimana contenente la data specificata
 * @param {Date|string} [dateInput] - Data di riferimento
 * @param {string} [timeZone=DEFAULT_TIMEZONE] - Fuso orario
 * @returns {{ week_start: string, week_end: string, week_start_date: Date, week_end_date: Date }}
 */
export function getWeekBounds(dateInput, timeZone = DEFAULT_TIMEZONE) {
  const baseDateStr = dateInput ? getLocalDateStr(dateInput, timeZone) : getLocalDateStr(new Date(), timeZone);
  const [year, month, day] = baseDateStr.split('-').map(Number);
  
  // Crea data a mezzogiorno per evitare anomalie legate all'ora legale (DST)
  const d = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  
  // Giorno della settimana (0 = domenica, 1 = lunedì, ..., 6 = sabato)
  const dayOfWeek = d.getUTCDay();
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  
  const monday = new Date(d);
  monday.setUTCDate(d.getUTCDate() + diffToMonday);
  
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  
  return {
    week_start: monday.toISOString().split('T')[0],
    week_end: sunday.toISOString().split('T')[0],
    week_start_date: monday,
    week_end_date: sunday,
  };
}

/**
 * Aggiunge o sottrae giorni a una data YYYY-MM-DD mantenendo il formato stringa
 * @param {string} dateStr - Data YYYY-MM-DD
 * @param {number} days - Giorni da aggiungere (o sottrarre se negativi)
 * @returns {string} Nuova data YYYY-MM-DD
 */
export function addDays(dateStr, days) {
  const [year, month, day] = dateStr.split('-').map(Number);
  const d = new Date(Date.UTC(year, month - 1, day + days, 12, 0, 0));
  return d.toISOString().split('T')[0];
}

/**
 * Calcola la differenza in giorni di calendario (dateStrB - dateStrA) in modo DST-safe.
 * @param {string} dateStrA - YYYY-MM-DD
 * @param {string} dateStrB - YYYY-MM-DD
 * @returns {number} Numero intero di giorni (positivo se B > A)
 */
export function diffDays(dateStrA, dateStrB) {
  if (!dateStrA || !dateStrB) return 0;
  const [yA, mA, dA] = String(dateStrA).slice(0, 10).split('-').map(Number);
  const [yB, mB, dB] = String(dateStrB).slice(0, 10).split('-').map(Number);
  const tA = Date.UTC(yA, mA - 1, dA, 12, 0, 0);
  const tB = Date.UTC(yB, mB - 1, dB, 12, 0, 0);
  if (isNaN(tA) || isNaN(tB)) return 0;
  return Math.round((tB - tA) / (1000 * 60 * 60 * 24));
}

/**
 * Formatta un'etichetta leggibile per la settimana (es. "2–8 Dic" o "30 Nov – 6 Dic").
 */
export function formatWeekLabel(weekStart, weekEnd) {
  if (!weekStart || !weekEnd) return '';
  const dStart = new Date(`${String(weekStart).slice(0, 10)}T12:00:00Z`);
  const dEnd = new Date(`${String(weekEnd).slice(0, 10)}T12:00:00Z`);
  if (isNaN(dStart.getTime()) || isNaN(dEnd.getTime())) return `${weekStart} - ${weekEnd}`;
  const mStart = dStart.toLocaleDateString('it-IT', { month: 'short', timeZone: 'UTC' });
  const mEnd = dEnd.toLocaleDateString('it-IT', { month: 'short', timeZone: 'UTC' });
  if (mStart === mEnd) {
    return `${dStart.getUTCDate()}–${dEnd.getUTCDate()} ${mStart}`;
  }
  return `${dStart.getUTCDate()} ${mStart} – ${dEnd.getUTCDate()} ${mEnd}`;
}

/**
 * Formatta qualsiasi data (stringa ISO, Date object, timestamp) nel formato standard DD-MM-YYYY.
 * Pipe unificata per tutte le date dell'applicazione.
 * @param {string|Date|number|null|undefined} dateInput - Data da formattare
 * @param {string} [timeZone=DEFAULT_TIMEZONE] - Fuso orario (default: Europe/Rome)
 * @returns {string} Data formattata come DD-MM-YYYY o stringa vuota se non valida
 */
export function formatDate(dateInput, timeZone = DEFAULT_TIMEZONE) {
  if (!dateInput && dateInput !== 0) return '';

  if (typeof dateInput === 'string') {
    const trimmed = dateInput.trim();
    if (!trimmed) return '';

    // Se già formattata DD-MM-YYYY
    if (/^\d{2}-\d{2}-\d{4}$/.test(trimmed)) {
      return trimmed;
    }

    // Se nel formato YYYY-MM-DD (senza orario T o spaziatura oraria)
    const ymdMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (ymdMatch) {
      return `${ymdMatch[3]}-${ymdMatch[2]}-${ymdMatch[1]}`;
    }
  }

  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (isNaN(date.getTime())) return '';

  const formatter = new Intl.DateTimeFormat('it-IT', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  const parts = formatter.formatToParts(date);
  const day = parts.find(p => p.type === 'day')?.value.padStart(2, '0');
  const month = parts.find(p => p.type === 'month')?.value.padStart(2, '0');
  const year = parts.find(p => p.type === 'year')?.value;

  if (day && month && year) {
    return `${day}-${month}-${year}`;
  }

  return formatter.format(date).replace(/\//g, '-');
}

/**
 * Formatta data e orario nel formato DD-MM-YYYY HH:mm
 * @param {string|Date|number|null|undefined} dateInput 
 * @param {string} [timeZone=DEFAULT_TIMEZONE] 
 * @returns {string}
 */
export function formatDateTime(dateInput, timeZone = DEFAULT_TIMEZONE) {
  if (!dateInput && dateInput !== 0) return '';
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (isNaN(date.getTime())) return '';

  const datePart = formatDate(date, timeZone);
  const timeFormatter = new Intl.DateTimeFormat('it-IT', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${datePart} ${timeFormatter.format(date)}`;
}

/**
 * Formatta una data YYYY-MM-DD nel formato DD-MM-YYYY
 * @param {string|Date|number} dateStr - Data
 * @returns {string} Data formattata DD-MM-YYYY
 */
export function formatDateItalian(dateStr) {
  return formatDate(dateStr);
}
