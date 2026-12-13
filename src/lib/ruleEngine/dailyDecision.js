import { evaluateS1, evaluateS2, evaluateS3, evaluateS4, evaluateS5 } from './signals';
import { DEFAULT_RULE_CONFIG } from './defaultConfig';

/**
 * Valuta l'intero stato giornaliero dell'atleta e produce la decisione (Semaforo)
 * 
 * @param {Object} input - Dati in ingresso
 * @param {Array} input.dailyLogs - Storico diario rapido (ordinato da più recente)
 * @param {Array} input.wellnessHistory - Storico wellness (ordinato da più recente)
 * @param {Array} input.sessionLogs - Storico sedute (ordinato da più recente)
 * @param {Object} [input.plannedToday] - Seduta pianificata per oggi
 * @param {Object} [input.phase] - Fase attiva (name, rules_mode: 'only_reductions' | 'full')
 * @param {Object} [config] - Configurazione versionata delle regole
 * @returns {Object} Risultato della decisione
 */
export function evaluateDailyDecision(input, config = DEFAULT_RULE_CONFIG) {
  const {
    dailyLogs = [],
    wellnessHistory = [],
    sessionLogs = [],
    plannedToday = null,
    phase = { rules_mode: 'only_reductions', name: 'Fase 1' }
  } = input || {};

  // 1. Valutazione dei 5 segnali
  const s1 = evaluateS1(wellnessHistory, config.s1);
  const s2 = evaluateS2(wellnessHistory, config.s2);
  const s3 = evaluateS3(dailyLogs, config.s3);
  const s4 = evaluateS4(sessionLogs, config.s4);
  const s5 = evaluateS5(dailyLogs, config.s5);

  const signals = { s1, s2, s3, s4, s5 };
  const transparency = [
    s1.transparency,
    s2.transparency,
    s3.transparency,
    s4.transparency,
    s5.transparency
  ].filter(Boolean);

  // Raccolta di tutte le motivazioni (reasons)
  const allReasons = [];
  if (s1.active) allReasons.push(...s1.reasons);
  if (s2.active) allReasons.push(...s2.reasons);
  if (s3.active) allReasons.push(...s3.reasons);
  if (s4.active) allReasons.push(...s4.reasons);
  if (s5.active) allReasons.push(...s5.reasons);

  // Note per segnali sconosciuti per trasparenza
  const unknownNotes = [];
  if (s1.status === 'unknown') unknownNotes.push(...s1.reasons);
  if (s2.status === 'unknown') unknownNotes.push(...s2.reasons);
  if (s3.status === 'unknown') unknownNotes.push(...s3.reasons);
  if (s4.status === 'unknown') unknownNotes.push(...s4.reasons);

  let suggested_color = 'green';
  let suggested_action = 'Piano invariato. Luce verde per la seduta programmata.';
  let warmup_check_required = false;

  const isOnlyReductions = phase?.rules_mode === 'only_reductions';

  // -------------------------------------------------------------------------
  // GERARCHIA DELLE DECISIONI
  // -------------------------------------------------------------------------

  // 1. OVERRIDE S5 — DOLORE (Prevale su qualsiasi altro segnale)
  if (s5.active) {
    if (s5.severity === 'stop') {
      suggested_color = 'stop_pain';
      suggested_action = 'STOP ASSOLUTO: Interrompere la corsa e consultare un professionista medico o fisioterapista.';
    } else {
      suggested_color = 'override_pain';
      suggested_action = 'OVERRIDE DOLORE: Togliere sedute di qualità e lunghi finché il dolore non torna <= 2/10. Ammesso solo riposo o corsetta facile blanda se non altera la biomeccanica.';
    }
    return {
      suggested_color,
      suggested_action,
      reasons: allReasons,
      unknown_notes: unknownNotes,
      signals,
      transparency,
      warmup_check_required: false,
      rule_version: config.version,
      phase_mode: phase?.rules_mode || 'full',
      planned_session: plannedToday
    };
  }

  // 2. SEGNALE S4 — RISPOSTA ALL'ALLENAMENTO (anche da solo o con altri segnali)
  if (s4.active) {
    suggested_color = 'red';
    if (isOnlyReductions) {
      suggested_action = 'ALLERTA FATICA: 1-2 giorni facili o riposo totale. Semplificare la prossima seduta chiave prevista (ridurre il volume delle ripetute mantenendo la struttura).';
    } else {
      suggested_action = 'ALLERTA FATICA: 1-2 giorni facili o riposo. Rimodulare il volume settimanale di -20% / -30%.';
    }
    return {
      suggested_color,
      suggested_action,
      reasons: allReasons,
      unknown_notes: unknownNotes,
      signals,
      transparency,
      warmup_check_required: false,
      rule_version: config.version,
      phase_mode: phase?.rules_mode || 'full',
      planned_session: plannedToday
    };
  }

  // 3. SEGNALE S3 DA SOLO, OPPURE S1+S2+S3 INSIEME (SENZA S4)
  const isS3Only = s3.active && !s1.active && !s2.active;
  const isBiomarkersPlusS3 = (s1.active || s2.active) && s3.active;

  if (isS3Only || isBiomarkersPlusS3) {
    suggested_color = 'yellow';
    suggested_action = 'ATTENZIONE: Piano invariato per 24-48h. La seduta di qualità si esegue solo se il riscaldamento è normale (rapporto passo/FC e RPE regolari); in caso contrario convertirla in corsa facile di rigenerazione.';
    warmup_check_required = true;
    return {
      suggested_color,
      suggested_action,
      reasons: allReasons,
      unknown_notes: unknownNotes,
      signals,
      transparency,
      warmup_check_required,
      rule_version: config.version,
      phase_mode: phase?.rules_mode || 'full',
      planned_session: plannedToday
    };
  }

  // 4. SOLO S1 E/O S2 ATTIVI (SENZA S3, SENZA S4, SENZA S5)
  if (s1.active || s2.active) {
    suggested_color = 'green';
    suggested_action = 'VERDE ANNOTATO: Piano invariato. Biomarcatori fuori range registrati: eseguire un controllo scrupoloso durante i primi 10-15 minuti di riscaldamento.';
    warmup_check_required = true;
    return {
      suggested_color,
      suggested_action,
      reasons: allReasons,
      unknown_notes: unknownNotes,
      signals,
      transparency,
      warmup_check_required,
      rule_version: config.version,
      phase_mode: phase?.rules_mode || 'full',
      planned_session: plannedToday
    };
  }

  // 5. NESSUN SEGNALE ATTIVO -> VERDE PIENO
  return {
    suggested_color: 'green',
    suggested_action: 'VERDE PIENO: Condizione ottimale. Piano confermato senza modifiche.',
    reasons: allReasons.length > 0 ? allReasons : ['Nessun segnale di affaticamento o allarme rilevato.'],
    unknown_notes: unknownNotes,
    signals,
    transparency,
    warmup_check_required: false,
    rule_version: config.version,
    phase_mode: phase?.rules_mode || 'full',
    planned_session: plannedToday
  };
}
