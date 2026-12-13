import { supabase } from './supabase';
import { getCachedAuthUser } from './authHelper';
import { formatDate, getLocalDateStr } from './dateUtils';
import { formatPace } from './formatters';

export { formatPace };

/**
 * Converte minuti e secondi in secondi totali al km
 * @param {number|string} mins 
 * @param {number|string} secs 
 * @returns {number}
 */
export function paceToSeconds(mins, secs) {
  const m = parseInt(mins, 10) || 0;
  const s = parseInt(secs, 10) || 0;
  return m * 60 + s;
}

/**
 * Calcola l'Efficienza Aerobica (Aerobic Efficiency - EF)
 * Formula standard per la corsa: Velocità (m/min) / FC media (bpm)
 * Rappresenta i metri percorsi per ogni battito cardiaco (m/beat).
 * Un valore più alto indica maggiore efficienza aerobica.
 * 
 * @param {number|string} pace_s_km - Passo medio in secondi al km (es. 300 per 5:00/km)
 * @param {number} avg_hr - Frequenza cardiaca media (bpm)
 * @returns {number} Efficienza in metri/battito (arrotondata a 3 decimali)
 */
export function calculateAerobicEfficiency(pace_s_km, avg_hr) {
  let paceSec = pace_s_km;
  if (typeof pace_s_km === 'string' && pace_s_km.includes(':')) {
    const [m, s] = pace_s_km.split(':').map(Number);
    paceSec = m * 60 + (s || 0);
  } else {
    paceSec = Number(pace_s_km);
  }

  const hr = Number(avg_hr);
  if (!paceSec || !hr || paceSec <= 0 || hr <= 0) {
    return 0;
  }

  // Velocità in metri al minuto: 1000m / (paceSec / 60) = 60000 / paceSec
  const speedMetersPerMin = 60000 / paceSec;
  const ef = speedMetersPerMin / hr;
  return Number(ef.toFixed(3));
}

/**
 * Calcola la Deriva Cardiaca (% Disaccoppiamento Aerobico Pace:HR / Pw:Hr)
 * Confronta l'efficienza aerobica della 1ª metà con quella della 2ª metà della seduta:
 * Drift % = ((EF_1 - EF_2) / EF_1) * 100
 * 
 * Può ricevere:
 * - 4 valori: (firstHalfPace, firstHalfHr, secondHalfPace, secondHalfHr)
 * - oppure un oggetto con { firstHalf: { pace, hr }, secondHalf: { pace, hr } }
 * - oppure un oggetto sessione/attività con { raw_json: { icu_decoupling, decoupling } } o { drift_pct }
 * 
 * @returns {number} Percentuale di disaccoppiamento (es. 3.2 per 3.2%)
 */
export function calculateCardiacDrift(...args) {
  if (args.length === 1 && typeof args[0] === 'object' && args[0] !== null) {
    const obj = args[0];
    if (obj.drift_pct != null) return Number(Number(obj.drift_pct).toFixed(1));
    if (obj.icu_aerobic_decoupling != null) return Number(Number(obj.icu_aerobic_decoupling).toFixed(1));
    if (obj.raw_json?.icu_aerobic_decoupling != null) return Number(Number(obj.raw_json.icu_aerobic_decoupling).toFixed(1));
    if (obj.raw_json?.icu_decoupling != null) return Number(Number(obj.raw_json.icu_decoupling).toFixed(1));
    if (obj.raw_json?.decoupling != null) return Number(Number(obj.raw_json.decoupling).toFixed(1));
    if (obj.icu_decoupling != null) return Number(Number(obj.icu_decoupling).toFixed(1));
    if (obj.decoupling != null) return Number(Number(obj.decoupling).toFixed(1));
    
    if (obj.firstHalf && obj.secondHalf) {
      return calculateCardiacDrift(
        obj.firstHalf.pace,
        obj.firstHalf.hr,
        obj.secondHalf.pace,
        obj.secondHalf.hr
      );
    }

    // Calcolo tra 1ª e 2ª metà da splits Strava (splits_metric) o intervalli Intervals.icu
    const splits = obj.raw_json?.splits_metric || obj.splits_metric || obj.raw_json?.icu_intervals || obj.icu_intervals;
    if (Array.isArray(splits) && splits.length >= 4) {
      const mid = Math.floor(splits.length / 2);
      const h1 = splits.slice(0, mid);
      const h2 = splits.slice(mid);

      const d1 = h1.reduce((acc, s) => acc + (s.distance || 0), 0);
      const t1 = h1.reduce((acc, s) => acc + (s.moving_time || s.elapsed_time || 0), 0);
      const hrW1 = h1.reduce((acc, s) => acc + ((s.average_heartrate || s.avg_hr || 0) * (s.moving_time || s.elapsed_time || 1)), 0);
      const hr1 = t1 > 0 ? hrW1 / t1 : 0;

      const d2 = h2.reduce((acc, s) => acc + (s.distance || 0), 0);
      const t2 = h2.reduce((acc, s) => acc + (s.moving_time || s.elapsed_time || 0), 0);
      const hrW2 = h2.reduce((acc, s) => acc + ((s.average_heartrate || s.avg_hr || 0) * (s.moving_time || s.elapsed_time || 1)), 0);
      const hr2 = t2 > 0 ? hrW2 / t2 : 0;

      if (d1 > 0 && t1 > 0 && hr1 > 40 && d2 > 0 && t2 > 0 && hr2 > 40) {
        const p1 = t1 / (d1 / 1000);
        const p2 = t2 / (d2 / 1000);
        return calculateCardiacDrift(p1, hr1, p2, hr2);
      }
    }

    return null;
  }

  const [p1, hr1, p2, hr2] = args;
  if (!p1 || !hr1 || !p2 || !hr2) return null;
  const ef1 = calculateAerobicEfficiency(p1, hr1);
  const ef2 = calculateAerobicEfficiency(p2, hr2);

  if (!ef1 || !ef2 || ef1 <= 0) return null;

  const drift = ((ef1 - ef2) / ef1) * 100;
  return Number(drift.toFixed(1));
}

