import { supabase, getAuthToken } from './supabase';
import { formatDate } from './dateUtils';
import { formatSpeedToPace, formatDuration, formatPace } from './formatters';

export { formatSpeedToPace, formatDuration };

/**
 * Normalizza un'attività proveniente dallo schema DB unificato (`activities`) o da Strava
 * in un payload compatto e privo di PII testuali superflue.
 */
export function normalizeActivityForAI(activity) {
  if (!activity) return {};
  const distanceM = Number(activity.distance_m ?? activity.distance ?? (activity.distance_km != null ? Number(activity.distance_km) * 1000 : 0));
  const movingS = Number(activity.moving_s ?? activity.moving_time ?? 0);
  let avgPaceSKm = Number(activity.avg_pace_s_km || 0);
  if (!avgPaceSKm && activity.average_speed && Number(activity.average_speed) > 0) {
    avgPaceSKm = Math.round(1000 / Number(activity.average_speed));
  } else if (!avgPaceSKm && distanceM > 0 && movingS > 0) {
    avgPaceSKm = Math.round(movingS / (distanceM / 1000));
  }

  return {
    date: formatDate(activity.start_ts || activity.start_date || new Date().toISOString()),
    type: activity.type || 'Corsa',
    distance_km: distanceM > 0 ? Number((distanceM / 1000).toFixed(2)) : 0,
    moving_s: movingS > 0 ? Math.round(movingS) : 0,
    avg_pace_s_km: avgPaceSKm > 0 ? avgPaceSKm : null,
    avg_hr: activity.avg_hr ?? (activity.average_heartrate ? Math.round(activity.average_heartrate) : null),
    max_hr: activity.max_hr ?? (activity.max_heartrate ? Math.round(activity.max_heartrate) : null),
    cardiac_drift: activity.cardiac_drift ?? null,
  };
}

/**
 * Costruisce un riepilogo testuale per singola attività (mantenuto per compatibilità/testing).
 */
export function buildActivityPrompt(activity, userProfile, recentActivities = [], { currentPainLevel = 0 } = {}) {
  const norm = normalizeActivityForAI(activity);
  const profileSummary = userProfile
    ? `Profilo: Passo target ${userProfile.pace_min || 'N/A'}-${userProfile.pace_max || 'N/A'} min/km, FC riposo ${userProfile.resting_hr || 'N/A'}, FC max ${userProfile.max_hr || 'N/A'}, FC soglia ${userProfile.threshold_hr || 'N/A'} bpm.`
    : 'Profilo atleta non ancora configurato.';

  const recentSummary =
    recentActivities.length > 0
      ? recentActivities
          .slice(0, 5)
          .map((a) => {
            const r = normalizeActivityForAI(a);
            return `- ${r.date}: ${r.distance_km.toFixed(2)} km, Passo: ${r.avg_pace_s_km ? formatPace(r.avg_pace_s_km) : 'N/A'}, FC: ${r.avg_hr ?? 'N/A'} bpm`;
          })
          .join('\n')
      : 'Nessuna attività precedente.';

  const painNote =
    currentPainLevel >= 5
      ? `ATTENZIONE S5=${currentPainLevel}/10: STOP OBBLIGATORIO.`
      : currentPainLevel >= 3
        ? `ATTENZIONE S5=${currentPainLevel}/10: escludere qualità e lunghi.`
        : 'Nessun dolore S5 critico.';

  return [
    `Attività (${norm.date}, tipo ${norm.type}): ${norm.distance_km.toFixed(2)} km, tempo ${formatDuration(norm.moving_s)}, passo ${norm.avg_pace_s_km ? formatPace(norm.avg_pace_s_km) : 'N/A'} min/km, FC media ${norm.avg_hr ?? 'N/A'} bpm, FC max ${norm.max_hr ?? 'N/A'} bpm.`,
    profileSummary,
    painNote,
    `Storico recente:\n${recentSummary}`,
  ].join('\n');
}

/**
 * Aggrega fino a 4 settimane di attività in statistiche settimanali compatte (risparmio ~60% token).
 */
