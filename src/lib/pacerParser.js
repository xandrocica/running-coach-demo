import { z } from 'zod';
import { supabase } from './supabase';
import { getCachedAuthUser } from './authHelper';

/**
 * Modulo di importazione e validazione sedute da Kiprun Pacer / CSV
 * Conforme alle specifiche del Laboratorio Self-Coaching PWA (Sezione 5.2)
 */

export const VALID_PACER_TYPES = [
  'facile',
  'soglia',
  'lungo',
  'riposo',
  'ripetute',
  'tempo',
  'gara',
  'test',
  'altro'
];

/**
 * Mappatura semantica case-insensitive da stringhe comuni a enum validi
 * @param {string} rawType
 * @returns {string}
 */
export function normalizePacerType(rawType) {
  if (!rawType || typeof rawType !== 'string') return '';
  const clean = rawType.trim().toLowerCase();

  if (VALID_PACER_TYPES.includes(clean)) return clean;

  // Lungo / Lunghissimo (da controllare prima di 'lento', es. 'Lungo Lento')
  if (
    clean.includes('lungo') ||
    clean.includes('long run') ||
    clean.includes('lunghissimo')
  ) {
    return 'lungo';
  }

  // Soglia / Medio / Tempo
  if (
    clean.includes('soglia') ||
    clean.includes('threshold') ||
    clean.includes('medio') ||
    clean === 'fm'
  ) {
    return 'soglia';
  }

  // Corsa facile / Fondo lento / Rigenerante / Recovery
  if (
    clean.includes('facile') ||
    clean.includes('lento') ||
    clean.includes('recovery') ||
    clean.includes('rigenerante') ||
    clean.includes('scarico') ||
    clean.includes('easy') ||
    clean === 'fl'
  ) {
    return 'facile';
  }

  // Riposo / Rest
  if (
    clean.includes('riposo') ||
    clean.includes('rest') ||
    clean.includes('recupero') ||
    clean === 'off'
  ) {
    return 'riposo';
  }

  // Ripetute / Intervalli / Fartlek
  if (
    clean.includes('ripetut') ||
    clean.includes('interval') ||
    clean.includes('fartlek') ||
    clean.includes('velocit') ||
    clean === 'it'
  ) {
    return 'ripetute';
  }

  // Tempo / Ritmo gara
  if (
    clean.includes('tempo') ||
    clean.includes('ritmo gara') ||
    clean.includes('pace run')
  ) {
    return 'tempo';
  }

  // Gara / Competizione
  if (
    clean.includes('gara') ||
    clean.includes('race') ||
    clean.includes('competizione')
  ) {
    return 'gara';
  }

  // Test
  if (
    clean.includes('test') ||
    clean.startsWith('t1') ||
    clean.startsWith('t2') ||
    clean.startsWith('t3')
  ) {
    return 'test';
  }

  // Altro / Cross training / Palestra
  if (
    clean.includes('cross') ||
    clean.includes('palestra') ||
    clean.includes('forza') ||
    clean.includes('altro') ||
    clean.includes('other')
  ) {
    return 'altro';
  }

  return clean;
}

/**
 * Normalizza formati comuni di date (YYYY-MM-DD o DD/MM/YYYY o DD-MM-YYYY)
 * @param {string} rawDate
 * @returns {string}
 */
export function normalizeDateStr(rawDate) {
  if (!rawDate || typeof rawDate !== 'string') return '';
  const d = rawDate.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return d;

  const itMatch = d.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (itMatch) {
    const day = itMatch[1].padStart(2, '0');
    const month = itMatch[2].padStart(2, '0');
    const year = itMatch[3];
    return `${year}-${month}-${day}`;
  }
  return d;
}

/**
 * Converte flag testuali o booleani nel booleano corrispondente
 * Riconosce 'true', '1', 'si', 'sì', 'yes', 'y', 's'
 * @param {any} val
 * @returns {boolean}
 */
export function parseBooleanFlag(val) {
  if (typeof val === 'boolean') return val;
  if (val === null || val === undefined || val === '') return false;
  const s = String(val).trim().toLowerCase();
  return ['true', '1', 'si', 'sì', 'yes', 'y', 's'].includes(s);
}

