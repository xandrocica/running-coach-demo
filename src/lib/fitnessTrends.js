import { supabase } from './supabase';
import { getLocalDateStr, addDays } from './dateUtils';

/**
 * Modulo Tendenze di Forma, Fatica e Freschezza (CTL / ATL / TSB)
 * Modello a due componenti di Banister / Intervals.icu:
 * - CTL (Chronic Training Load - "Fitness"): costante di tempo 42 giorni
 * - ATL (Acute Training Load - "Fatigue"): costante di tempo 7 giorni
 * - TSB (Training Stress Balance - "Form"): CTL_{t-1} - ATL_{t-1}
 */

/**
 * Classifica il valore di TSB nella relativa zona di forma atletica
 * secondo le regole scientifiche del protocollo Self-Coaching.
 * 
 * Regole:
 * - > +15: 'freshness' (Riposo prolungato / Rischio perdita adattamenti)
 * - da -10 a +5: 'optimal' (Zona Ottimale di Prestazione / Gara)
 * - da -30 a -10: 'productive' (Zona Produttiva di Allenamento / Carico)
 * - < -30: 'risk' (Zona ad Alto Rischio Fatica / Sovrallenamento)
 * - tra +5 e +15: 'freshness' (Tapering / Freschezza pre-gara)
 * 
 * @param {number} tsb - Training Stress Balance
 * @returns {{
 *   zone: 'freshness' | 'optimal' | 'productive' | 'risk',
 *   key: string,
 *   code: string,
 *   label: string,
 *   color: string,
 *   badge: string,
 *   badgeBg: string,
 *   description: string,
 *   actionableAdvice: string
 * }}
 */
export function interpretFormZone(tsb) {
  const num = Number(tsb);
  if (isNaN(num)) {
    return {
      zone: 'optimal',
      key: 'optimal',
      code: 'optimal',
      label: 'Zona Ottimale / Neutra',
      color: 'emerald',
      badge: '🟢 Neutro',
      badgeBg: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      description: 'Dati di forma non sufficienti per una stima precisa.',
      actionableAdvice: 'Mantieni la routine di allenamento programmata.'
    };
  }

  // > +15: Riposo / Rischio perdita adattamenti se duraturo
  if (num > 15) {
    return {
      zone: 'freshness',
      key: 'freshness',
      code: 'freshness',
      label: 'Riposo / Transizione',
      color: 'blue',
      badge: '🔵 Freschezza Elevata',
      badgeBg: 'bg-blue-100 text-blue-800 border-blue-200',
      description: 'Freschezza molto alta (TSB > +15). Ottima prontezza ma attenzione: se prolungata per più settimane comporta de-training (perdita adattamenti aerobici).',
      actionableAdvice: 'La freschezza è massima, ma la fitness cronica (CTL) inizierà a calare se non riprendi gradualmente il volume di base.'
    };
  }

  // da -10 a +5: Zona Ottimale di Prestazione (Gara o Test)
  if (num >= -10 && num <= 5) {
    return {
      zone: 'optimal',
      key: 'optimal',
      code: 'optimal',
      label: 'Zona Ottimale di Prestazione',
      color: 'emerald',
      badge: '🟢 Forma Ottimale (Race)',
      badgeBg: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      description: 'Finestra ideale per esprimere il massimo potenziale in gara o nei Test 30 (TSB tra -10 e +5). Ottimo bilanciamento tra fitness consolidata e freschezza muscolare.',
      actionableAdvice: 'Condizione eccellente: equilibrio perfetto tra carico e freschezza muscolare. Ideale per gare o sedute di qualità intensa (Test 30).'
    };
  }

  // da -30 a -10: Zona Produttiva di Allenamento (Carico)
  if (num >= -30 && num < -10) {
    return {
      zone: 'productive',
      key: 'productive',
      code: 'productive',
      label: 'Zona Produttiva di Allenamento',
      color: 'amber',
      badge: '🟡 Carico Produttivo',
      badgeBg: 'bg-amber-100 text-amber-800 border-amber-200',
      description: 'Fase attiva di accumulo stimoli e adattamento (TSB tra -30 e -10). Fatica fisiologica presente ma sostenibile, ideale per la progressione di carico.',
      actionableAdvice: 'Sei in pieno blocco costruttivo: rapporto di carico ideale. Cura con disciplina il sonno e la nutrizione post-seduta.'
    };
  }

  // < -30: Zona ad Alto Rischio Fatica / Sovrallenamento
  if (num < -30) {
    return {
      zone: 'risk',
      key: 'risk',
      code: 'risk',
      label: 'Alto Rischio Fatica / Sovrallenamento',
      color: 'red',
      badge: '🔴 Alto Rischio Fatica',
      badgeBg: 'bg-red-100 text-red-700 border-red-200',
      description: 'Fatica acuta critica (TSB < -30). Elevato rischio di infortuni muscolari, calo immunitario o sovrallenamento non funzionale.',
      actionableAdvice: 'Fatica acuta molto elevata (TSB < -30). Riduci il volume o converti la qualità odierna in corsa lenta rigenerativa o riposo attivo.'
    };
  }

  // Valori compresi tra +5 e +15 (Tapering)
  return {
    zone: 'freshness',
    key: 'freshness',
    code: 'freshness',
    label: 'Freschezza Pre-Gara (Taper)',
    color: 'emerald',
    badge: '🔵 Freschezza Taper',
    badgeBg: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    description: 'Fatica ampiamente smaltita (TSB tra +5 e +15). Ideale nella settimana di scarico pre-gara.',
    actionableAdvice: 'Gambe fresche e reattive. Ottimo per la rifinitura pre-gara con qualche allungo brillante a ritmo controllato.'
  };
}