/**
 * Valuta la Comparabilità delle Condizioni tra due Test 30'
 * 
 * Regole del protocollo di self-coaching:
 * - 🟢 Alta Comparabilità: stesso percorso, stessa scarpa, stessa fascia cardio.
 * - 🟡 Media Comparabilità: stesso percorso e stessa scarpa, ma 1 fattore secondario diverso (orario o meteo).
 * - 🔴 Bassa Comparabilità: percorso o scarpa diversi — confronto non affidabile.
 * 
 * @param {object} test1 - Record del primo test con conditions_json
 * @param {object} test2 - Record del secondo test con conditions_json
 * @returns {{ level: 'high'|'medium'|'low', badge: string, label: string, isReliable: boolean, reasons: string[] }}
 */
export function evaluateTestComparability(test1, test2) {
  if (!test1 || !test2) {
    return {
      level: 'low',
      badge: '🔴 Dati Insufficienti',
      label: 'Dati Insufficienti',
      isReliable: false,
      reasons: ['Uno dei due test non è disponibile per il confronto']
    };
  }

  const c1 = test1.conditions_json || {};
  const c2 = test2.conditions_json || {};

  const norm = (str) => (str || '').toString().trim().toLowerCase();

  const sameRoute = norm(c1.route || c1.percorso) === norm(c2.route || c2.percorso) && norm(c1.route || c1.percorso).length > 0;
  const sameShoe = (c1.shoe_id && c2.shoe_id && c1.shoe_id === c2.shoe_id) ||
                   (norm(c1.shoe || c1.scarpa) === norm(c2.shoe || c2.scarpa) && norm(c1.shoe || c1.scarpa).length > 0);
  const sameHrm = norm(c1.hrm_strap || c1.fascia_cardio) === norm(c2.hrm_strap || c2.fascia_cardio) && norm(c1.hrm_strap || c1.fascia_cardio).length > 0;
  const sameTime = norm(c1.time_of_day || c1.fascia_oraria) === norm(c2.time_of_day || c2.fascia_oraria);
  const sameWeather = norm(c1.weather || c1.meteo) === norm(c2.weather || c2.meteo);

  const reasons = [];

  if (!sameRoute) reasons.push('Percorso differente (altimetria o fondo variabili)');
  if (!sameShoe) reasons.push('Scarpa differente (fattore confondente primario)');
  if (!sameHrm) reasons.push('Fascia cardio o sensore FC differente');
  if (!sameTime && (c1.time_of_day || c2.time_of_day)) reasons.push('Fascia oraria differente (ritmi circadiani)');
  if (!sameWeather && (c1.weather || c2.weather)) reasons.push('Condizioni meteo o temperatura differenti');

  // Override Bassa Comparabilità se percorso o scarpa divergono
  if (!sameRoute || !sameShoe) {
    return {
      level: 'low',
      badge: '🔴 Bassa Comparabilità',
      label: 'Bassa Comparabilità',
      isReliable: false,
      reasons: reasons.length ? reasons : ['Percorso o scarpa diversi — confronto non affidabile']
    };
  }

  // Se percorso e scarpa sono identici:
  if (sameHrm && (sameTime || sameWeather || reasons.length === 0)) {
    return {
      level: 'high',
      badge: '🟢 Alta Comparabilità',
      label: 'Alta Comparabilità',
      isReliable: true,
      reasons: ['Stesso percorso, stessa scarpa e stessa fascia cardio verificati']
    };
  }

  // 1 fattore secondario differente
  return {
    level: 'medium',
    badge: '🟡 Media Comparabilità',
    label: 'Media Comparabilità',
    isReliable: true,
    reasons: reasons.length ? reasons : ['1 fattore secondario diverso (orario o meteo)']
  };
}