/**
 * Schema Zod per la singola seduta Kiprun Pacer
 */
export const PacerSessionSchema = z.object({
  date: z.preprocess(
    (val) => (typeof val === 'string' ? normalizeDateStr(val) : val),
    z.string({ required_error: 'La data è obbligatoria' })
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato data non valido (atteso YYYY-MM-DD)')
      .refine((val) => {
        const [y, m, d] = val.split('-').map(Number);
        const dt = new Date(Date.UTC(y, m - 1, d));
        return (
          dt.getUTCFullYear() === y &&
          dt.getUTCMonth() === m - 1 &&
          dt.getUTCDate() === d
        );
      }, 'Data di calendario non valida')
  ),
  type: z.preprocess(
    (val) => (typeof val === 'string' ? normalizePacerType(val) : val),
    z.enum(VALID_PACER_TYPES, {
      message: `Tipo sessione non valido. Atteso uno tra: ${VALID_PACER_TYPES.join(', ')}`
    })
  ),
  target_km: z.preprocess((val) => {
    if (val === '' || val === null || val === undefined) return null;
    if (typeof val === 'string') {
      const parsed = Number(val.replace(',', '.').trim());
      return isNaN(parsed) ? val : parsed;
    }
    return val;
  }, z.number({ invalid_type_error: 'target_km deve essere un valore numerico' })
      .min(0, 'target_km deve essere maggiore o uguale a 0')
      .nullable()
      .optional()
  ),
  target_min: z.preprocess((val) => {
    if (val === '' || val === null || val === undefined) return null;
    if (typeof val === 'string') {
      const parsed = Number(val.trim());
      return isNaN(parsed) ? val : parsed;
    }
    return val;
  }, z.number({ invalid_type_error: 'target_min deve essere un numero intero' })
      .int('target_min deve essere un numero intero')
      .min(0, 'target_min deve essere maggiore o uguale a zero')
      .nullable()
      .optional()
  ),
  is_key_session: z.preprocess(
    (val) => parseBooleanFlag(val),
    z.boolean().default(false)
  ),
  expected_rpe: z.preprocess((val) => {
    if (val === '' || val === null || val === undefined) return null;
    if (typeof val === 'string') {
      const parsed = Number(val.trim());
      return isNaN(parsed) ? val : parsed;
    }
    return val;
  }, z.number({ invalid_type_error: 'expected_rpe deve essere un numero intero tra 1 e 10' })
      .int('expected_rpe deve essere un intero')
      .min(1, 'expected_rpe deve essere compreso tra 1 e 10')
      .max(10, 'expected_rpe deve essere compreso tra 1 e 10')
      .nullable()
      .optional()
  ),
  description: z.preprocess((val) => {
    if (val === null || val === undefined) return null;
    if (typeof val === 'string') {
      const trimmed = val.trim();
      return trimmed === '' ? null : trimmed;
    }
    return val;
  }, z.string().nullable().optional())
});

/**
 * Normalizza il nome di un'intestazione CSV verso la chiave di dominio
 * @param {string} header
 * @returns {string|null}
 */
export function normalizeHeaderName(header) {
  if (!header || typeof header !== 'string') return null;
  const h = header.trim().toLowerCase().replace(/[\s_-]+/g, '_');

  if (['data', 'date', 'giorno', 'day'].includes(h)) return 'date';
  if (['tipo', 'type', 'sessione', 'session', 'allenamento', 'workout'].includes(h)) return 'type';
  if (['km', 'target_km', 'distanza', 'distanza_km', 'distance', 'target_distance'].includes(h)) return 'target_km';
  if (['min', 'minuti', 'target_min', 'durata', 'durata_min', 'duration', 'time', 'target_time'].includes(h)) return 'target_min';
  if (['chiave', 'key', 'is_key', 'is_key_session', 'sessione_chiave', 'qualita', 'qualità'].includes(h)) return 'is_key_session';
  if (['rpe', 'expected_rpe', 'rpe_atteso', 'sforzo'].includes(h)) return 'expected_rpe';
  if (['descrizione', 'note', 'description', 'notes', 'dettagli', 'titolo', 'title'].includes(h)) return 'description';

  return null;
}

