import { DEFAULT_PROTOCOL_TEMPLATE_V1 } from './defaultTemplate';
import { getLocalDateStr } from '../dateUtils';

/**
 * Restituisce i giorni di recupero post-gara in base alla distanza
 * 
 * @param {number} distanceM - Distanza in metri
 * @param {object} [template] - Template del protocollo
 * @returns {number} Giorni di recupero (qualità e lunghi disattivati)
 */
export function postRaceRecoveryDays(distanceM, template = DEFAULT_PROTOCOL_TEMPLATE_V1) {
  if (!distanceM || distanceM <= 0) return 3;

  const table = template.recovery_days_by_distance || DEFAULT_PROTOCOL_TEMPLATE_V1.recovery_days_by_distance;
  for (const entry of table) {
    if (distanceM <= entry.max_distance_m) {
      return entry.days;
    }
  }
  return 14;
}

/**
 * Aggiunge o sottrae giorni a una data ISO 'YYYY-MM-DD'
 * @param {string} dateStr 
 * @param {number} days 
 * @returns {string} Nuova data in formato 'YYYY-MM-DD'
 */
export function addDays(dateStr, days) {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().split('T')[0];
}

/**
 * Calcola la differenza in giorni tra due date ISO (dateA - dateB)
 * @param {string} dateA 
 * @param {string} dateB 
 * @returns {number}
 */
export function daysDifference(dateA, dateB) {
  const [y1, m1, d1] = dateA.split('-').map(Number);
  const [y2, m2, d2] = dateB.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t1 - t2) / (1000 * 60 * 60 * 24));
}

/**
 * Deriva automaticamente il tipo di settimana (week_kind) per il calcolo di V0
 * a partire dalla data di inizio settimana e dagli obiettivi dell'atleta.
 * 
 * Valori possibili: 'taper' | 'race' | 'recovery' | 'deload' | 'load'
 * 
 * @param {string} weekStart - Data di inizio settimana (Lunedì) 'YYYY-MM-DD'
 * @param {Array} goals - Array di obiettivi (target e intermediate)
 * @param {object} [template] - Template del protocollo
 * @returns {'taper'|'race'|'recovery'|'deload'|'load'}
 */
export function deriveWeekKind(weekStart, goals = [], template = DEFAULT_PROTOCOL_TEMPLATE_V1) {
  if (!weekStart) return 'load';

  const weekEnd = addDays(weekStart, 6); // Domenica

  // Cerca un goal target attivo con data di gara
  const targetGoal = (goals || []).find(g => g.kind === 'target' && g.status !== 'cancelled' && g.race_date);
  if (!targetGoal) {
    return 'load';
  }

  const raceDate = targetGoal.race_date;
  const recoveryDays = postRaceRecoveryDays(targetGoal.distance_m, template);
  const recoveryEnd = addDays(raceDate, recoveryDays);

  // 1. La settimana contiene il giorno della gara? -> 'race'
  if (raceDate >= weekStart && raceDate <= weekEnd) {
    return 'race';
  }

  // 2. La settimana ricade nel periodo di recupero post-gara? -> 'recovery'
  if (weekStart > raceDate && weekStart <= recoveryEnd) {
    return 'recovery';
  }

  // 3. La settimana ricade nella finestra di taper (ultimi 14 giorni prima della gara)? -> 'taper'
  const taperStart = addDays(raceDate, -14);
  if (weekStart >= taperStart && weekStart < raceDate) {
    return 'taper';
  }

  return 'load';
}

/**
 * Deriva automaticamente le fasi del calendario di periodizzazione a partire dall'obiettivo target
 * 
 * @param {object} goal - Goal target con race_date, distance_m, plan_source
 * @param {object} [template] - Template del protocollo
 * @returns {Array<object>} Array di fasi con { name, start_date, end_date, rules_mode, notes }
 */
export function derivePhases(goal, template = DEFAULT_PROTOCOL_TEMPLATE_V1) {
  if (!goal || !goal.race_date) return [];

  const raceDate = goal.race_date;
  const recoveryDays = postRaceRecoveryDays(goal.distance_m, template);

  // Default rules_mode: se external_pacer -> only_reductions fino alla gara; altrimenti full
  const preRaceRulesMode = goal.plan_source === 'external_pacer' ? 'only_reductions' : 'full';

  const taperStart = addDays(raceDate, -14);
  const preTaperEnd = addDays(taperStart, -1);
  const recoveryStart = addDays(raceDate, 1);
  const recoveryEnd = addDays(raceDate, recoveryDays);
  const buildStart = addDays(recoveryEnd, 1);
  const buildEnd = addDays(buildStart, 28); // 4 settimane di costruzione post-gara

  return [
    {
      name: `Fase Specifica Pre-Gara (${goal.name || 'Gara Target'})`,
      start_date: addDays(raceDate, -56), // 8 settimane prima
      end_date: preTaperEnd,
      rules_mode: preRaceRulesMode,
      notes: goal.plan_source === 'external_pacer'
        ? 'Piano Pacer esterno sovrano: protocollo in modalità solo riduzioni.'
        : 'Fase di carico specifico pre-gara.'
    },
    {
      name: `Fase Taper (${goal.name || 'Gara Target'})`,
      start_date: taperStart,
      end_date: raceDate,
      rules_mode: 'only_reductions',
      notes: 'Finestra di scarico pre-gara. Nessun test né sovraccarico consentito.'
    },
    {
      name: `Fase Recupero Post-Gara (${recoveryDays} giorni)`,
      start_date: recoveryStart,
      end_date: recoveryEnd,
      rules_mode: 'only_reductions',
      notes: 'Rigenerazione attiva: qualità e lunghi disattivati.'
    },
    {
      name: 'Fase Costruzione Successiva',
      start_date: buildStart,
      end_date: buildEnd,
      rules_mode: 'full',
      notes: 'Nuovo blocco di carico invernale / consolidamento: modalità completa con aumenti ammessi.'
    }
  ];
}
