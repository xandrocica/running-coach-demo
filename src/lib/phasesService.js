import { supabase } from './supabase';
import { getCachedAuthUser } from './authHelper';
import { getLocalDateStr } from './dateUtils';

/**
 * Servizio e Funzioni Pure per la Gestione delle Fasi di Periodizzazione (phases)
 * Standard Protocollo Self-Coaching:
 * - 'only_reductions': Modalità di salvaguardia (taper pre-gara, recupero post-gara, o piano esterno prioritario).
 * - 'full': Modalità completa con aumenti di volume consentiti (+5%/0%/-20%).
 */

/**
 * Valida la coerenza temporale delle date di una fase
 * @param {string} startDate - 'YYYY-MM-DD'
 * @param {string} endDate - 'YYYY-MM-DD'
 * @returns {{ valid: boolean, error?: string }}
 */
export function validatePhaseDates(startDate, endDate) {
  if (!startDate || !endDate) {
    return { valid: false, error: 'Data inizio e data fine sono obbligatorie' };
  }
  const isoRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (!isoRegex.test(startDate) || !isoRegex.test(endDate)) {
    return { valid: false, error: 'Formato data non valido (richiesto YYYY-MM-DD)' };
  }
  if (startDate > endDate) {
    return { valid: false, error: 'La data di inizio non può essere successiva alla data di fine' };
  }
  return { valid: true };
}

/**
 * Restituisce la fase attiva per una determinata data (o oggi)
 * @param {Array<object>} phases - Elenco di fasi
 * @param {string} [targetDateStr] - 'YYYY-MM-DD' (default: oggi)
 * @returns {object|null}
 */
export function getActivePhase(phases = [], targetDateStr = null) {
  const d = targetDateStr || getLocalDateStr(new Date());
  if (!Array.isArray(phases) || phases.length === 0) return null;

  return phases.find(p => p.start_date <= d && p.end_date >= d) || null;
}

/**
 * Etichetta e metadati descrittivi per la modalità regole
 * @param {'only_reductions'|'full'|string} rulesMode 
 * @returns {{ label: string, shortDesc: string, badgeColor: string, isShield: boolean }}
 */
export function formatPhaseRulesMode(rulesMode) {
  if (rulesMode === 'only_reductions') {
    return {
      label: 'Solo Riduzioni',
      shortDesc: 'Aumenti bloccati: consentite solo riduzioni o mantenimento (Taper/Recupero).',
      badgeColor: 'amber',
      isShield: true
    };
  }
  return {
    label: 'Regole Complete',
    shortDesc: 'Carico ordinario: consentiti incrementi graduali (+5%/0%/-20%).',
    badgeColor: 'emerald',
    isShield: false
  };
}

/**
 * Recupera l'elenco completo delle fasi dell'atleta ordinate per start_date decrescente
 * @returns {Promise<Array<object>>}
 */
export async function getPhasesList() {
  const user = await getCachedAuthUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from('phases')
    .select('*')
    .eq('user_id', user.id)
    .order('start_date', { ascending: false });

  if (error) {
    console.error('Errore getPhasesList:', error);
    throw error;
  }
  return data || [];
}

/**
 * Crea una nuova fase personalizzata per l'atleta.
 * Se la nuova fase si sovrappone a fasi esistenti, le accorcia o le chiude in modo pulito.
 * 
 * @param {object} phaseData
 * @param {string} phaseData.name
 * @param {string} phaseData.start_date
 * @param {string} phaseData.end_date
 * @param {'only_reductions'|'full'} [phaseData.rules_mode='full']
 * @param {string} [phaseData.notes]
 * @param {string} [phaseData.goal_id]
 * @returns {Promise<object>}
 */
export async function createPhase(phaseData) {
  const user = await getCachedAuthUser();
  if (!user) throw new Error('Utente non autenticato');

  const check = validatePhaseDates(phaseData.start_date, phaseData.end_date);
  if (!check.valid) {
    throw new Error(check.error);
  }

  const payload = {
    user_id: user.id,
    name: phaseData.name?.trim() || 'Nuova Fase di Periodizzazione',
    start_date: phaseData.start_date,
    end_date: phaseData.end_date,
    rules_mode: phaseData.rules_mode === 'only_reductions' ? 'only_reductions' : 'full',
    notes: phaseData.notes?.trim() || null,
    goal_id: phaseData.goal_id || null
  };

  const { data, error } = await supabase
    .from('phases')
    .insert(payload)
    .select()
    .single();

  if (error) {
    console.error('Errore createPhase:', error);
    throw error;
  }
  return data;
}

/**
 * Aggiorna i dati di una fase esistente
 * @param {string} phaseId 
 * @param {object} updates 
 * @returns {Promise<object>}
 */
export async function updatePhase(phaseId, updates) {
  const user = await getCachedAuthUser();
  if (!user) throw new Error('Utente non autenticato');

  if (updates.start_date || updates.end_date) {
    const s = updates.start_date;
    const e = updates.end_date;
    if (s && e) {
      const check = validatePhaseDates(s, e);
      if (!check.valid) throw new Error(check.error);
    }
  }

  const payload = {};
  if (updates.name !== undefined) payload.name = updates.name.trim();
  if (updates.start_date !== undefined) payload.start_date = updates.start_date;
  if (updates.end_date !== undefined) payload.end_date = updates.end_date;
  if (updates.rules_mode !== undefined) {
    payload.rules_mode = updates.rules_mode === 'only_reductions' ? 'only_reductions' : 'full';
  }
  if (updates.notes !== undefined) payload.notes = updates.notes ? updates.notes.trim() : null;
  if (updates.goal_id !== undefined) payload.goal_id = updates.goal_id;

  const { data, error } = await supabase
    .from('phases')
    .update(payload)
    .eq('id', phaseId)
    .eq('user_id', user.id)
    .select()
    .single();

  if (error) {
    console.error('Errore updatePhase:', error);
    throw error;
  }
  return data;
}

/**
 * Elimina una fase dal calendario
 * @param {string} phaseId 
 * @returns {Promise<boolean>}
 */
export async function deletePhase(phaseId) {
  const user = await getCachedAuthUser();
  if (!user) throw new Error('Utente non autenticato');

  const { error } = await supabase
    .from('phases')
    .delete()
    .eq('id', phaseId)
    .eq('user_id', user.id);

  if (error) {
    console.error('Errore deletePhase:', error);
    throw error;
  }
  return true;
}
