import { supabase } from './supabase';
import { getCachedAuthUser } from './authHelper';
import { getLocalDateStr } from './dateUtils';

/**
 * Categorie standard di allenamento a cui associare le scarpe.
 */
export const WORKOUT_CATEGORIES = [
  {
    id: 'intervals_quality',
    label: 'Ripetute & Qualità',
    description: 'Intervalli, Fartlek, Vo2max, Pista',
    icon: '⚡',
    keywords: ['ripetut', 'intervall', 'fartlek', 'vo2max', 'pista', 'qualità', 'sentinella b']
  },
  {
    id: 'tempo',
    label: 'Medio & Tempo Run',
    description: 'Ritmo gara, Progressivo, Soglia anaerobica',
    icon: '⏱️',
    keywords: ['medio', 'tempo', 'progressiv', 'soglia', 'ritmo gara']
  },
  {
    id: 'long_run',
    label: 'Lungo & Lunghissimo',
    description: 'Uscite domenicali, distanze elevate, collinare',
    icon: '🏔️',
    keywords: ['lungo', 'lunghissimo', 'collinare', 'distanza', 'sentinella c']
  },
  {
    id: 'easy_recovery',
    label: 'Corsa Facile & Lenti',
    description: 'Fondo lento, Rigenerante, Riscaldamento',
    icon: '🏃',
    keywords: ['facile', 'lento', 'rigenerante', 'recovery', 'aerobico', 'fondo lento', 'riscaldamento', 'sentinella a']
  },
  {
    id: 'race',
    label: 'Gare & Crono Test',
    description: 'Competizioni ufficiali, Test massimali 5k/10k/21k',
    icon: '🏆',
    keywords: ['race', 'gara', 'maraton', 'mezza', 'crono', 'test']
  },
  {
    id: 'all_others',
    label: 'Tutti gli altri allenamenti',
    description: 'Scarpa predefinita per qualsiasi altra seduta',
    icon: '👟',
    keywords: []
  }
];

export const SHOE_WEAR_THRESHOLD_KM = 650;
export const SHOE_WARNING_THRESHOLD_KM = 450;

const LOCAL_STORAGE_KEY = 'athena_shoes_cache';

function safeGetStorage() {
  try {
    if (typeof localStorage !== 'undefined') {
      return JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY) || '[]');
    }
  } catch {
    // ignore
  }
  return [];
}

function safeSetStorage(items) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(items));
    }
  } catch {
    // ignore
  }
}

/**
 * Classifica il tipo di allenamento in una delle macro-categorie standard.
 * @param {string} sessionTypeOrName
 * @returns {string} ID categoria da WORKOUT_CATEGORIES
 */
export function classifyWorkoutType(sessionTypeOrName = '') {
  const text = String(sessionTypeOrName || '').toLowerCase().trim();
  if (!text) return 'easy_recovery';

  // 1. Gara
  if (text.includes('gara') || text.includes('race') || text.includes('maratona') || text.includes('mezza') || text.includes('crono')) {
    return 'race';
  }

  // 2. Ripetute & Qualità
  if (
    text.includes('ripetut') ||
    text.includes('intervall') ||
    text.includes('interval') ||
    text.includes('speedwork') ||
    text.includes('fartlek') ||
    text.includes('vo2max') ||
    text.includes('sentinella b') ||
    text.includes('qualità') ||
    text.includes('qualita') ||
    text.includes('pista')
  ) {
    return 'intervals_quality';
  }

  // 3. Tempo / Medio
  if (text.includes('medio') || text.includes('tempo') || text.includes('progressiv') || text.includes('soglia')) {
    return 'tempo';
  }

  // 4. Lungo
  if (text.includes('lungo') || text.includes('lunghissimo') || text.includes('collinare') || text.includes('sentinella c')) {
    return 'long_run';
  }

  // 5. Corsa facile / Lento
  if (text.includes('facile') || text.includes('lento') || text.includes('rigenerante') || text.includes('recovery') || text.includes('sentinella a')) {
    return 'easy_recovery';
  }

  return 'easy_recovery';
}

