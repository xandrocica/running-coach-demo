/**
 * Realistic, date-relative mock dataset for the Running Coach Demo.
 * Dates are computed relative to today so the demo always shows a live microcycle.
 */

export const DEMO_USER = {
  id: 'demo-athlete-001',
  email: 'demo.runner@example.com',
  user_metadata: {
    full_name: 'Alex Runner',
  },
};

function isoDaysAgo(daysAgo) {
  const d = new Date();
  d.setHours(8, 0, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

function isoDateTimeDaysAgo(daysAgo, hour = 7, minute = 30) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function isoDaysFromNow(days) {
  const d = new Date();
  d.setHours(8, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function getCurrentMondayIso() {
  const d = new Date();
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  d.setHours(8, 0, 0, 0);
  return d.toISOString().slice(0, 10);
}

export function createInitialDemoDb() {
  const mondayIso = getCurrentMondayIso();
  const planId = 'demo-plan-001';
  const goalId = 'demo-goal-001';
  const phaseId = 'demo-phase-001';

  const athleteSettings = {
    id: 'demo-settings-001',
    user_id: DEMO_USER.id,
    full_name: 'Alex Runner',
    age: 34,
    sex: 'M',
    weight_kg: 70,
    height_cm: 177,
    resting_hr: 48,
    max_hr: 188,
    lthr: 171,
    threshold_pace_s_km: 255, // 4:15 /km
    pb_10k_seconds: 2540, // 42:20
    pb_half_seconds: 5640, // 1:34:00
    weekly_km_target: 48,
    days_per_week: 4,
    experience_level: 'intermediate',
    onboarding_completed: true,
    strava_connected: false,
    intervals_connected: false,
    demo_mode: true,
    updated_at: new Date().toISOString(),
  };

  const userProfile = {
    id: 'demo-profile-001',
    user_id: DEMO_USER.id,
    full_name: 'Alex Runner',
    resting_hr: 48,
    max_hr: 188,
    lthr: 171,
    threshold_pace_s_km: 255,
    weekly_km_target: 48,
    onboarding_completed: true,
  };

  const goals = [
    {
      id: goalId,
      user_id: DEMO_USER.id,
      title: 'Mezza Maratona Primavera',
      distance_km: 21.097,
      race_type: 'half_marathon',
      target_date: isoDaysFromNow(56),
      target_time_seconds: 5520, // 1:32:00
      priority: 'A',
      status: 'active',
      created_at: isoDateTimeDaysAgo(28),
    },
  ];

  const trainingPhases = [
    {
      id: phaseId,
      user_id: DEMO_USER.id,
      goal_id: goalId,
      name: 'Costruzione Specifica Mezza',
      phase_type: 'build',
      start_date: isoDaysAgo(21),
      end_date: isoDaysFromNow(35),
      target_weekly_km: 48,
      status: 'active',
      created_at: isoDateTimeDaysAgo(21),
    },
  ];

  const trainingPlans = [
    {
      id: planId,
      user_id: DEMO_USER.id,
      goal_id: goalId,
      phase_id: phaseId,
      name: 'Microciclo Corrente (4 sedute)',
      week_start: mondayIso,
      target_km: 48,
      status: 'active',
      plan_type: 'race_build',
      created_at: isoDateTimeDaysAgo(7),
    },
  ];

  const addDaysToIso = (baseIso, offset) => {
    const d = new Date(`${baseIso}T08:00:00`);
    d.setDate(d.getDate() + offset);
    return d.toISOString().slice(0, 10);
  };

  const plannedSessions = [
    {
      id: 'demo-sess-1',
      user_id: DEMO_USER.id,
      plan_id: planId,
      date: addDaysToIso(mondayIso, 0),
      day_of_week: 1,
      title: 'Corsa Facile Aerobica',
      workout_type: 'easy',
      target_distance_km: 9,
      target_duration_min: 48,
      target_pace_min_s: 315,
      target_pace_max_s: 335,
      description: 'Z2 controllata, cadenza fluida e respirazione nasale.',
      status: 'completed',
    },
    {
      id: 'demo-sess-2',
      user_id: DEMO_USER.id,
      plan_id: planId,
      date: addDaysToIso(mondayIso, 2),
      day_of_week: 3,
      title: 'Soglia 3x2000m (rec. 90" jog)',
      workout_type: 'threshold',
      target_distance_km: 12,
      target_duration_min: 58,
      target_pace_min_s: 250,
      target_pace_max_s: 260,
      description: '2km riscaldamento + 3x2000m @ passo soglia (4:10-4:20/km) + 2km defaticamento.',
      status: 'completed',
    },
    {
      id: 'demo-sess-3',
      user_id: DEMO_USER.id,
      plan_id: planId,
      date: addDaysToIso(mondayIso, 4),
      day_of_week: 5,
      title: 'Fondo Lento + Allunghi',
      workout_type: 'easy',
      target_distance_km: 10,
      target_duration_min: 54,
      target_pace_min_s: 315,
      target_pace_max_s: 330,
      description: 'Corsa facile con 5x100m allunghi finali brillanti.',
      status: 'planned',
    },
    {
      id: 'demo-sess-4',
      user_id: DEMO_USER.id,
      plan_id: planId,
      date: addDaysToIso(mondayIso, 6),
      day_of_week: 0,
      title: 'Lungo Progressivo 17 km',
      workout_type: 'long',
      target_distance_km: 17,
      target_duration_min: 88,
      target_pace_min_s: 285,
      target_pace_max_s: 320,
      description: 'Primi 12km in Z2 rilassata, ultimi 5km in progressione verso passo mezza.',
      status: 'planned',
    },
  ];

  // 14 realistic activities across the last 28 days
  const rawActivities = [
    { daysAgo: 1, name: 'Soglia 3x2000m', dist: 12.1, dur: 3420, hr: 164, maxHr: 179, elev: 45, type: 'threshold', rpe: 7 },
    { daysAgo: 3, name: 'Corsa Facile Mattutina', dist: 9.2, dur: 2940, hr: 141, maxHr: 152, elev: 32, type: 'easy', rpe: 4 },
    { daysAgo: 5, name: 'Lungo Collinare', dist: 16.4, dur: 5180, hr: 151, maxHr: 168, elev: 165, type: 'long', rpe: 6 },
    { daysAgo: 7, name: 'Recupero Attivo', dist: 7.5, dur: 2490, hr: 136, maxHr: 146, elev: 20, type: 'recovery', rpe: 3 },
    { daysAgo: 9, name: 'Tempo Run 6km', dist: 11.4, dur: 3210, hr: 162, maxHr: 176, elev: 38, type: 'threshold', rpe: 7 },
    { daysAgo: 11, name: 'Aerobico Z2', dist: 10.0, dur: 3180, hr: 142, maxHr: 154, elev: 40, type: 'easy', rpe: 4 },
    { daysAgo: 13, name: 'Lungo Strutturato', dist: 15.2, dur: 4790, hr: 149, maxHr: 165, elev: 95, type: 'long', rpe: 6 },
    { daysAgo: 15, name: 'Variazioni 8x400m', dist: 10.5, dur: 2980, hr: 159, maxHr: 181, elev: 28, type: 'intervals', rpe: 8 },
    { daysAgo: 17, name: 'Corsa Facile + Allunghi', dist: 8.8, dur: 2790, hr: 140, maxHr: 155, elev: 25, type: 'easy', rpe: 4 },
    { daysAgo: 20, name: 'Lungo Base 14km', dist: 14.1, dur: 4480, hr: 147, maxHr: 161, elev: 75, type: 'long', rpe: 5 },
    { daysAgo: 22, name: 'Fartlek 1-2-3-2-1', dist: 10.8, dur: 3120, hr: 158, maxHr: 177, elev: 42, type: 'threshold', rpe: 7 },
    { daysAgo: 24, name: 'Corsa Facile Z2', dist: 8.5, dur: 2720, hr: 139, maxHr: 150, elev: 30, type: 'easy', rpe: 4 },
    { daysAgo: 27, name: 'Lungo Domenicale', dist: 13.5, dur: 4320, hr: 146, maxHr: 160, elev: 85, type: 'long', rpe: 5 },
  ];

  const activities = rawActivities.map((a, idx) => {
    const startDate = isoDateTimeDaysAgo(a.daysAgo, 7, 15);
    const distMeters = Math.round(a.dist * 1000);
    const avgSpeed = distMeters / a.dur;
    return {
      id: `demo-act-${idx + 1}`,
      user_id: DEMO_USER.id,
      strava_id: 900000 + idx,
      source: 'demo',
      name: a.name,
      type: 'Run',
      sport_type: 'Run',
      workout_type: a.type,
      start_date: startDate,
      start_date_local: startDate,
      distance: distMeters,
      distance_km: a.dist,
      moving_time: a.dur,
      elapsed_time: a.dur + 45,
      average_speed: Number(avgSpeed.toFixed(3)),
      average_heartrate: a.hr,
      max_heartrate: a.maxHr,
      total_elevation_gain: a.elev,
      average_cadence: 88,
      rpe: a.rpe,
      suffer_score: Math.round((a.dur / 60) * (a.hr / 100)),
      created_at: startDate,
    };
  });

  // 14 days of morning check-ins / daily logs
  const dailyLog = Array.from({ length: 14 }, (_, i) => {
    const date = isoDaysAgo(i);
    return {
      id: `demo-log-${i}`,
      user_id: DEMO_USER.id,
      date,
      sleep_hours: i % 4 === 0 ? 6.5 : 7.4,
      sleep_quality: i % 4 === 0 ? 3 : 4,
      resting_hr: 47 + (i % 3),
      hrv: 64 + ((i * 3) % 12),
      fatigue: i % 5 === 0 ? 3 : 2,
      soreness: i === 1 ? 3 : 2,
      pain_level: 0,
      stress: 2,
      mood: 4,
      readiness_score: i % 5 === 0 ? 74 : 86,
      notes: i === 0 ? 'Gambe reattive dopo il recupero di ieri.' : null,
      created_at: isoDateTimeDaysAgo(i, 7, 0),
    };
  });

  // Sentinel calibration tests
  const tests = [
    {
      id: 'demo-test-1',
      user_id: DEMO_USER.id,
      test_type: 'test_30_min',
      date: isoDaysAgo(25),
      distance_km: 7.05,
      duration_seconds: 1800,
      avg_pace_s_km: 255,
      avg_hr: 171,
      notes: 'Test 30 minuti su percorso pianeggiante — ottima tenuta aerobica.',
      created_at: isoDateTimeDaysAgo(25),
    },
    {
      id: 'demo-test-2',
      user_id: DEMO_USER.id,
      test_type: 'sentinel_a',
      date: isoDaysAgo(10),
      distance_km: 6.0,
      duration_seconds: 1740,
      avg_pace_s_km: 290,
      avg_hr: 148,
      notes: 'Sentinella A: decoupling cardiaco 2.1% (eccellente efficienza).',
      created_at: isoDateTimeDaysAgo(10),
    },
  ];

  const decisions = [
    {
      id: 'demo-dec-1',
      user_id: DEMO_USER.id,
      date: isoDaysAgo(1),
      status: 'GREEN',
      recommended_action: 'WORKOUT_AS_PLANNED',
      reason: 'HRV stabile (+4% vs baseline), zero dolore muscolare, carico acuto/cronico 1.08.',
      created_at: isoDateTimeDaysAgo(1, 7, 5),
    },
    {
      id: 'demo-dec-2',
      user_id: DEMO_USER.id,
      date: isoDaysAgo(0),
      status: 'GREEN',
      recommended_action: 'EASY_OR_REST',
      reason: 'Giorno di recupero post-soglia: mantieni corsa rigenerante o riposo attivo.',
      created_at: isoDateTimeDaysAgo(0, 7, 5),
    },
  ];

  return {
    athlete_settings: [athleteSettings],
    user_profile: [userProfile],
    goals,
    training_phases: trainingPhases,
    training_plans: trainingPlans,
    planned_sessions: plannedSessions,
    activities,
    strava_activities: activities,
    daily_log: dailyLog,
    tests,
    decisions,
    ai_feedback: [],
    notifications: [],
    shoes: [],
  };
}