/**
 * Parser per singola riga CSV conforme alle specifiche RFC 4180
 * @param {string} line
 * @param {string} delimiter
 * @returns {string[]}
 */
export function parseCSVLine(line, delimiter = ',') {
  const result = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());

  return result.map((cell) => {
    const c = cell.trim();
    if (c.startsWith('"') && c.endsWith('"')) {
      return c.slice(1, -1).replace(/""/g, '"').trim();
    }
    return c;
  });
}

/**
 * Funzione pura per il parsing di file CSV Kiprun Pacer
 * @param {string} csvText - Contenuto grezzo del file CSV
 * @returns {{ valid: Array<object>, errors: Array<{ rowNumber: number, rawRow: string, message: string }>, totalCount: number, validCount: number }}
 */
export function parsePacerCSV(csvText) {
  if (!csvText || typeof csvText !== 'string' || !csvText.trim()) {
    return { valid: [], errors: [], totalCount: 0, validCount: 0 };
  }

  const rawLines = csvText.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  if (rawLines.length === 0) {
    return { valid: [], errors: [], totalCount: 0, validCount: 0 };
  }

  // Rilevamento automatico del delimitatore (; o , o \t)
  const headerLine = rawLines[0];
  const semicolonCount = (headerLine.match(/;/g) || []).length;
  const commaCount = (headerLine.match(/,/g) || []).length;
  const tabCount = (headerLine.match(/\t/g) || []).length;

  let delimiter = ',';
  if (semicolonCount > commaCount && semicolonCount > tabCount) {
    delimiter = ';';
  } else if (tabCount > commaCount && tabCount > semicolonCount) {
    delimiter = '\t';
  }

  const headerCells = parseCSVLine(headerLine, delimiter);
  const headerMap = {};
  headerCells.forEach((h, index) => {
    const mapped = normalizeHeaderName(h);
    if (mapped) {
      headerMap[mapped] = index;
    }
  });

  const valid = [];
  const errors = [];
  const dataLines = rawLines.slice(1);

  if (headerMap.date === undefined && headerMap.type === undefined) {
    return {
      valid: [],
      errors: [
        {
          rowNumber: 1,
          rawRow: headerLine,
          message: 'Intestazioni CSV non riconosciute. Richieste almeno le colonne per data e tipo.'
        }
      ],
      totalCount: dataLines.length,
      validCount: 0
    };
  }

  dataLines.forEach((line, index) => {
    const rowNumber = index + 2; // Riga 1 è l'intestazione
    const cells = parseCSVLine(line, delimiter);

    // Se la riga è completamente vuota
    if (cells.every((c) => c === '')) {
      return;
    }

    const rawObj = {
      date: headerMap.date !== undefined ? cells[headerMap.date] : undefined,
      type: headerMap.type !== undefined ? cells[headerMap.type] : undefined,
      target_km: headerMap.target_km !== undefined ? cells[headerMap.target_km] : undefined,
      target_min: headerMap.target_min !== undefined ? cells[headerMap.target_min] : undefined,
      is_key_session: headerMap.is_key_session !== undefined ? cells[headerMap.is_key_session] : undefined,
      expected_rpe: headerMap.expected_rpe !== undefined ? cells[headerMap.expected_rpe] : undefined,
      description: headerMap.description !== undefined ? cells[headerMap.description] : undefined
    };

    const parsed = PacerSessionSchema.safeParse(rawObj);
    if (parsed.success) {
      valid.push(parsed.data);
    } else {
      const message = parsed.error.issues
        .map((issue) => `${issue.path.join('.') || 'campo'}: ${issue.message}`)
        .join('; ');
      errors.push({
        rowNumber,
        rawRow: line,
        message
      });
    }
  });

  return {
    valid,
    errors,
    totalCount: dataLines.length,
    validCount: valid.length,
    // Alias per convenzione
    validRows: valid,
    invalidRows: errors,
    totalRows: dataLines.length
  };
}

/**
 * Template CSV di esempio da scaricare o copiare
 */