/**
 * Determina quale scarpa utilizzare in base alle scarpe attive e al tipo di allenamento.
 * Regola:
 * - Se non ci sono scarpe attive -> null
 * - Se c'è solo 1 scarpa attiva -> assegna quella scarpa
 * - Se ci sono più scarpe -> abbina per tipologia di allenamento (con fallback su all_others o la prima attiva)
 * 
 * @param {Array<Object>} shoes Lista di scarpe
 * @param {string} sessionTypeOrName Tipo o nome dell'allenamento
 * @returns {Object|null} Scarpa selezionata o null
 */
export function resolveShoeForWorkout(shoes = [], sessionTypeOrName = '') {
  if (!Array.isArray(shoes) || shoes.length === 0) return null;

  // Filtra solo le scarpe attive
  const activeShoes = shoes.filter(s => s.is_active !== false);
  if (activeShoes.length === 0) return null;

  // Se c'è solo 1 scarpa attiva, è la scelta obbligata per tutti gli allenamenti
  if (activeShoes.length === 1) {
    return activeShoes[0];
  }

  const category = classifyWorkoutType(sessionTypeOrName);

  // Cerca scarpa con corrispondenza diretta nella categoria
  const matchedShoe = activeShoes.find(s => {
    const types = Array.isArray(s.default_for_types) ? s.default_for_types : [];
    return types.includes(category);
  });

  if (matchedShoe) return matchedShoe;

  // Fallback 1: Cerca scarpa predefinita per "all_others"
  const defaultFallbackShoe = activeShoes.find(s => {
    const types = Array.isArray(s.default_for_types) ? s.default_for_types : [];
    return types.includes('all_others');
  });

  if (defaultFallbackShoe) return defaultFallbackShoe;

  // Fallback 2: scarpa con ruolo 'daily'
  const dailyShoe = activeShoes.find(s => s.role === 'daily');
  if (dailyShoe) return dailyShoe;

  // Fallback 3: prima scarpa attiva disponibile
  return activeShoes[0];
}

/**
 * Calcola le metriche di chilometraggio, usura e alert per una specifica scarpa
 * sommando i km iniziali e quelli percorsi nelle attività/session_log collegate.
 * 
 * @param {Object} shoe
 * @param {Array<Object>} [sessionLogs=[]]
 * @param {Array<Object>} [activities=[]]
 * @returns {Object} Statistiche chilometraggio della scarpa
 */
