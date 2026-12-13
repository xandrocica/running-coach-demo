import { z } from 'zod';
import { supabase } from './supabase';
import { getCachedAuthUser } from './authHelper';

/**
 * Converte una stringa tempo ("MM:SS" o "HH:MM:SS" o "M:SS") in secondi totali.
 * Ritorna 0 per input non validi, vuoti o nulli.
 * @param {string|number|null} timeStr
 * @returns {number}
 */
export function parseTimeToSeconds(timeStr) {
  if (timeStr === null || timeStr === undefined || timeStr === '') return 0;
  if (typeof timeStr === 'number') {
    return isNaN(timeStr) || timeStr < 0 ? 0 : Math.round(timeStr);
  }

  const s = String(timeStr).trim();
  if (!s) return 0;

  // Se contiene solo cifre
  if (/^\d+$/.test(s)) {
    const num = parseInt(s, 10);
    return num >= 0 ? num : 0;
  }

  const parts = s.split(':').map((p) => p.trim());
  if (parts.some((p) => !/^\d+$/.test(p))) {
    return 0;
  }

  if (parts.length === 2) {
    // MM:SS
    const minutes = parseInt(parts[0], 10);
    const seconds = parseInt(parts[1], 10);
    if (seconds >= 60) return 0;
    return minutes * 60 + seconds;
  } else if (parts.length === 3) {
    // HH:MM:SS
    const hours = parseInt(parts[0], 10);
    const minutes = parseInt(parts[1], 10);
    const seconds = parseInt(parts[2], 10);
    if (minutes >= 60 || seconds >= 60) return 0;
    return hours * 3600 + minutes * 60 + seconds;
  }

  return 0;
}

/**
 * Formatta un numero di secondi in stringa "MM:SS" o "HH:MM:SS"
 * Se il valore è <= 0 o nullo ritorna "00:00"
 * @param {number|null} totalSeconds
 * @param {boolean} [forceHours=false]
 * @returns {string}
 */
export function formatSecondsToTime(totalSeconds, forceHours = false) {
  if (totalSeconds === null || totalSeconds === undefined || isNaN(totalSeconds) || Number(totalSeconds) <= 0) {
    return '00:00';
  }

  const total = Math.round(Number(totalSeconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;

  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');

  if (hours > 0 || forceHours) {
    const hh = String(hours).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }

  return `${mm}:${ss}`;
}

/**
 * Schema Zod per la validazione delle metriche mensili Runalyze
 */
export const MonthlyRunalyzeSchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Formato mese non valido (atteso YYYY-MM)'),
  effective_vo2max: z.preprocess((val) => {
    if (val === '' || val === null || val === undefined) return null;
    if (typeof val === 'string') {
      const parsed = Number(val.replace(',', '.').trim());
      return isNaN(parsed) ? val : parsed;
    }
    return val;
  }, z.number({ invalid_type_error: 'Effective VO2max deve essere un valore numerico' })
      .positive('effective_vo2max deve essere maggiore di zero')
      .max(90, 'VO2max deve essere <= 90')
      .nullable()
      .optional()
  ),
  pred_10k_s: z.preprocess((val) => {
    if (val === '' || val === null || val === undefined) return null;
    if (typeof val === 'string') {
      const sec = parseTimeToSeconds(val);
      return sec > 0 ? sec : null;
    }
    return val;
  }, z.number({ invalid_type_error: 'Previsione 10k non valida' })
      .int('I secondi devono essere un numero intero')
      .positive('I secondi devono essere maggiori di 0')
      .nullable()
      .optional()
  ),
  pred_half_s: z.preprocess((val) => {
    if (val === '' || val === null || val === undefined) return null;
    if (typeof val === 'string') {
      const sec = parseTimeToSeconds(val);
      return sec > 0 ? sec : null;
    }
    return val;
  }, z.number({ invalid_type_error: 'Previsione mezza maratona non valida' })
      .int('I secondi devono essere un numero intero')
      .positive('I secondi devono essere maggiori di 0')
      .nullable()
      .optional()
  ),
  note: z.preprocess((val) => {
    if (val === null || val === undefined) return null;
    if (typeof val === 'string') {
      const trimmed = val.trim();
      return trimmed === '' ? null : trimmed;
    }
    return val;
  }, z.string().nullable().optional())
});