/**
 * Calcola la serie storica di CTL, ATL, TSB con formula esponenziale standard di Banister
 * 
 * CTL_t = CTL_{t-1} + (Load_t - CTL_{t-1}) / 42
 * ATL_t = ATL_{t-1} + (Load_t - ATL_{t-1}) / 7
 * TSB_t = CTL_{t-1} - ATL_{t-1}
 * 
 * @param {Array<{ date: string, load: number }>} dailyLoads - Carichi giornalieri ordinati cronologicamente
 * @param {number} [initialCtl=0]
 * @param {number} [initialAtl=0]
 * @returns {Array<{ date: string, load: number, ctl: number, atl: number, tsb: number, formZone: string, zoneLabel: string, badge: string }>}
 */
export function calculateBanisterMetrics(dailyLoads = [], initialCtl = 0, initialAtl = 0) {
  if (!Array.isArray(dailyLoads) || dailyLoads.length === 0) return [];

  let prevCtl = initialCtl;
  let prevAtl = initialAtl;

  return dailyLoads.map((item) => {
    const load = Number(item.load) || 0;

    // TSB_t all'inizio del giorno t
    const tsb = Math.round(prevCtl - prevAtl);

    // Aggiornamento esponenziale Banister per il giorno t
    const ctl = prevCtl + (load - prevCtl) / 42;
    const atl = prevAtl + (load - prevAtl) / 7;

    const roundedCtl = Number(ctl.toFixed(1));
    const roundedAtl = Number(atl.toFixed(1));

    prevCtl = ctl;
    prevAtl = atl;

    const formInterpretation = interpretFormZone(tsb);

    return {
      date: item.date,
      load,
      ctl: roundedCtl,
      atl: roundedAtl,
      tsb,
      formZone: formInterpretation.zone,
      zoneLabel: formInterpretation.label,
      badge: formInterpretation.badge
    };
  });
}

/**
 * Genera la sintesi azionabile dello stato di forma per l'atleta
 * @param {Array<object>} series 
 * @returns {object}
 */
export function generateFitnessSummary(series = []) {
  if (!series || series.length === 0) {
    return {
      currentCtl: 0,
      currentAtl: 0,
      currentTsb: 0,
      currentZone: interpretFormZone(0),
      trend: 'stable',
      actionableAdvice: 'Inizia a registrare regolarmente gli allenamenti per visualizzare l\'andamento di Fitness e Fatica.'
    };
  }

  const latest = series[series.length - 1];
  const previousWeekIdx = Math.max(0, series.length - 8);
  const weekAgo = series[previousWeekIdx];

  const currentCtl = latest.ctl;
  const currentAtl = latest.atl;
  const currentTsb = latest.tsb;
  const currentZone = interpretFormZone(currentTsb);

  const ctlDelta = currentCtl - weekAgo.ctl;
  const atlDelta = currentAtl - weekAgo.atl;

  let trend = 'stable';
  if (ctlDelta > 1.5 && atlDelta > 2) {
    trend = 'accumulating_fatigue';
  } else if (ctlDelta > 1.0 && currentTsb >= -15) {
    trend = 'increasing_fitness';
  } else if (atlDelta < -3 && currentTsb > weekAgo.tsb) {
    trend = 'recovering';
  }

  return {
    currentCtl,
    currentAtl,
    currentTsb,
    currentZone,
    trend,
    actionableAdvice: currentZone.actionableAdvice
  };
}

