/**
 * Configurazione iniziale del Motore di Regole (Versione 1)
 * Tutte le soglie sono esterne al codice per consentire il versionamento trasparente.
 */
export const DEFAULT_RULE_CONFIG = {
  version: 1,
  s1: {
    mode: "label_or_computed", // 'label', 'computed', 'label_or_computed'
    consecutive_nights: 3,
    baseline_nights: 28,
    k_sd: 1.0
  },
  s2: {
    delta_bpm: 5,
    baseline_days: 28,
    consecutive_days: 2
  },
  s3: {
    threshold: 2, // Scala 1-5, <= 2 è considerato basso/negativo
    min_items: 2, // Almeno 2 tra le voci monitorate
    consecutive_days: 2,
    items: ["sleep_q", "legs", "energy"]
  },
  s4: {
    rpe_delta: 2, // RPE >= atteso + 2
    consecutive_sessions: 2,
    expected_window: 6, // Mediana delle ultime N sedute dello stesso tipo
    key_session_not_completed_for_fatigue: true
  },
  s5: {
    pain_level: 3, // Livello di dolore per trigger override
    consecutive_days: 2,
    stop_level: 5, // Livello per stop assoluto
    alters_gait_triggers: true // Se true, dolore che altera la meccanica scatena l'override anche al giorno 1
  },
  daily: {
    reduction_pct_range: [20, 30]
  },
  weekly: {
    stable_weeks_required: 2,
    key_sessions_completed_min: 0.9,
    rpe_tolerance: 1,
    increase_range_pct: [0, 10],
    increase_default_pct: {
      sufficient: 0,
      build: 5
    },
    cumulative_cap_vs_v0: 1.15,
    deload_default_pct: [20, 30],
    v0_weeks: 4,
    v0_exclude_kinds: ["taper", "recovery", "race"]
  },
  recalibration_dates: ["2026-11-01", "2026-11-29"]
};