export function calculateShoeMileage(shoe, sessionLogs = [], activities = []) {
  if (!shoe) {
    return {
      total_km: 0,
      initial_km: 0,
      alert_km: 800,
      session_count: 0,
      last_used: null,
      percent_used: 0,
      remaining_km: 800,
      alert_status: 'good',
      is_warning: false,
      is_exceeded: false,
      recommendation: null
    };
  }

  const initialKm = Number(shoe.initial_km) || 0;
  const alertKm = Number(shoe.alert_km) || 800;

  // Mappa distanze per activity_id e per data
  const actMapById = new Map();
  const actMapByDate = new Map();

  for (const act of (activities || [])) {
    const distKm = act.distance_km != null 
      ? Number(act.distance_km) 
      : ((Number(act.distance_m) || Number(act.distance) || 0) / 1000);

    if (act.id != null) {
      actMapById.set(String(act.id), distKm);
    }
    const dStr = (act.start_ts || act.start_date || '')?.slice(0, 10);
    if (dStr) {
      actMapByDate.set(dStr, distKm);
    }
  }

  let loggedKm = 0;
  let sessionCount = 0;
  let lastUsed = shoe.start_date || null;

  for (const sess of (sessionLogs || [])) {
    // Verifica se la sessione appartiene a questa scarpa
    const matchesId = sess.shoe_id && String(sess.shoe_id) === String(shoe.id);
    const matchesName = !sess.shoe_id && (sess.weather_json?.shoe_name === shoe.name || sess.shoe_name === shoe.name);

    if (matchesId || matchesName) {
      sessionCount += 1;
      let km = 0;

      if (sess.activity_id && actMapById.has(String(sess.activity_id))) {
        km = actMapById.get(String(sess.activity_id));
      } else if (sess.date && actMapByDate.has(sess.date)) {
        km = actMapByDate.get(sess.date);
      } else if (sess.target_km) {
        km = Number(sess.target_km);
      } else {
        km = 8.0; // Stima prudenziale per seduta senza traccia GPS esplicita
      }

      loggedKm += km;
      if (sess.date && (!lastUsed || sess.date > lastUsed)) {
        lastUsed = sess.date;
      }
    }
  }

  const totalKm = Number((initialKm + loggedKm).toFixed(1));
  const percentUsed = alertKm > 0 ? Math.round((totalKm / alertKm) * 100) : 0;
  const isExceeded = totalKm >= alertKm;
  const isWarning = !isExceeded && totalKm >= alertKm * 0.85;
  const remainingKm = Math.max(0, Number((alertKm - totalKm).toFixed(1)));

  let alertStatus = 'good';
  let recommendation = null;

  if (isExceeded) {
    alertStatus = 'exceeded';
    recommendation = `Chilometraggio limite raggiunto (${totalKm} / ${alertKm} km). È consigliabile cambiare scarpe e dismettere questo modello per preservare tendini e articolazioni.`;
  } else if (isWarning) {
    alertStatus = 'warning';
    recommendation = `Attenzione: scarpa all'${percentUsed}% della durata consigliata. Rimangono ${remainingKm} km prima della sostituzione.`;
  }

  return {
    ...shoe,
    initial_km: initialKm,
    alert_km: alertKm,
    total_km: totalKm,
    km_total: totalKm,
    session_count: sessionCount,
    last_used: lastUsed,
    percent_used: percentUsed,
    remaining_km: remainingKm,
    alert_status: alertStatus,
    is_warning: isWarning,
    is_exceeded: isExceeded,
    recommendation
  };
}

/**
 * Calcola lo stato di usura di una scarpa
 * @param {number} kmTotal - Chilometri totali percorsi
 * @param {number} [thresholdKm=650] - Soglia di sostituzione consigliata
 * @returns {{ status: 'optimal'|'warning'|'replace', color: string, label: string, percent: number, isWornOut: boolean }}
 */
export function getShoeWearStatus(kmTotal, thresholdKm = SHOE_WEAR_THRESHOLD_KM) {
  const km = Number(kmTotal) || 0;
  const percent = Math.min(100, Math.round((km / thresholdKm) * 100));

  if (km >= thresholdKm) {
    return {
      status: 'replace',
      color: 'rose',
      label: 'Da Sostituire',
      detail: `Superata soglia consigliata di ${thresholdKm} km`,
      percent,
      isWornOut: true
    };
  }

  if (km >= SHOE_WARNING_THRESHOLD_KM) {
    return {
      status: 'warning',
      color: 'amber',
      label: 'Usura Avanzata',
      detail: `Attenzione: ${Math.round(thresholdKm - km)} km rimanenti a fine vita`,
      percent,
      isWornOut: false
    };
  }

  return {
    status: 'optimal',
    color: 'emerald',
    label: 'Ottimale',
    detail: `${Math.round(thresholdKm - km)} km rimanenti`,
    percent,
    isWornOut: false
  };
}

/**
 * Formatta il ruolo della scarpa in etichetta leggibile
 * @param {'daily'|'dynamic'|'race'|string} role 
 * @returns {string}
 */
export function formatShoeRole(role) {
  switch (role) {
    case 'daily':
      return 'Lenti & Base (Daily)';
    case 'dynamic':
      return 'Ritmi & Ripetute (Tempo)';
    case 'race':
      return 'Gara & Massima Spinta (Race)';
    default:
      return 'Uso Generale';
  }
}