/**
 * Salva o aggiorna le metriche mensili Runalyze in Supabase
 * Tabella: public.external_monthly (chiave univoca user_id, month, source)
 * @param {object} metricData - { month, effective_vo2max, pred_10k_s, pred_half_s, note }
 * @returns {Promise<object>}
 */
export async function saveMonthlyRunalyze(metricData) {
  const user = await getCachedAuthUser();
  if (!user) throw new Error('Utente non autenticato in Supabase');

  // Validazione Zod
  const validated = MonthlyRunalyzeSchema.parse(metricData);

  const payload = {
    user_id: user.id,
    month: validated.month,
    source: 'runalyze',
    effective_vo2max: validated.effective_vo2max != null ? Number(validated.effective_vo2max) : null,
    pred_10k_s: validated.pred_10k_s != null ? Math.round(Number(validated.pred_10k_s)) : null,
    pred_half_s: validated.pred_half_s != null ? Math.round(Number(validated.pred_half_s)) : null,
    note: validated.note || null
  };

  const { data, error } = await supabase
    .from('external_monthly')
    .upsert(payload, { onConflict: 'user_id,month,source' })
    .select()
    .single();

  if (error) {
    console.error('Errore nel salvataggio metriche mensili Runalyze:', error);
    throw error;
  }

  return data;
}

/**
 * Recupera lo storico delle metriche mensili Runalyze per l'utente autenticato
 * @param {number} [limit=24]
 * @returns {Promise<Array<object>>}
 */
export async function getMonthlyRunalyzeHistory(limit = 24) {
  const user = await getCachedAuthUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from('external_monthly')
    .select('*')
    .eq('user_id', user.id)
    .eq('source', 'runalyze')
    .order('month', { ascending: false })
    .limit(limit);

  if (error) {
    console.error('Errore getMonthlyRunalyzeHistory:', error);
    throw error;
  }

  return data || [];
}

/**
 * Elimina una registrazione mensile per ID
 * @param {string} id
 * @returns {Promise<boolean>}
 */
export async function deleteMonthlyRunalyze(id) {
  const user = await getCachedAuthUser();
  if (!user) throw new Error('Utente non autenticato');

  const { error } = await supabase
    .from('external_monthly')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id);

  if (error) throw error;
  return true;
}

/**
 * Feature flag Runalyze API (da Sezione 5.3 Piano Operativo)
 */
export function isRunalyzeAutoFetchEnabled() {
  return import.meta.env?.VITE_RUNALYZE_AUTO_FETCH === 'true';
}

/**
 * Adapter HTTP per l'API personale Runalyze protetto da feature flag
 * @param {string} [token] - Token API personale di Runalyze
 * @returns {Promise<{ supported: boolean, message: string, data?: object }>}
 */
export async function fetchRunalyzeMetrics(token) {
  if (import.meta.env?.VITE_RUNALYZE_AUTO_FETCH !== 'true') {
    return {
      supported: false,
      message: 'Auto-fetch Runalyze non abilitato. Usare inserimento mensile manuale.'
    };
  }

  if (!token) {
    return {
      supported: false,
      message: 'Token Runalyze non fornito.'
    };
  }

  try {
    const response = await fetch('https://runalyze.com/api/v1/metrics', {
      headers: {
        token: token,
        Accept: 'application/json'
      }
    });

    if (!response.ok) {
      return {
        supported: false,
        message: `Errore chiamata API Runalyze: HTTP ${response.status}`
      };
    }

    const data = await response.json();
    return {
      supported: true,
      data
    };
  } catch (error) {
    return {
      supported: false,
      message: `Errore di connessione a Runalyze: ${error.message}`
    };
  }
}