/**
 * Calcola i Delta tra due test (T1 e T2)
 * Tipicamente T1 = test baseline (es. 08/12), T2 = test verifica (es. 29/12).
 * 
 * @param {object} test1 - Test di riferimento T1
 * @param {object} test2 - Test successivo T2
 * @returns {object} Delta di passo, FC ultimi 20', FC totale, RPE e interpretazione qualitativa
 */
export function calculateTestDelta(test1, test2) {
  if (!test1 || !test2) return null;

  const deltaPace = (test2.avg_pace_s_km || 0) - (test1.avg_pace_s_km || 0); // negativo = più veloce!
  const deltaHrLast20 = (test2.avg_hr_last20 || 0) - (test1.avg_hr_last20 || 0);
  const deltaHrTotal = (test2.avg_hr_total || 0) - (test1.avg_hr_total || 0);
  const deltaRpe = (test2.rpe || 0) - (test1.rpe || 0);

  const isFaster = deltaPace < 0;
  const isHrLower = deltaHrLast20 < 0;

  let interpretation = '';
  if (isFaster && isHrLower) {
    interpretation = `Miglioramento netto: -${Math.abs(deltaPace)} s/km con FC ultimi 20' calata di ${Math.abs(deltaHrLast20)} bpm. Capacità aerobica aumentata.`;
  } else if (isFaster && deltaHrLast20 <= 2) {
    interpretation = `Progresso positivo: -${Math.abs(deltaPace)} s/km a parità di costo cardiaco (FC ultimi 20': ${deltaHrLast20 > 0 ? '+' : ''}${deltaHrLast20} bpm).`;
  } else if (isFaster && deltaHrLast20 > 2) {
    interpretation = `Passo più veloce (-${Math.abs(deltaPace)} s/km) ma accompagnato da FC più alta (+${deltaHrLast20} bpm). Verificare se dovuto a maggiore sforzo (RPE ${deltaRpe > 0 ? '+' : ''}${deltaRpe}).`;
  } else if (deltaPace === 0) {
    interpretation = `Passo invariato (${formatPace(test1.avg_pace_s_km)}/km). FC ultimi 20': ${deltaHrLast20 > 0 ? '+' : ''}${deltaHrLast20} bpm.`;
  } else {
    interpretation = `Passo più lento (+${deltaPace} s/km) con variazione FC di ${deltaHrLast20 > 0 ? '+' : ''}${deltaHrLast20} bpm.`;
  }

  return {
    deltaPace,
    deltaPaceFormatted: deltaPace < 0 ? `-${Math.abs(deltaPace)} s/km` : (deltaPace > 0 ? `+${deltaPace} s/km` : `0 s/km`),
    deltaHrLast20,
    deltaHrLast20Formatted: `${deltaHrLast20 > 0 ? '+' : ''}${deltaHrLast20} bpm`,
    deltaHrTotal,
    deltaHrTotalFormatted: `${deltaHrTotal > 0 ? '+' : ''}${deltaHrTotal} bpm`,
    deltaRpe,
    deltaRpeFormatted: `${deltaRpe > 0 ? '+' : ''}${deltaRpe}`,
    isFaster,
    isHrLower,
    interpretation
  };
}

/**
 * Recupera l'elenco delle scarpe dell'atleta da Supabase
 * @returns {Promise<Array>}
 */
export async function getShoes() {
  const user = await getCachedAuthUser();
  if (!user) return [];

  try {
    const { data, error } = await supabase
      .from('shoes')
      .select('*')
      .eq('user_id', user.id)
      .order('is_active', { ascending: false })
      .order('name', { ascending: true });

    if (error) {
      console.warn('Errore nel recupero scarpe da Supabase:', error.message);
      return [];
    }

    if (!data || data.length === 0) {
      return [];
    }

    return data;
  } catch (err) {
    console.error('Errore getShoes:', err);
    return [];
  }
}