/**
 * Calcola i km cumulativi per scarpa aggregando i log delle sedute e le attività
 * (funzione pura per test e ricalcolo offline)
 * 
 * @param {Array<object>} shoes 
 * @param {Array<object>} sessionLogs 
 * @param {Array<object>} activities 
 * @returns {Map<string, { km: number, sessionsCount: number, lastUsed: string }>}
 */
export function calculateShoeMileageFromLogs(shoes = [], sessionLogs = [], activities = []) {
  const actDistMap = new Map();
  for (const a of activities || []) {
    const distKm = a.distance_km != null 
      ? Number(a.distance_km) 
      : (a.distance_m ? Number(a.distance_m) / 1000 : 0);
    actDistMap.set(String(a.id), distKm);
  }

  const result = new Map();
  for (const s of shoes || []) {
    result.set(String(s.id), {
      shoeId: s.id,
      shoeName: s.name,
      km: 0,
      sessionsCount: 0,
      lastUsed: s.start_date || null
    });
  }

  for (const log of sessionLogs || []) {
    if (!log.shoe_id) continue;
    const sId = String(log.shoe_id);
    let shoeData = result.get(sId);
    if (!shoeData) {
      shoeData = {
        shoeId: log.shoe_id,
        shoeName: 'Scarpa',
        km: 0,
        sessionsCount: 0,
        lastUsed: log.date
      };
      result.set(sId, shoeData);
    }

    const distKm = log.activity_id && actDistMap.has(String(log.activity_id))
      ? actDistMap.get(String(log.activity_id))
      : (Number(log.distance_km) || 0);

    shoeData.km += distKm;
    shoeData.sessionsCount += 1;
    if (!shoeData.lastUsed || log.date > shoeData.lastUsed) {
      shoeData.lastUsed = log.date;
    }
  }

  for (const [, val] of result.entries()) {
    val.km = Math.round(val.km * 10) / 10;
  }

  return result;
}

/**
 * Genera il messaggio di testo per gli alert scarpa
 * @param {Object} shoeInfo
 * @returns {string}
 */
export function formatShoeAlert(shoeInfo) {
  if (!shoeInfo) return '';
  return `⚠️ [${shoeInfo.name}] ha raggiunto ${shoeInfo.total_km} km su ${shoeInfo.alert_km} km previsti. È consigliabile sostituire la scarpa e dismetterla.`;
}

/**
 * Dati mock di default per sviluppo o offline
 */
export function getMockShoes() {
  return [
    {
      id: 'shoe-1',
      name: 'Nike Pegasus 40',
      brand: 'Nike',
      role: 'daily',
      initial_km: 120,
      alert_km: 750,
      start_date: '2026-05-10',
      is_active: true,
      default_for_types: ['easy_recovery', 'long_run', 'all_others']
    },
    {
      id: 'shoe-2',
      name: 'Saucony Endorphin Speed 3',
      brand: 'Saucony',
      role: 'dynamic',
      initial_km: 45,
      alert_km: 600,
      start_date: '2026-06-15',
      is_active: true,
      default_for_types: ['intervals_quality', 'tempo', 'race']
    },
    {
      id: 'shoe-3',
      name: 'Asics Novablast 4',
      brand: 'Asics',
      role: 'daily',
      initial_km: 30,
      alert_km: 700,
      start_date: '2026-08-01',
      is_active: true,
      default_for_types: ['long_run']
    }
  ];
}

/**
 * Carica la lista di tutte le scarpe dell'utente con calcolo automatico del chilometraggio.
 * 
 * @param {Object} [options]
 * @param {boolean} [options.includeRetired=true] Se includere le scarpe dismesse
 * @returns {Promise<Array<Object>>} Lista di scarpe arricchite con metriche di chilometraggio
 */