/**
 * Recupera e calcola le serie temporali di Fitness, Fatica e Forma
 * @param {number} [days=60] - Giorni storici da calcolare
 * @returns {Promise<{
 *   current: object,
 *   history: Array<object>,
 *   series: Array<object>,
 *   summary: object,
 *   stats: object
 * }>}
 */
/**
 * Stato vuoto esplicito quando l'atleta non ha ancora dati registrati o è offline senza cache
 * (non mostra mai dati fisiologici inventati a utenti reali).
 */
export function getEmptyFitnessTrends() {
  const todayStr = getLocalDateStr();
  return {
    source: 'empty',
    isEmpty: true,
    series: [],
    latest: {
      date: todayStr,
      ctl: null,
      atl: null,
      tsb: null,
      rampRate: 0,
      hrv: null,
      rhr: null,
    },
    summary: {
      status: 'no_data',
      label: 'Dati in raccolta',
      color: 'slate',
      description: 'Registra le prime corse o collega Strava/Intervals.icu per calcolare Fitness (CTL), Fatica (ATL) e Forma (TSB).',
    },
    stats: {
      maxCtl: 0,
      minTsb: 0,
      avgLoad7d: 0,
    },
  };
}

export async function getFitnessTrendsData(days = 60) {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const user = session?.user;
    if (!user) {
      return getEmptyFitnessTrends();
    }

    const todayStr = getLocalDateStr();
    const startDateStr = addDays(todayStr, -days);

    // 1. Fetch concorrente di wellness_daily e activities
    const [wellnessRes, activitiesRes] = await Promise.all([
      supabase
        .from('wellness_daily')
        .select('date, hrv, rhr, raw_json')
        .eq('user_id', user.id)
        .gte('date', startDateStr)
        .lte('date', todayStr)
        .order('date', { ascending: true }),
      supabase
        .from('activities')
        .select('start_ts, load, raw_json')
        .eq('user_id', user.id)
        .gte('start_ts', `${startDateStr}T00:00:00.000Z`)
        .order('start_ts', { ascending: true })
    ]);

    const wellnessList = wellnessRes.data || [];
    const activitiesList = activitiesRes.data || [];

    if (wellnessList.length === 0 && activitiesList.length === 0) {
      return getEmptyFitnessTrends();
    }

    // 2. Mappa carichi per data (Europe/Rome)
    const loadsByDate = {};
    for (const act of activitiesList) {
      const d = act.start_ts ? getLocalDateStr(new Date(act.start_ts)) : '';
      if (!d) continue;
      const loadVal = Number(act.load ?? act.raw_json?.icu_training_load ?? 0);
      loadsByDate[d] = (loadsByDate[d] || 0) + loadVal;
    }

    const wellnessByDate = {};
    for (const w of wellnessList) {
      wellnessByDate[w.date] = w;
    }

    // 3. Generazione serie continua di date (Europe/Rome)
    const dateList = [];
    for (let offset = -days; offset <= 0; offset++) {
      dateList.push(addDays(todayStr, offset));
    }

    // Verifica presenza metriche native Intervals.icu
    let intervalsRecordsCount = 0;
    for (const d of dateList) {
      const w = wellnessByDate[d];
      const ctl = w?.ctl ?? w?.raw_json?.ctl;
      const atl = w?.atl ?? w?.raw_json?.atl;
      if (ctl != null && atl != null) intervalsRecordsCount++;
    }

    let finalSeries = [];

    if (intervalsRecordsCount >= Math.min(10, Math.floor(dateList.length * 0.2))) {
      let lastKnownCtl = 40;
      let lastKnownAtl = 40;

      finalSeries = dateList.map((dateStr) => {
        const w = wellnessByDate[dateStr];
        const load = loadsByDate[dateStr] || (w?.raw_json?.load ?? 0);

        let ctl = w?.ctl ?? w?.raw_json?.ctl;
        let atl = w?.atl ?? w?.raw_json?.atl;
        let tsb = w?.tsb ?? w?.raw_json?.tsb;

        if (ctl != null) lastKnownCtl = Number(ctl);
        else ctl = lastKnownCtl;

        if (atl != null) lastKnownAtl = Number(atl);
        else atl = lastKnownAtl;

        if (tsb == null) {
          tsb = Math.round(ctl - atl);
        }

        const form = interpretFormZone(tsb);
        return {
          date: dateStr,
          load: Math.round(load),
          ctl: Number(Number(ctl).toFixed(1)),
          atl: Number(Number(atl).toFixed(1)),
          tsb: Math.round(Number(tsb)),
          formZone: form.zone,
          zoneLabel: form.label,
          badge: form.badge
        };
      });
    } else {
      const dailyLoads = dateList.map(dateStr => ({
        date: dateStr,
        load: Math.round(loadsByDate[dateStr] || 0)
      }));

      const avgLoad = dailyLoads.reduce((sum, d) => sum + d.load, 0) / Math.max(1, dailyLoads.length);
      const initialCtl = avgLoad > 0 ? avgLoad * 0.8 : 35;
      const initialAtl = avgLoad > 0 ? avgLoad * 0.8 : 35;

      finalSeries = calculateBanisterMetrics(dailyLoads, initialCtl, initialAtl);
    }

    const summary = generateFitnessSummary(finalSeries);
    const latest = finalSeries[finalSeries.length - 1] || { ctl: 0, atl: 0, tsb: 0 };
    const latestZone = interpretFormZone(latest.tsb);

    const maxCtl = Math.max(...finalSeries.map(h => h.ctl), 0);
    const minTsb = Math.min(...finalSeries.map(h => h.tsb), 0);
    const recent7 = finalSeries.slice(-7);
    const avgLoad7d = Math.round(recent7.reduce((s, h) => s + (h.load || 0), 0) / Math.max(1, recent7.length));

    return {
      current: {
        ctl: latest.ctl,
        atl: latest.atl,
        tsb: latest.tsb,
        zone: {
          key: latestZone.key,
          label: latestZone.label,
          color: latestZone.color,
          badgeBg: latestZone.badgeBg
        },
        actionableAdvice: latestZone.actionableAdvice
      },
      history: finalSeries,
      series: finalSeries,
      summary,
      stats: {
        maxCtl,
        minTsb,
        avgLoad7d
      }
    };
  } catch (err) {
    console.warn('Errore recupero fitness trends da Supabase:', err);
    return getEmptyFitnessTrends();
  }
}