export function getMockShoes() {
  return [
    { id: 'shoe-1', name: 'Nike Pegasus 40', role: 'daily', km_total: 340, is_active: true },
    { id: 'shoe-2', name: 'Saucony Endorphin Speed 3', role: 'dynamic', km_total: 185, is_active: true },
    { id: 'shoe-3', name: 'Asics Novablast 4', role: 'daily', km_total: 120, is_active: true },
    { id: 'shoe-4', name: 'Nike Vaporfly 3', role: 'race', km_total: 45, is_active: true }
  ];
}

/**
 * Recupera lo storico delle sedute sentinella registrate (A, B, C)
 * @param {string|null} sentinelCode - 'A' | 'B' | 'C' | null per tutte
 * @returns {Promise<Array>}
 */
export async function getSentinelsHistory(sentinelCode = null) {
  const user = await getCachedAuthUser();
  if (!user) return [];

  try {
    // 1. Carica i session_log con sentinel_code non nullo
    let query = supabase
      .from('session_log')
      .select('*')
      .eq('user_id', user.id)
      .not('sentinel_code', 'is', null)
      .order('date', { ascending: true });

    if (sentinelCode) {
      query = query.eq('sentinel_code', sentinelCode);
    }

    const { data: sessionLogs, error: sErr } = await query;
    if (sErr) throw sErr;

    // Se non ci sono record salvati, restituiamo array vuoto per stato pulito
    if (!sessionLogs || sessionLogs.length === 0) {
      return [];
    }

    // 2. Carica le attività collegate per arricchire i dati
    const activityIds = sessionLogs.map(s => s.activity_id).filter(Boolean);
    let activitiesMap = {};
    if (activityIds.length > 0) {
      const { data: acts } = await supabase
        .from('activities')
        .select('*')
        .in('id', activityIds);
      if (acts) {
        acts.forEach(a => { activitiesMap[a.id] = a; });
      }
    }

    // 3. Carica le scarpe per i nomi
    const shoeIds = sessionLogs.map(s => s.shoe_id).filter(Boolean);
    let shoesMap = {};
    if (shoeIds.length > 0) {
      const { data: shoes } = await supabase
        .from('shoes')
        .select('id, name')
        .in('id', shoeIds);
      if (shoes) {
        shoes.forEach(s => { shoesMap[s.id] = s.name; });
      }
    }

    return sessionLogs.map(log => {
      const act = activitiesMap[log.activity_id] || {};
      const pace_s_km = act.avg_pace_s_km || 300;
      const avg_hr = act.avg_hr || 150;
      const efficiency = calculateAerobicEfficiency(pace_s_km, avg_hr);
      const drift_pct = calculateCardiacDrift(act);

      return {
        id: log.id,
        activity_id: log.activity_id,
        date: log.date,
        sentinel_code: log.sentinel_code,
        session_type: log.session_type,
        rpe: log.rpe,
        vs_expected: log.vs_expected,
        warmup_ok: log.warmup_ok,
        completed: log.completed,
        note: log.note,
        shoe_id: log.shoe_id,
        shoe_name: shoesMap[log.shoe_id] || log.weather_json?.shoe_name || 'Scarpa standard',
        distance_km: act.distance_m ? Number((act.distance_m / 1000).toFixed(2)) : null,
        moving_s: act.moving_s,
        avg_pace_s_km: pace_s_km,
        pace_str: formatPace(pace_s_km),
        avg_hr: avg_hr,
        efficiency,
        drift_pct: drift_pct || (log.weather_json?.drift_pct != null ? log.weather_json.drift_pct : null)
      };
    });
  } catch (err) {
    console.error('Errore getSentinelsHistory:', err.message);
    return [];
  }
}

/**
 * Dati mock di riferimento per Sentinelle A, B e C
 * Permettono di visualizzare i trend grafici longitudinali realistici con evidenziazione del cambio scarpa
 */