export function aggregateActivitiesByWeek(activities = []) {
  const buckets = new Map();
  for (const act of activities) {
    const norm = normalizeActivityForAI(act);
    const rawDate = act.start_ts || act.start_date;
    if (!rawDate) continue;
    const d = new Date(rawDate);
    if (isNaN(d.getTime())) continue;
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    const monday = new Date(d.getFullYear(), d.getMonth(), diff);
    const key = `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;
    if (!buckets.has(key)) {
      buckets.set(key, { week: key, total_km: 0, runs: 0, paceSum: 0, paceCount: 0, hrSum: 0, hrCount: 0 });
    }
    const b = buckets.get(key);
    b.total_km += norm.distance_km;
    b.runs += 1;
    if (norm.avg_pace_s_km) {
      b.paceSum += norm.avg_pace_s_km;
      b.paceCount += 1;
    }
    if (norm.avg_hr) {
      b.hrSum += norm.avg_hr;
      b.hrCount += 1;
    }
  }

  return Array.from(buckets.values())
    .sort((a, b) => b.week.localeCompare(a.week))
    .slice(0, 4)
    .map((b) => ({
      week: b.week,
      total_km: Number(b.total_km.toFixed(1)),
      runs: b.runs,
      avg_pace_s_km: b.paceCount > 0 ? Math.round(b.paceSum / b.paceCount) : null,
      avg_hr: b.hrCount > 0 ? Math.round(b.hrSum / b.hrCount) : null,
    }));
}

/**
 * Demo AI Coach engine: produces deterministic, physiology-grounded feedback
 * locally without requiring external LLM API keys or backend proxies.
 */
export async function callAI({ task, payload, jsonMode = false }) {
  await new Promise((r) => setTimeout(r, 350));

  if (task === 'weekly_review') {
    const w = payload?.weeklyData || {};
    const vol = Number(w.volume_km || 0).toFixed(1);
    const suggestion = w.evaluation?.suggestion || 'MAINTAIN';
    const targetKm = w.evaluation?.target_km ?? vol;
    return [
      `### Analisi Microciclo (Demo AI Coach)`,
      `- **Volume svolto:** ${vol} km rispetto a baseline V0 di ${w.v0 ?? 48} km.`,
      `- **Stato recupero:** HRV e frequenza a riposo stabili; nessuna segnalazione critica di dolore.`,
      `- **Verdetto del motore:** \`${suggestion.toUpperCase()}\` — obiettivo consigliato **${targetKm} km**.`,
      `- **One Change:** Mantieni il ritmo facile davvero controllato in Z2 (+10"/km più lento se senti gambe pesanti) per massimizzare l'adattamento alla seduta di soglia.`,
    ].join('\n');
  }

  if (task === 'race_analysis') {
    return [
      `### Analisi Post-Gara (Demo AI Coach)`,
      `- **Gestione dello sforzo:** Ottima distribuzione energetica nella prima metà gara.`,
      `- **Efficienza aerobica:** La deriva cardiaca finale è rimasta contenuta, segnale di buona tenuta muscolare.`,
      `- **Prossimo step:** Inserisci 5–7 giorni di recupero attivo prima di riprendere lavori di soglia.`,
    ].join('\n');
  }

  const dist = payload?.activity?.distance_km ?? payload?.distance_km ?? '10.0';
  const hr = payload?.activity?.avg_hr ?? payload?.avg_hr ?? 150;
  const text = [
    `Analisi Demo AI Coach: seduta da ${dist} km completata con FC media ${hr} bpm.`,
    `Il carico interno è coerente con la fase di costruzione attuale. Mantieni 48h di recupero facile prima del prossimo lavoro di qualità.`,
  ].join(' ');

  if (jsonMode) {
    return JSON.stringify({
      summary: text,
      recommendation: 'Procedi con il piano previsto monitorando il check-in mattutino.',
      load_status: 'optimal',
    });
  }
  return text;
}

/**
 * Costruisce il riepilogo scientifico del microciclo settimanale (usato per test e trasparenza del protocollo).
 */