/**
 * Genera dati mock solo per test/demo espliciti (mai usato in produzione per utenti reali)
 * @param {number} [days=60]
 * @returns {object}
 */
export function getMockFitnessTrends(days = 60) {
  const series = [];
  const todayStr = getLocalDateStr();
  let ctl = 42;
  let atl = 46;

  for (let i = days; i >= 0; i--) {
    const dateStr = addDays(todayStr, -i);
    const d = new Date(`${dateStr}T12:00:00`);

    const dayOfWeek = d.getDay();
    let load = 0;
    if (dayOfWeek === 0) load = 75;
    else if (dayOfWeek === 2 || dayOfWeek === 4) load = 55;
    else if (dayOfWeek === 6) load = 40;
    else if (dayOfWeek === 1 || dayOfWeek === 5) load = 0;
    else load = 35;

    const tsb = Math.round(ctl - atl);
    ctl = Number((ctl + (load - ctl) / 42).toFixed(1));
    atl = Number((atl + (load - atl) / 7).toFixed(1));

    const form = interpretFormZone(tsb);

    series.push({
      date: dateStr,
      load,
      ctl,
      atl,
      tsb,
      formZone: form.zone,
      zoneLabel: form.label,
      badge: form.badge
    });
  }

  const summary = generateFitnessSummary(series);
  const latest = series[series.length - 1];
  const latestZone = interpretFormZone(latest.tsb);

  const maxCtl = Math.max(...series.map(h => h.ctl), 0);
  const minTsb = Math.min(...series.map(h => h.tsb), 0);
  const recent7 = series.slice(-7);
  const avgLoad7d = Math.round(recent7.reduce((s, h) => s + h.load, 0) / 7);

  return {
    current: {
      ctl: latest.ctl,
      atl: latest.atl,
      tsb: latest.tsb,
      zone: {
        key: latestZone.key,
        label: latestZone.label,
        color: latestZone.color,
        badgeBg: latestZone.badgeBg
      },
      actionableAdvice: latestZone.actionableAdvice
    },
    history: series,
    series,
    summary,
    stats: {
      maxCtl,
      minTsb,
      avgLoad7d
    }
  };
}