export function getMockSentinels(codeFilter = null) {
  const allMocks = [
    // Sentinella A: Easy / Fondo Lento (Rapporto passo/FC)
    {
      id: 'sent-a-1',
      date: '2026-11-10',
      sentinel_code: 'A',
      session_type: 'Fondo Lento 10km Sentinella A',
      distance_km: 10.0,
      avg_pace_s_km: 330, // 5:30/km
      pace_str: '5:30',
      avg_hr: 145,
      efficiency: 1.254, // (60000/330)/145 = 1.254
      rpe: 4,
      shoe_name: 'Nike Pegasus 40',
      shoe_id: 'shoe-1',
      note: 'Ottime sensazioni, percorso pianeggiante.'
    },
    {
      id: 'sent-a-2',
      date: '2026-11-24',
      sentinel_code: 'A',
      session_type: 'Fondo Lento 10km Sentinella A',
      distance_km: 10.0,
      avg_pace_s_km: 326, // 5:26/km
      pace_str: '5:26',
      avg_hr: 144,
      efficiency: 1.278, // +1.9% -> rumore fisiologico!
      rpe: 4,
      shoe_name: 'Nike Pegasus 40',
      shoe_id: 'shoe-1',
      note: 'Stesso anello parco, cardio molto stabile.'
    },
    {
      id: 'sent-a-3',
      date: '2026-12-08',
      sentinel_code: 'A',
      session_type: 'Fondo Lento 10km Sentinella A',
      distance_km: 10.0,
      avg_pace_s_km: 320, // 5:20/km
      pace_str: '5:20',
      avg_hr: 142,
      efficiency: 1.320, // Miglioramento reale efficienza
      rpe: 4,
      shoe_name: 'Saucony Endorphin Speed 3', // CAMBIO SCARPA!
      shoe_id: 'shoe-2',
      note: 'Nuove scarpe dinamiche, reattività ottima.'
    },
    {
      id: 'sent-a-4',
      date: '2026-12-22',
      sentinel_code: 'A',
      session_type: 'Fondo Lento 10km Sentinella A',
      distance_km: 10.0,
      avg_pace_s_km: 312, // 5:12/km
      pace_str: '5:12',
      avg_hr: 141,
      efficiency: 1.364,
      rpe: 4,
      shoe_name: 'Saucony Endorphin Speed 3',
      shoe_id: 'shoe-2',
      note: 'Capacità aerobica consolidata pre-test T2.'
    },

    // Sentinella B: Qualità / Intervalli (Passo target vs FC media, completamento seduta e RPE)
    {
      id: 'sent-b-1',
      date: '2026-11-12',
      sentinel_code: 'B',
      session_type: '5x1000m Rec. 2m Sentinella B',
      distance_km: 9.5,
      avg_pace_s_km: 260, // 4:20/km target
      pace_str: '4:20',
      avg_hr: 169,
      efficiency: 1.365,
      rpe: 7,
      completed: true,
      shoe_name: 'Nike Pegasus 40',
      shoe_id: 'shoe-1',
      note: 'Target rispettato, recuperi al passo.'
    },
    {
      id: 'sent-b-2',
      date: '2026-11-26',
      sentinel_code: 'B',
      session_type: '5x1000m Rec. 2m Sentinella B',
      distance_km: 9.5,
      avg_pace_s_km: 258, // 4:18/km
      pace_str: '4:18',
      avg_hr: 168,
      efficiency: 1.384,
      rpe: 7,
      completed: true,
      shoe_name: 'Nike Pegasus 40',
      shoe_id: 'shoe-1',
      note: 'Recupero FC rapido a fine intervallo.'
    },
    {
      id: 'sent-b-3',
      date: '2026-12-10',
      sentinel_code: 'B',
      session_type: '5x1000m Rec. 2m Sentinella B',
      distance_km: 9.5,
      avg_pace_s_km: 254, // 4:14/km
      pace_str: '4:14',
      avg_hr: 167,
      efficiency: 1.415,
      rpe: 6,
      completed: true,
      shoe_name: 'Saucony Endorphin Speed 3', // CAMBIO SCARPA!
      shoe_id: 'shoe-2',
      note: 'Sforzo percepito inferiore (RPE 6).'
    },

    // Sentinella C: Lungo (Valutazione deriva cardiaca % disaccoppiamento aerobico Pw:Hr)
    {
      id: 'sent-c-1',
      date: '2026-11-16',
      sentinel_code: 'C',
      session_type: 'Lungo 18km Sentinella C',
      distance_km: 18.2,
      avg_pace_s_km: 335, // 5:35/km
      pace_str: '5:35',
      avg_hr: 148,
      drift_pct: 6.2, // Deriva > 5% (decoupling)
      rpe: 6,
      shoe_name: 'Nike Pegasus 40',
      shoe_id: 'shoe-1',
      note: 'Deriva sensibile negli ultimi 4km (Pw:Hr 6.2%).'
    },
    {
      id: 'sent-c-2',
      date: '2026-11-30',
      sentinel_code: 'C',
      session_type: 'Lungo 20km Sentinella C',
      distance_km: 20.0,
      avg_pace_s_km: 332, // 5:32/km
      pace_str: '5:32',
      avg_hr: 147,
      drift_pct: 4.8, // Sotto la soglia critica 5%
      rpe: 6,
      shoe_name: 'Nike Pegasus 40',
      shoe_id: 'shoe-1',
      note: 'Deriva rientrata sotto il 5% (4.8%).'
    },
    {
      id: 'sent-c-3',
      date: '2026-12-14',
      sentinel_code: 'C',
      session_type: 'Lungo 21km Sentinella C',
      distance_km: 21.1,
      avg_pace_s_km: 328, // 5:28/km
      pace_str: '5:28',
      avg_hr: 146,
      drift_pct: 3.1, // Stabilità aerobica eccellente
      rpe: 5,
      shoe_name: 'Asics Novablast 4', // CAMBIO SCARPA!
      shoe_id: 'shoe-3',
      note: 'Stabilità cardiaca notevole, Pw:Hr 3.1%.'
    },
    {
      id: 'sent-c-4',
      date: '2026-12-28',
      sentinel_code: 'C',
      session_type: 'Lungo 22km Sentinella C',
      distance_km: 22.0,
      avg_pace_s_km: 325, // 5:25/km
      pace_str: '5:25',
      avg_hr: 145,
      drift_pct: 2.8,
      rpe: 5,
      shoe_name: 'Asics Novablast 4',
      shoe_id: 'shoe-3',
      note: 'Resistenza alla fatica pienamente consolidata.'
    }
  ];

  if (!codeFilter) return allMocks;
  return allMocks.filter(s => s.sentinel_code === codeFilter);
}

