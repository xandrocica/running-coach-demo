/**
 * Template Protocollo v1 per il Modulo "Gare e Obiettivi"
 * Contiene tutti gli offset, le soglie e i giorni di recupero configurabili.
 * Immutabile e versionato.
 */

export const DEFAULT_PROTOCOL_TEMPLATE_V1 = {
  version: 1,
  name: 'Protocollo Standard Road Running v1',
  description: 'Template di protocollo generico per gare su strada (5K, 10K, Mezza Maratona, Maratona).',
  
  // Regole sui passi del protocollo (offset in giorni rispetto al Race Day T)
  steps: [
    {
      step_key: 'feasibility_check',
      name: 'Verifica di Fattibilità',
      type: 'verification',
      offset_days: null, // calcolato alla creazione del goal
      description: 'Valutazione della coerenza del tempo obiettivo con VMA, risultati passati e Riegel.'
    },
    {
      step_key: 'reference_test_30',
      name: 'Test 30\' di Riferimento',
      type: 'test',
      // Finestra: T-12 a T-8 settimane (da -84 a -56 giorni)
      window_start_offset_days: -84,
      window_end_offset_days: -56,
      due_offset_days: -56,
      description: 'Test aerobico sui 30 minuti; sostituisce la seduta di qualità della settimana.'
    },
    {
      step_key: 'intermediate_checkpoint',
      name: 'Checkpoint Intermedio / Gara Intermedia',
      type: 'checkpoint',
      // Finestra: T-8 a T-3 settimane (da -56 a -21 giorni; ultimo giorno consentito: T-21)
      window_start_offset_days: -56,
      window_end_offset_days: -21,
      due_offset_days: -28,
      description: 'Test pre-gara o gara intermedia; vietato nelle ultime 3 settimane (T-21).'
    },
    {
      step_key: 'taper_window',
      name: 'Finestra di Taper (Scarico Pre-Gara)',
      type: 'taper',
      // Finestra: T-14 a T-1 giorni
      window_start_offset_days: -14,
      window_end_offset_days: -1,
      due_offset_days: -14,
      description: 'Scarico pre-gara; week_kind impostato automaticamente su taper. Nessun test ammesso.'
    },
    {
      step_key: 'race_day',
      name: 'Giorno della Gara Obiettivo',
      type: 'event',
      offset_days: 0,
      window_start_offset_days: 0,
      window_end_offset_days: 0,
      due_offset_days: 0,
      description: 'Esecuzione della gara e raccolta dati cronometrici e cardio ufficiali.'
    },
    {
      step_key: 'post_race_recovery',
      name: 'Recupero Post-Gara',
      type: 'recovery',
      window_start_offset_days: 1,
      // window_end calcolata dinamicamente in base alla distanza di gara
      due_offset_days: 1,
      description: 'Rigenerazione attiva: qualità e lunghi disattivati. Monitoraggio continuo segnali S1-S5.'
    },
    {
      step_key: 'race_analysis',
      name: 'Analisi Post-Gara Strutturata (Wizard)',
      type: 'analysis',
      // Finestra: T+3 a T+7 giorni
      window_start_offset_days: 3,
      window_end_offset_days: 7,
      due_offset_days: 7,
      description: 'Procedura guidata in 7 passi per confrontare previsioni, pacing, stato fisiologico e learnings.'
    },
    {
      step_key: 'block_closure',
      name: 'Chiusura Blocco & Prossimo Obiettivo',
      type: 'closure',
      // Finestra: T+7 a T+14 giorni
      window_start_offset_days: 7,
      window_end_offset_days: 14,
      due_offset_days: 14,
      description: 'Aggiornamento dei riferimenti di forma V0 e definizione del blocco successivo.'
    }
  ],

  // Giorni di recupero post-gara in base alla distanza (qualità e lunghi disattivati)
  recovery_days_by_distance: [
    { max_distance_m: 5500, days: 3 },
    { max_distance_m: 10500, days: 7 },
    { max_distance_m: 21500, days: 10 },
    { max_distance_m: 45000, days: 14 }
  ],

  // Parametri di calcolo previsioni e fattibilità
  riegel_exponent_k: 1.06, // T2 = T1 * (D2/D1)^k
  feasibility_weeks_threshold: 8, // Se mancano < 8 settimane, feasibility_check diventa solo informativo
  prediction_error_band_pct: 2.0, // Errore percentuale per classificazione H1 / H2 / H3 (+/- 2%)
  
  // Vincoli di sicurezza
  no_test_window_before_race_days: 14, // Nessun test ammesso negli ultimi 14 giorni prima del target
  intermediate_race_limit: 2, // Limite massimo di 2 gare intermedie per obiettivo target
  intermediate_no_race_before_target_days: 21, // Gara intermedia vietata nelle ultime 3 settimane (T-21)
  intermediate_pre_race_taper_days: 3 // Mini-scarico prima della gara intermedia
};