export const CSV_TEMPLATE_EXAMPLE = `data,tipo,km,min,chiave,rpe_atteso,descrizione
2026-10-12,facile,8,45,no,4,Fondo lento rigenerante
2026-10-14,soglia,10,50,si,8,Riscaldamento + 3x2000m a ritmo soglia
2026-10-16,riposo,0,0,no,,Riposo o mobilità
2026-10-18,lungo,16,90,si,6,Lungo domenicale`;

/**
 * Inserisce le sedute pianificate validate nel database Supabase (tabella planned_sessions)
 * @param {Array<object>} sessions - Sedute validate
 * @param {string} [userId] - ID opzionale dell'utente (recuperato da sessione se omesso)
 * @returns {Promise<Array<object>>}
 */
export async function importPacerSessions(sessions, userId) {
  if (!sessions || sessions.length === 0) {
    return [];
  }

  let uid = userId;
  if (!uid) {
    const user = await getCachedAuthUser();
    if (!user) {
      throw new Error('Utente non autenticato per importare le sedute');
    }
    uid = user.id;
  }

  const rowsToInsert = sessions.map((s) => ({
    user_id: uid,
    date: s.date,
    type: s.type,
    description: s.description || null,
    target_min: s.target_min != null ? Math.round(Number(s.target_min)) : null,
    target_km: s.target_km != null ? Number(s.target_km) : null,
    is_key_session: Boolean(s.is_key_session),
    expected_rpe: s.expected_rpe != null ? Number(s.expected_rpe) : null,
    source: 'pacer'
  }));

  const { data, error } = await supabase
    .from('planned_sessions')
    .insert(rowsToInsert)
    .select();

  if (error) {
    console.error('Errore durante inserimento planned_sessions:', error);
    throw error;
  }

  return data;
}

/**
 * Recupera l'elenco delle sedute pianificate per l'utente autenticato ordinate per data
 * @param {string} [startDate] - YYYY-MM-DD
 * @param {string} [endDate] - YYYY-MM-DD
 * @returns {Promise<Array<object>>}
 */
export async function getPlannedSessionsList(startDate, endDate) {
  const user = await getCachedAuthUser();
  if (!user) return [];

  let query = supabase
    .from('planned_sessions')
    .select('*')
    .eq('user_id', user.id)
    .order('date', { ascending: true });

  if (startDate) {
    query = query.gte('date', startDate);
  }
  if (endDate) {
    query = query.lte('date', endDate);
  }

  const { data, error } = await query;
  if (error) {
    console.error('Errore nel recupero delle sedute pianificate:', error);
    throw error;
  }

  return data || [];
}

/**
 * Inserisce o aggiorna una singola seduta pianificata
 */
export async function saveSinglePlannedSession(sessionData) {
  const user = await getCachedAuthUser();
  if (!user) throw new Error('Utente non autenticato');

  // Validazione Zod preventiva
  const validated = PacerSessionSchema.parse({
    date: sessionData.date,
    type: sessionData.type,
    target_km: sessionData.target_km ? Number(sessionData.target_km) : null,
    target_min: sessionData.target_min ? Number(sessionData.target_min) : null,
    is_key_session: Boolean(sessionData.is_key_session),
    expected_rpe: sessionData.expected_rpe ? Number(sessionData.expected_rpe) : null,
    description: sessionData.description || null
  });

  const payload = {
    user_id: user.id,
    date: validated.date,
    type: validated.type,
    description: validated.description || null,
    target_min: validated.target_min,
    target_km: validated.target_km,
    is_key_session: validated.is_key_session,
    expected_rpe: validated.expected_rpe,
    source: sessionData.source || 'pacer'
  };

  if (sessionData.id) {
    const { data, error } = await supabase
      .from('planned_sessions')
      .update(payload)
      .eq('id', sessionData.id)
      .eq('user_id', user.id)
      .select()
      .single();

    if (error) throw error;
    return data;
  } else {
    const { data, error } = await supabase
      .from('planned_sessions')
      .insert(payload)
      .select()
      .single();

    if (error) throw error;
    return data;
  }
}

/**
 * Elimina una seduta pianificata per id
 */
export async function deletePlannedSession(id) {
  const user = await getCachedAuthUser();
  if (!user) throw new Error('Utente non autenticato');

  const { error } = await supabase
    .from('planned_sessions')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id);

  if (error) throw error;
  return true;
}