/**
 * Assegna il tag Sentinella (A, B, C) a una seduta recente
 * @param {object} params
 * @param {string} params.activityId - ID dell'attività (es. 'i194634872')
 * @param {string} params.sentinelCode - 'A' | 'B' | 'C' | null
 * @param {string} [params.date]
 * @param {number} [params.rpe]
 * @param {string} [params.shoeId]
 * @param {string} [params.note]
 * @param {number} [params.driftPct]
 * @returns {Promise<object>}
 */
export async function tagSessionAsSentinel({
  activityId,
  sentinelCode,
  date,
  rpe = 5,
  shoeId = null,
  note = null,
  driftPct = null
}) {
  const user = await getCachedAuthUser();
  if (!user) throw new Error('Utente non autenticato');

  const todayStr = date || getLocalDateStr();

  // Verifica se esiste già un session_log per questa attività
  let sessionQuery = supabase
    .from('session_log')
    .select('id')
    .eq('user_id', user.id);

  if (activityId) {
    sessionQuery = sessionQuery.eq('activity_id', activityId);
  } else {
    sessionQuery = sessionQuery.eq('date', todayStr);
  }

  const { data: existing } = await sessionQuery.maybeSingle();

  // Se driftPct non è specificato e abbiamo un activityId, estraiamo automaticamente il decoupling da activities
  let autoDriftPct = driftPct;
  if (autoDriftPct == null && activityId) {
    try {
      const { data: act } = await supabase
        .from('activities')
        .select('*')
        .eq('id', activityId)
        .maybeSingle();

      if (act) {
        const drift = calculateCardiacDrift(act);
        if (drift !== 0 || act.raw_json?.icu_decoupling != null || act.raw_json?.decoupling != null) {
          autoDriftPct = drift;
        }
      }
    } catch (e) {
      console.warn('Errore estrazione decoupling da attività:', e);
    }
  }

  const payload = {
    user_id: user.id,
    date: todayStr,
    activity_id: activityId || null,
    sentinel_code: sentinelCode || null,
    rpe: rpe || 5,
    shoe_id: shoeId || null,
    note: note || null,
    session_type: sentinelCode === 'A' ? 'Fondo Lento Sentinella A'
                : sentinelCode === 'B' ? 'Qualità Intervalli Sentinella B'
                : sentinelCode === 'C' ? 'Lungo Deriva Sentinella C'
                : 'Corsa',
    weather_json: autoDriftPct != null ? { drift_pct: autoDriftPct } : null
  };

  if (existing?.id) {
    const { data, error } = await supabase
      .from('session_log')
      .update(payload)
      .eq('id', existing.id)
      .select()
      .single();
    if (error) throw error;
    return data;
  } else {
    const { data, error } = await supabase
      .from('session_log')
      .insert(payload)
      .select()
      .single();
    if (error) throw error;
    return data;
  }
}