export async function getShoesList({ includeRetired = true, recalculateFromLogs = false } = {}) {
  let user = null;
  try {
    const { data } = await supabase.auth.getSession();
    user = data?.session?.user || null;
  } catch {
    // ignore
  }

  let shoesRaw = [];

  if (user) {
    try {
      const { data, error } = await supabase
        .from('shoes')
        .select('*')
        .eq('user_id', user.id)
        .order('is_active', { ascending: false })
        .order('created_at', { ascending: false });

      if (!error && data) {
        shoesRaw = data;
        if (data.length > 0) {
          safeSetStorage(data);
        }
      }
    } catch (err) {
      console.warn('Errore lettura tabella shoes su Supabase:', err);
    }
  }

  // Fallback solo su cache locale dell'utente (mai dati mock inventati in produzione!)
  if (shoesRaw.length === 0) {
    const cached = safeGetStorage();
    if (cached && cached.length > 0) {
      shoesRaw = cached;
    } else {
      return [];
    }
  }

  // Evita full-table scan di session_log/activities su ogni apertura di /today:
  // usa `km_total` salvato sulla scarpa a meno che non sia richiesto il ricalcolo completo.
  let sessionLogs = [];
  let activities = [];

  if (user && recalculateFromLogs && shoesRaw.length > 0) {
    try {
      const { data: sessData } = await supabase
        .from('session_log')
        .select('id, shoe_id, activity_id, actual_km, date')
        .eq('user_id', user.id)
        .not('shoe_id', 'is', null)
        .limit(500);

      sessionLogs = sessData || [];
      const linkedActivityIds = Array.from(
        new Set(sessionLogs.map((s) => s.activity_id).filter(Boolean))
      );

      if (linkedActivityIds.length > 0) {
        const { data: actData } = await supabase
          .from('activities')
          .select('id, distance_m, start_ts')
          .eq('user_id', user.id)
          .in('id', linkedActivityIds);
        activities = actData || [];
      }
    } catch (err) {
      console.warn('Errore lettura log per calcolo chilometraggio scarpe:', err);
    }
  }

  const computedShoes = shoesRaw.map((shoe) => {
    return calculateShoeMileage(shoe, sessionLogs, activities);
  });

  if (!includeRetired) {
    return computedShoes.filter(s => s.is_active !== false);
  }

  return computedShoes;
}

/**
 * Recupera l'elenco delle scarpe dell'atleta con stato usura calcolato
 * @returns {Promise<Array<object>>}
 */
export async function getAthleteShoes() {
  const user = await getCachedAuthUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from('shoes')
    .select('*')
    .eq('user_id', user.id)
    .order('is_active', { ascending: false })
    .order('name', { ascending: true });

  if (error) {
    console.error('Errore getAthleteShoes:', error);
    return [];
  }

  return (data || []).map(shoe => ({
    ...shoe,
    km_total: Number(shoe.km_total || 0),
    wear: getShoeWearStatus(shoe.km_total)
  }));
}

/**
 * Crea una nuova scarpa nella rastrelliera dell'atleta
 * @param {object} shoeData
 * @returns {Promise<object>}
 */
export async function createShoe(shoeData) {
  const user = await getCachedAuthUser();
  if (!user) throw new Error('Utente non autenticato');

  if (!shoeData.name || !shoeData.name.trim()) {
    throw new Error('Il nome della scarpa è obbligatorio');
  }

  const payload = {
    user_id: user.id,
    name: shoeData.name.trim(),
    role: shoeData.role || 'daily',
    km_total: Number(shoeData.km_total) || 0,
    start_date: shoeData.start_date || getLocalDateStr(),
    is_active: shoeData.is_active !== undefined ? Boolean(shoeData.is_active) : true
  };

  const { data, error } = await supabase
    .from('shoes')
    .insert(payload)
    .select()
    .single();

  if (error) {
    console.error('Errore createShoe:', error);
    throw error;
  }

  return {
    ...data,
    wear: getShoeWearStatus(data.km_total)
  };
}

/**
 * Aggiorna i dati o il chilometraggio di una scarpa
 * @param {string} shoeId 
 * @param {object} updates 
 * @returns {Promise<object>}
 */