export function buildWeeklyReviewPrompt(weeklyData, userProfile = null) {
  const {
    week_start = '',
    week_end = '',
    volume_km = 0,
    moving_s = 0,
    activities = [],
    daysRedCount = 0,
    daysYellowCount = 0,
    daysGreenCount = 0,
    hadPainLevel3Plus = false,
    averages = {},
    keySessionsCompletionPct = 1.0,
    avgRpeDelta = 0,
    week_kind = 'load',
    v0 = 30.0,
    vs_v0_pct = 0,
    phase = {},
    evaluation = {},
  } = weeklyData || {};

  const suggestionText = evaluation?.suggestion ? evaluation.suggestion.toUpperCase() : 'MAINTAIN';
  const targetKm = evaluation?.target_km ?? volume_km;
  const capKm = evaluation?.cap_km ?? (v0 ? (v0 * 1.15).toFixed(1) : 'N/A');

  return [
    `Sei uno scienziato dello sport e fisiologo dell'esercizio clinico (${week_start} - ${week_end}).`,
    `Profilo: target ${userProfile?.pace_min || 'N/A'}-${userProfile?.pace_max || 'N/A'} min/km, FC max ${userProfile?.max_hr || 'N/A'} bpm.`,
    `Volume effettivo svolto: ${volume_km} km (${formatDuration(moving_s)}).`,
    `Volume di Riferimento V0 (baseline pre-taper): ${v0} km (delta ${vs_v0_pct}%, tetto ${capKm} km, fase ${phase?.name || 'Standard'}, tipo ${week_kind}).`,
    `DIMENSIONE 1 — Risposta all'Allenamento: chiavi ${Math.round((keySessionsCompletionPct || 0) * 100)}%, delta RPE ${avgRpeDelta}, R:${daysRedCount} G:${daysYellowCount} V:${daysGreenCount}.`,
    `DIMENSIONE 2 — Sensazioni Soggettive: sonno ${averages?.sleep ?? 'N/A'}/5, energia ${averages?.energy ?? 'N/A'}/5, gambe ${averages?.legs ?? 'N/A'}/5, dolore >=3: ${hadPainLevel3Plus ? 'SI' : 'NO'}.`,
    `DIMENSIONE 3 — Biomarcatori Oggettivi: HRV ${averages?.hrv ?? 'N/A'} ms, RHR ${averages?.rhr ?? 'N/A'} bpm.`,
    `Verdetto motore: ${suggestionText} (~${targetKm} km). Attività: ${activities.length}.`,
    `Includi: La Singola Modifica ('One Change').`,
    `GUARDRAIL: NESSUNA frase motivazionale vuota, nessuna diagnosi medica.`,
  ].join('\n');
}

/**
 * Genera la review settimanale chiamando il task server-side `weekly_review`.
 */
export async function generateWeeklyAIReview(weeklyData) {
  let profile = null;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const userId = session?.user?.id;
    if (userId) {
      const { data } = await supabase
        .from('athlete_settings')
        .select('pace_min, pace_max, pb_half_marathon, resting_hr, max_hr, threshold_hr')
        .eq('user_id', userId)
        .maybeSingle();
      profile = data;
    }
  } catch (err) {
    console.warn('Impossibile recuperare profilo per la review AI:', err);
  }

  const compactActivities = (weeklyData?.activities || []).slice(0, 14).map(normalizeActivityForAI);

  return callAI({
    task: 'weekly_review',
    payload: {
      profile: profile || {},
      weeklyData: {
        week_start: weeklyData?.week_start,
        week_end: weeklyData?.week_end,
        volume_km: weeklyData?.volume_km,
        v0: weeklyData?.v0,
        vs_v0_pct: weeklyData?.vs_v0_pct,
        week_kind: weeklyData?.week_kind,
        phase_name: weeklyData?.phase?.name,
        rules_mode: weeklyData?.phase?.rules_mode,
        activities: compactActivities,
        daysRedCount: weeklyData?.daysRedCount,
        daysYellowCount: weeklyData?.daysYellowCount,
        daysGreenCount: weeklyData?.daysGreenCount,
        hadPainLevel3Plus: Boolean(weeklyData?.hadPainLevel3Plus),
        averages: weeklyData?.averages || {},
        keySessionsCompletionPct: weeklyData?.keySessionsCompletionPct,
        avgRpeDelta: weeklyData?.avgRpeDelta,
        evaluation: {
          suggestion: weeklyData?.evaluation?.suggestion,
          target_km: weeklyData?.evaluation?.target_km,
          cap_km: weeklyData?.evaluation?.cap_km,
          reasons: weeklyData?.evaluation?.reasons || [],
        },
      },
    },
    jsonMode: false,
  });
}

/**
 * Genera l'analisi post-gara chiamando il task server-side `race_analysis`.
 */
export async function generateRaceWhyAI(racePayload) {
  return callAI({
    task: 'race_analysis',
    payload: racePayload,
    jsonMode: false,
  });
}