/**
 * Recupera lo storico dei Test 30' da Supabase
 * @returns {Promise<Array>}
 */
export async function getTestsHistory() {
  const user = await getCachedAuthUser();
  if (!user) return [];

  try {
    const { data, error } = await supabase
      .from('tests')
      .select('*')
      .eq('user_id', user.id)
      .order('date', { ascending: true });

    if (error) throw error;

    if (!data || data.length === 0) {
      return [];
    }

    return data;
  } catch (err) {
    console.error('Errore getTestsHistory:', err.message);
    return [];
  }
}

/**
 * Salva o aggiorna un record di Test 30' (T1, T2, T3) in Supabase
 * @param {object} testData
 * @returns {Promise<object>}
 */
export async function saveTestRecord(testData) {
  const user = await getCachedAuthUser();
  if (!user) throw new Error('Utente non autenticato');

  const payload = {
    user_id: user.id,
    code: testData.code || 'T1',
    date: testData.date || getLocalDateStr(),
    avg_pace_s_km: Number(testData.avg_pace_s_km),
    avg_hr_last20: Number(testData.avg_hr_last20),
    avg_hr_total: Number(testData.avg_hr_total),
    rpe: Number(testData.rpe) || 7,
    conditions_json: {
      route: testData.route || testData.conditions_json?.route || '',
      shoe: testData.shoe || testData.conditions_json?.shoe || '',
      shoe_id: testData.shoe_id || testData.conditions_json?.shoe_id || null,
      time_of_day: testData.time_of_day || testData.conditions_json?.time_of_day || 'mattina',
      hrm_strap: testData.hrm_strap || testData.conditions_json?.hrm_strap || '',
      weather: testData.weather || testData.conditions_json?.weather || '',
      warmup: testData.warmup || testData.conditions_json?.warmup || ''
    },
    comparable_with_id: testData.comparable_with_id || null
  };

  let query;
  if (testData.id) {
    query = supabase.from('tests').update(payload).eq('id', testData.id).select().single();
  } else {
    query = supabase.from('tests').insert(payload).select().single();
  }

  const { data, error } = await query;
  if (error) throw error;
  return data;
}

/**
 * Mock dei Test 30' di riferimento del protocollo (T1: 08/12 vs T2: 29/12)
 */
export function getMockTests() {
  return [
    {
      id: 'test-t1',
      code: 'T1',
      date: '2026-12-08',
      avg_pace_s_km: 264, // 4:24/km
      avg_hr_last20: 172,
      avg_hr_total: 169,
      rpe: 8,
      conditions_json: {
        route: 'Parco Sempione Anello 5k',
        shoe: 'Saucony Endorphin Speed 3',
        shoe_id: 'shoe-2',
        time_of_day: 'mattina',
        hrm_strap: 'Fascia Cardio COROS',
        weather: 'Sereno 9°C',
        warmup: '15 min lento + 4 allunghi 100m'
      }
    },
    {
      id: 'test-t2',
      code: 'T2',
      date: '2026-12-29',
      avg_pace_s_km: 256, // 4:16/km (-8 s/km)
      avg_hr_last20: 171, // -1 bpm
      avg_hr_total: 168, // -1 bpm
      rpe: 8,
      conditions_json: {
        route: 'Parco Sempione Anello 5k',
        shoe: 'Saucony Endorphin Speed 3',
        shoe_id: 'shoe-2',
        time_of_day: 'mattina',
        hrm_strap: 'Fascia Cardio COROS',
        weather: 'Sereno 11°C',
        warmup: '15 min lento + 4 allunghi 100m'
      }
    }
  ];
}

/**
 * Calcola le date del prossimo weekend (Sabato e Domenica) a partire da una data base
 * @param {Date} [fromDate=new Date()]
 * @returns {Array<{ date: string, dayName: string }>}
 */
export function getNextWeekendDates(fromDate = new Date()) {
  const dt = new Date(fromDate);
  const day = dt.getDay(); // 0 = Domenica, 6 = Sabato
  
  // Giorni mancanti a sabato
  const daysUntilSaturday = (6 - day + 7) % 7 === 0 ? 7 : (6 - day + 7) % 7;
  
  const sat = new Date(dt);
  sat.setDate(dt.getDate() + daysUntilSaturday);
  
  const sun = new Date(sat);
  sun.setDate(sat.getDate() + 1);

  return [
    { date: getLocalDateStr(sat), dayName: 'Sabato' },
    { date: getLocalDateStr(sun), dayName: 'Domenica' }
  ];
}