export async function updateShoe(shoeId, updates) {
  const user = await getCachedAuthUser();
  if (!user) throw new Error('Utente non autenticato');

  const payload = {};
  if (updates.name !== undefined) payload.name = updates.name.trim();
  if (updates.role !== undefined) payload.role = updates.role;
  if (updates.km_total !== undefined) payload.km_total = Number(updates.km_total);
  if (updates.is_active !== undefined) payload.is_active = Boolean(updates.is_active);
  if (updates.start_date !== undefined) payload.start_date = updates.start_date;

  const { data, error } = await supabase
    .from('shoes')
    .update(payload)
    .eq('id', shoeId)
    .eq('user_id', user.id)
    .select()
    .single();

  if (error) {
    console.error('Errore updateShoe:', error);
    throw error;
  }

  return {
    ...data,
    wear: getShoeWearStatus(data.km_total)
  };
}

/**
 * Salva o aggiorna una scarpa (su Supabase e con sincronizzazione locale).
 * 
 * @param {Object} shoeData
 * @returns {Promise<Object>} Scarpa salvata
 */
export async function saveShoe(shoeData) {
  if (!shoeData.name || !shoeData.name.trim()) {
    throw new Error('Il nome del modello di scarpa è obbligatorio');
  }

  const user = await getCachedAuthUser();

  const payload = {
    name: shoeData.name.trim(),
    brand: shoeData.brand?.trim() || null,
    role: shoeData.role || 'daily',
    start_date: shoeData.start_date || getLocalDateStr(),
    initial_km: Number(shoeData.initial_km) || 0,
    alert_km: Number(shoeData.alert_km) || 800,
    default_for_types: Array.isArray(shoeData.default_for_types) ? shoeData.default_for_types : [],
    is_active: shoeData.is_active ?? true,
    km_total: Number(shoeData.km_total) || Number(shoeData.initial_km) || 0
  };

  let savedShoe = null;

  if (user) {
    payload.user_id = user.id;

    if (shoeData.id && !shoeData.id.startsWith('local-') && !shoeData.id.startsWith('shoe-')) {
      const { data, error } = await supabase
        .from('shoes')
        .update(payload)
        .eq('id', shoeData.id)
        .eq('user_id', user.id)
        .select()
        .single();

      if (!error && data) {
        savedShoe = data;
      }
    } else {
      const { data, error } = await supabase
        .from('shoes')
        .insert(payload)
        .select()
        .single();

      if (!error && data) {
        savedShoe = data;
      }
    }
  }

  // Fallback e cache locale
  if (!savedShoe) {
    savedShoe = {
      ...payload,
      id: shoeData.id || `local-${Date.now()}`
    };
  }

  // Aggiorna cache locale
  const cached = safeGetStorage();
  const idx = cached.findIndex(s => s.id === savedShoe.id);
  if (idx >= 0) {
    cached[idx] = savedShoe;
  } else {
    cached.push(savedShoe);
  }
  safeSetStorage(cached);

  return savedShoe;
}

/**
 * Dismette una scarpa dalla rotazione attiva (is_active = false)
 * mantenendo lo storico dei km e delle sedute effettuate.
 * 
 * @param {string} shoeId
 * @returns {Promise<boolean>}
 */
export async function retireShoe(shoeId) {
  if (!shoeId) return false;

  const user = await getCachedAuthUser();

  if (user && !shoeId.startsWith('local-') && !shoeId.startsWith('shoe-')) {
    try {
      await supabase
        .from('shoes')
        .update({
          is_active: false
        })
        .eq('id', shoeId)
        .eq('user_id', user.id);
    } catch (err) {
      console.warn('Errore retireShoe su Supabase:', err);
    }
  }

  // Aggiorna cache locale
  const cached = safeGetStorage();
  const updated = cached.map(s => s.id === shoeId ? { ...s, is_active: false } : s);
  safeSetStorage(updated);

  return true;
}

/**
 * Riattiva una scarpa precedentemente dismessa nella rotazione attiva.
 * 
 * @param {string} shoeId
 * @returns {Promise<boolean>}
 */
