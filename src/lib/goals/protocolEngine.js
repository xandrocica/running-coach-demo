import { DEFAULT_PROTOCOL_TEMPLATE_V1 } from './defaultTemplate';
import { addDays, daysDifference, postRaceRecoveryDays } from './derivations';

/**
 * Verifica se un singolo passo del protocollo è applicabile data la data odierna e la data gara
 * 
 * Regole da specifica:
 * - Se cade nel passato -> 'not_applicable' (troppo tardi per iniziare).
 * - Se mancano < 14 giorni alla gara, nessun test è consentito.
 * - Per feasibility_check: se mancano < 8 settimane (56 giorni), diventa solo informativo.
 * 
 * @param {object} stepTemplate - Definizione del passo nel template
 * @param {object} goal - Goal di riferimento (con race_date, distance_m)
 * @param {string} todayStr - Data di riferimento YYYY-MM-DD
 * @param {object} [template] - Template del protocollo
 * @returns {{ applicable: boolean, reason?: string, isInformativeOnly?: boolean }}
 */
export function isStepApplicable(stepTemplate, goal, todayStr, template = DEFAULT_PROTOCOL_TEMPLATE_V1) {
  if (!goal || !goal.race_date) {
    return { applicable: false, reason: 'Nessuna data di gara fissata per l\'obiettivo.' };
  }

  const raceDate = goal.race_date;
  const daysToRace = daysDifference(raceDate, todayStr);

  if (stepTemplate.step_key === 'feasibility_check') {
    const thresholdWeeks = template.feasibility_weeks_threshold || 8;
    const thresholdDays = thresholdWeeks * 7;
    const isInformativeOnly = daysToRace < thresholdDays;
    return {
      applicable: true,
      isInformativeOnly,
      reason: isInformativeOnly
        ? `Mancano meno di ${thresholdWeeks} settimane alla gara: verifica puramente informativa, non altera il piano.`
        : 'Verifica di fattibilità completa prima del blocco di carico.'
    };
  }

  if (stepTemplate.step_key === 'reference_test_30') {
    if (daysToRace <= (template.no_test_window_before_race_days || 14)) {
      return {
        applicable: false,
        reason: 'Vietato: nessun test massimale consentito nelle ultime 2 settimane prima della gara.'
      };
    }
    const windowEnd = addDays(raceDate, stepTemplate.window_end_offset_days);
    if (todayStr > windowEnd) {
      return {
        applicable: false,
        reason: `Finestra superata: il test 30' di riferimento andava svolto entro T-8 settimane (${windowEnd}).`
      };
    }
  }

  if (stepTemplate.step_key === 'intermediate_checkpoint') {
    if (daysToRace < (template.intermediate_no_race_before_target_days || 21)) {
      return {
        applicable: false,
        reason: 'Vietato: gare intermedie e checkpoint non ammessi nelle ultime 3 settimane prima della gara target.'
      };
    }
    const windowEnd = addDays(raceDate, stepTemplate.window_end_offset_days);
    if (todayStr > windowEnd) {
      return {
        applicable: false,
        reason: `Finestra superata: checkpoint o gara intermedia consentiti solo entro T-21 giorni (${windowEnd}).`
      };
    }
  }

  return { applicable: true };
}

/**
 * Genera l'istanza dei passi del protocollo per uno specifico obiettivo
 * 
 * @param {object} goal - Goal con id, race_date, distance_m, feasibility_visibility
 * @param {object} [template] - Template del protocollo versionato
 * @param {string} todayStr - Data di calcolo YYYY-MM-DD
 * @returns {Array<object>} Array di passi del protocollo con scadenze, finestre e stato
 */
export function generateGoalSteps(goal, template = DEFAULT_PROTOCOL_TEMPLATE_V1, todayStr) {
  if (!goal || !goal.race_date) return [];

  const raceDate = goal.race_date;
  const stepsDef = template.steps || DEFAULT_PROTOCOL_TEMPLATE_V1.steps;
  const recoveryDays = postRaceRecoveryDays(goal.distance_m, template);

  return stepsDef.map(def => {
    let windowStart;
    let windowEnd;
    let dueDate;

    if (def.step_key === 'feasibility_check') {
      windowStart = todayStr;
      windowEnd = todayStr;
      dueDate = todayStr;
    } else if (def.step_key === 'post_race_recovery') {
      windowStart = addDays(raceDate, def.window_start_offset_days);
      windowEnd = addDays(raceDate, recoveryDays);
      dueDate = windowStart;
    } else {
      windowStart = addDays(raceDate, def.window_start_offset_days ?? 0);
      windowEnd = addDays(raceDate, def.window_end_offset_days ?? 0);
      dueDate = addDays(raceDate, def.due_offset_days ?? 0);
    }

    const appCheck = isStepApplicable(def, goal, todayStr, template);

    let status = 'pending';
    let userNote = null;

    if (!appCheck.applicable) {
      status = 'not_applicable';
      userNote = appCheck.reason;
    }

    return {
      goal_id: goal.id,
      step_key: def.step_key,
      name: def.name,
      type: def.type,
      description: def.description,
      due_date: dueDate,
      window_start: windowStart,
      window_end: windowEnd,
      status,
      user_note: userNote,
      is_informative_only: Boolean(appCheck.isInformativeOnly)
    };
  });
}

/**
 * Determina quali passi del protocollo sono attivi per una specifica data
 * (es. per il banner contestuale in "Oggi")
 * 
 * @param {string} dateStr - Data di riferimento YYYY-MM-DD
 * @param {Array} goals - Array di obiettivi
 * @param {Array} steps - Array di passi istanziati
 * @returns {Array<object>} Passi attivi oggi
 */
export function getActiveSteps(dateStr, goals = [], steps = []) {
  if (!dateStr || !steps || steps.length === 0) return [];

  return steps.filter(step => {
    // Il passo deve essere pending o in finestra
    if (step.status === 'done' || step.status === 'skipped' || step.status === 'not_applicable') {
      return false;
    }
    return dateStr >= step.window_start && dateStr <= step.window_end;
  }).map(step => {
    const parentGoal = goals.find(g => g.id === step.goal_id);
    const daysToRace = parentGoal?.race_date ? daysDifference(parentGoal.race_date, dateStr) : null;
    return {
      ...step,
      goal_name: parentGoal?.name || 'Obiettivo',
      race_date: parentGoal?.race_date,
      days_to_race: daysToRace
    };
  });
}