/**
 * Valuta lo stato di esecuzione dei Test 30' per l'atleta e calcola la necessità di promemoria.
 * Se sono passate >= 4 settimane dall'ultimo test (o non ci sono test), restituisce needsReminder: true
 * e propone le date consigliate nel prossimo weekend.
 * 
 * @returns {Promise<{
 *   hasTests: boolean,
 *   needsReminder: boolean,
 *   weeksSinceLastTest: number|null,
 *   daysSinceLastTest: number|null,
 *   lastTestDate: string|null,
 *   lastTestPace: string|null,
 *   lastTest: object|null,
 *   recommendedDates: string[],
 *   recommendedWeekend: Array<{ date: string, dayName: string }>,
 *   message: string,
 *   suggestedCode: 'T1'|'T2'|'T3'
 * }>}
 */
export async function getTest30Status() {
  const tests = await getTestsHistory();
  const now = new Date();
  const weekend = getNextWeekendDates(now);

  const sorted = [...(tests || [])].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const pastTests = sorted.filter(t => new Date(t.date) <= now);
  const latest = pastTests.length > 0 ? pastTests[0] : (sorted.length > 0 ? sorted[0] : null);

  if (!latest) {
    return {
      hasTests: false,
      has_valid_test: false,
      t1: null,
      t2: null,
      needsReminder: true,
      weeksSinceLastTest: null,
      daysSinceLastTest: null,
      lastTestDate: null,
      lastTestPace: null,
      lastTest: null,
      recommendedDates: weekend.map(w => w.date),
      recommendedWeekend: weekend,
      message: "Nessun Test 30' registrato. È consigliato eseguire un test baseline (T1) nel prossimo weekend per calibrare i ritmi.",
      suggestedCode: 'T1'
    };
  }

  const lastDate = new Date(latest.date);
  const diffDays = Math.max(0, Math.floor((now.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24)));
  const weeksSince = Math.floor(diffDays / 7);

  const needsReminder = weeksSince >= 4;
  const suggestedCode = latest.code === 'T1' ? 'T2' : (latest.code === 'T2' ? 'T3' : 'T1');

  let message = '';
  if (needsReminder) {
    message = `Sono passate ${weeksSince} settimane dall'ultimo Test 30' (${formatDate(latest.date)}). È raccomandato eseguire un nuovo test di verifica (${suggestedCode}) nel prossimo weekend.`;
  } else {
    const weeksRemaining = 4 - weeksSince;
    message = `Ultimo Test 30' effettuato il ${formatDate(latest.date)} (${weeksSince} sett. fa). Soglia valida, prossimo test raccomandato tra ${weeksRemaining} settimana/e.`;
  }

  const t1Row = tests.find((t) => t.code === 'T1') || null;
  const t2Row = tests.find((t) => t.code === 'T2') || null;

  return {
    hasTests: true,
    has_valid_test: !needsReminder,
    t1: t1Row ? { ...t1Row, pace_s_km: t1Row.avg_pace_s_km } : null,
    t2: t2Row ? { ...t2Row, pace_s_km: t2Row.avg_pace_s_km } : null,
    needsReminder,
    weeksSinceLastTest: weeksSince,
    daysSinceLastTest: diffDays,
    lastTestDate: latest.date,
    lastTestPace: formatPace(latest.avg_pace_s_km),
    lastTest: latest,
    recommendedDates: weekend.map(w => w.date),
    recommendedWeekend: weekend,
    message,
    suggestedCode
  };
}

/**
 * Pianifica una seduta di Test 30 minuti nel calendario (planned_sessions)
 * con type = 'test' e is_key_session = true
 * 
 * @param {object} params
 * @param {string} params.date - Data formato 'YYYY-MM-DD'
 * @param {string} [params.description='Test 30 minuti (T1/T2)']
 * @param {number} [params.target_min=30]
 * @param {number} [params.target_km=null]
 * @returns {Promise<object>}
 */
export async function scheduleTestSession({
  date,
  description = 'Test 30 minuti (T1/T2)',
  target_min = 30,
  target_km = null
}) {
  const user = await getCachedAuthUser();
  if (!user) throw new Error('Utente non autenticato');

  if (!date) throw new Error('Data della seduta di test obbligatoria');

  const { data, error } = await supabase
    .from('planned_sessions')
    .insert({
      user_id: user.id,
      date,
      type: 'test',
      description,
      target_min: target_min || 30,
      target_km: target_km || null,
      is_key_session: true,
      expected_rpe: 8,
      source: 'self_coaching_test'
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