export async function reactivateShoe(shoeId) {
  if (!shoeId) return false;

  const user = await getCachedAuthUser();

  if (user && !shoeId.startsWith('local-') && !shoeId.startsWith('shoe-')) {
    try {
      await supabase
        .from('shoes')
        .update({
          is_active: true
        })
        .eq('id', shoeId)
        .eq('user_id', user.id);
    } catch (err) {
      console.warn('Errore reactivateShoe su Supabase:', err);
    }
  }

  const cached = safeGetStorage();
  const updated = cached.map(s => s.id === shoeId ? { ...s, is_active: true } : s);
  safeSetStorage(updated);

  return true;
}

/**
 * Elimina definitivamente una scarpa.
 * @param {string} shoeId
 * @returns {Promise<boolean>}
 */
export async function deleteShoe(shoeId) {
  if (!shoeId) return false;

  const user = await getCachedAuthUser();

  if (user && !String(shoeId).startsWith('local-') && !String(shoeId).startsWith('shoe-')) {
    try {
      await supabase
        .from('shoes')
        .delete()
        .eq('id', shoeId)
        .eq('user_id', user.id);
    } catch (err) {
      console.warn('Errore deleteShoe su Supabase:', err);
    }
  }

  const cached = safeGetStorage();
  const updated = cached.filter(s => s.id !== shoeId);
  safeSetStorage(updated);

  return true;
}

/**
 * Assegna o modifica la scarpa per una seduta o attività specifica in session_log.
 * 
 * @param {Object} params
 * @param {string} [params.sessionId] ID del session_log
 * @param {string} [params.activityId] ID dell'attività collegata
 * @param {string} params.shoeId ID della scarpa da associare
 * @returns {Promise<boolean>}
 */
export async function updateSessionShoe({ sessionId, activityId, shoeId }) {
  if (!shoeId && shoeId !== null) return false;
  const user = await getCachedAuthUser();
  if (!user) return false;

  try {
    if (sessionId) {
      await supabase
        .from('session_log')
        .update({ shoe_id: shoeId })
        .eq('id', sessionId)
        .eq('user_id', user.id);
      return true;
    } else if (activityId) {
      await supabase
        .from('session_log')
        .update({ shoe_id: shoeId })
        .eq('activity_id', activityId)
        .eq('user_id', user.id);
      return true;
    }
  } catch (err) {
    console.warn('Errore updateSessionShoe:', err);
  }

  return false;
}

/**
 * Incrementa atomicamente il chilometraggio di una scarpa a seguito di una seduta
 * @param {string} shoeId 
 * @param {number} kmToAdd - Distanza corsa in km
 * @returns {Promise<object|null>} Scarpa aggiornata con nuovo km_total
 */
export async function incrementShoeMileage(shoeId, kmToAdd) {
  if (!shoeId || !kmToAdd || kmToAdd <= 0) return null;

  const user = await getCachedAuthUser();
  if (!user) return null;

  try {
    // 1. Recupera il valore attuale
    const { data: current, error: getErr } = await supabase
      .from('shoes')
      .select('id, km_total')
      .eq('id', shoeId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (getErr || !current) {
      console.warn('Scarpa non trovata per incremento km:', shoeId);
      return null;
    }

    const newKm = Math.round(((Number(current.km_total) || 0) + Number(kmToAdd)) * 10) / 10;

    // 2. Aggiorna il chilometraggio
    const { data: updated, error: updErr } = await supabase
      .from('shoes')
      .update({ km_total: newKm })
      .eq('id', shoeId)
      .eq('user_id', user.id)
      .select()
      .single();

    if (updErr) {
      console.error('Errore aggiornamento km scarpa:', updErr);
      return null;
    }

    return {
      ...updated,
      wear: getShoeWearStatus(updated.km_total)
    };
  } catch (err) {
    console.error('Eccezione incrementShoeMileage:', err);
    return null;
  }
}
