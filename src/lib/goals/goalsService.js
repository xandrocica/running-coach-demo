import { supabase } from '../supabase';
import { getCachedAuthUser } from '../authHelper';
import { getLocalDateStr } from '../dateUtils';
import {
  DEFAULT_PROTOCOL_TEMPLATE_V1,
  generateGoalSteps,
  getActiveSteps,
  derivePhases,
  deriveWeekKind,
  feasibilityCheck,
  classifyPrediction,
  calculatePredictionErrorPct,
  equivalentTime,
  postRaceRecoveryDays
} from './index';

/**
 * Recupera l'elenco di tutti gli obiettivi dell'atleta
 * @returns {Promise<Array<object>>}
 */
export async function getGoals() {
  const user = await getCachedAuthUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from('goals')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Errore getGoals:', error);
    return [];
  }
  return data || [];
}

/**
 * Recupera l'obiettivo target primario attivo (massimo 1 alla volta per specifiche)
 * @returns {Promise<object|null>}
 */
export async function getActiveTargetGoal() {
  const user = await getCachedAuthUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from('goals')
    .select('*')
    .eq('user_id', user.id)
    .eq('kind', 'target')
    .in('status', ['planned', 'in_progress'])
    .order('race_date', { ascending: true })
    .maybeSingle();

  if (error) {
    console.warn('Errore getActiveTargetGoal:', error);
    return null;
  }
  return data;
}

/**
 * Recupera le gare intermedie collegate all'obiettivo target attivo (max 2)
 * @param {string} targetGoalId 
 * @returns {Promise<Array<object>>}
 */
export async function getIntermediateGoals(targetGoalId) {
  if (!targetGoalId) return [];

  const { data, error } = await supabase
    .from('goals')
    .select('*')
    .eq('parent_goal_id', targetGoalId)
    .eq('kind', 'intermediate')
    .order('race_date', { ascending: true })
    .limit(2);

  if (error) {
    console.warn('Errore getIntermediateGoals:', error);
    return [];
  }
  return data || [];
}

/**
 * Salva o aggiorna un obiettivo e rigenera i suoi passi di protocollo e fasi
 * @param {object} goalData 
 * @returns {Promise<object>}
 */
export async function saveGoal(goalData) {
  const user = await getCachedAuthUser();
  if (!user) throw new Error('Utente non autenticato');

  // Controllo vincolo: massimo 1 goal target attivo
  if (goalData.kind === 'target' && (!goalData.id || goalData.status === 'planned' || goalData.status === 'in_progress')) {
    const existingTarget = await getActiveTargetGoal();
    if (existingTarget && existingTarget.id !== goalData.id) {
      throw new Error(`È già presente un obiettivo principale attivo (${existingTarget.name}). Completa o archivia quello prima di impostarne un altro.`);
    }
  }

  // Controllo vincolo: massimo 2 gare intermedie per obiettivo target
  if (goalData.kind === 'intermediate') {
    if (!goalData.parent_goal_id) {
      throw new Error('Una gara intermedia deve essere collegata a un obiettivo target principale.');
    }
    const existingIntermediates = await getIntermediateGoals(goalData.parent_goal_id);
    const otherIntermediates = existingIntermediates.filter(g => g.id !== goalData.id);
    if (otherIntermediates.length >= 2) {
      throw new Error('Limite raggiunto: puoi inserire al massimo 2 gare intermedie per la gara obiettivo.');
    }
  }

  const payload = {
    user_id: user.id,
    name: goalData.name,
    kind: goalData.kind,
    parent_goal_id: goalData.parent_goal_id || null,
    race_date: goalData.race_date || null,
    distance_m: goalData.distance_m ? Number(goalData.distance_m) : 0,
    target_time_s: goalData.target_time_s ? Number(goalData.target_time_s) : null,
    priority: goalData.priority || 'B',
    plan_source: goalData.plan_source || 'manual',
    status: goalData.status || 'planned',
    feasibility_visibility: goalData.feasibility_visibility || 'visible',
    notes: goalData.notes || null,
    updated_at: new Date().toISOString()
  };

  let savedGoal;
  if (goalData.id) {
    const { data, error } = await supabase
      .from('goals')
      .update(payload)
      .eq('id', goalData.id)
      .eq('user_id', user.id)
      .select()
      .single();
    if (error) throw error;
    savedGoal = data;
  } else {
    const { data, error } = await supabase
      .from('goals')
      .insert(payload)
      .select()
      .single();
    if (error) throw error;
    savedGoal = data;
  }

  // Se è un goal target con data, genera e aggiorna automaticamente passi e fasi
  if (savedGoal.kind === 'target' && savedGoal.race_date) {
    await syncGoalProtocolAndPhases(savedGoal, user.id);
  }

  return savedGoal;
}

/**
 * Rigenera i passi del protocollo (goal_steps) e le fasi del calendario (phases) per un goal
 * @param {object} goal 
 * @param {string} userId 
 */
export async function syncGoalProtocolAndPhases(goal, userId) {
  const todayStr = getLocalDateStr();

  // 1. Rigenera passi del protocollo
  const generatedSteps = generateGoalSteps(goal, DEFAULT_PROTOCOL_TEMPLATE_V1, todayStr);

  // Cancella passi esistenti pending/not_applicable per questo goal per aggiornare date
  await supabase
    .from('goal_steps')
    .delete()
    .eq('goal_id', goal.id)
    .in('status', ['pending', 'not_applicable']);

  if (generatedSteps.length > 0) {
    const rowsToInsert = generatedSteps.map(s => ({
      user_id: userId,
      goal_id: goal.id,
      step_key: s.step_key,
      due_date: s.due_date,
      window_start: s.window_start,
      window_end: s.window_end,
      status: s.status,
      user_note: s.user_note
    }));

    await supabase.from('goal_steps').insert(rowsToInsert);
  }

  // 2. Rigenera fasi di periodizzazione collegate
  const newPhases = derivePhases(goal, DEFAULT_PROTOCOL_TEMPLATE_V1);
  if (newPhases.length > 0) {
    // Rimuove fasi precedenti collegate al goal
    await supabase.from('phases').delete().eq('goal_id', goal.id);

    const phasesToInsert = newPhases.map(p => ({
      user_id: userId,
      goal_id: goal.id,
      name: p.name,
      start_date: p.start_date,
      end_date: p.end_date,
      rules_mode: p.rules_mode,
      notes: p.notes
    }));

    await supabase.from('phases').insert(phasesToInsert);
  }
}

/**
 * Recupera i passi del protocollo per un goal
 * @param {string} goalId 
 * @returns {Promise<Array<object>>}
 */
export async function getGoalSteps(goalId) {
  if (!goalId) return [];

  const { data, error } = await supabase
    .from('goal_steps')
    .select('*')
    .eq('goal_id', goalId)
    .order('window_start', { ascending: true });

  if (error) {
    console.warn('Errore getGoalSteps:', error);
    return [];
  }
  return data || [];
}

/**
 * Aggiorna lo stato di un passo (eseguito, rinviato, saltato) con eventuale nota
 */
export async function updateGoalStepStatus(stepId, status, userNote = null, linkedEntityId = null) {
  const user = await getCachedAuthUser();
  if (!user) throw new Error('Utente non autenticato');

  const { data, error } = await supabase
    .from('goal_steps')
    .update({
      status,
      user_note: userNote,
      completed_at: status === 'done' ? new Date().toISOString() : null,
      linked_entity_id: linkedEntityId
    })
    .eq('id', stepId)
    .eq('user_id', user.id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Inizializza i dati di seed richiesti da specifica se non ancora presenti
 */
export async function ensureInitialGoalsSeed(userId) {
  if (!userId) return;

  try {
    const { data: existingGoals } = await supabase
      .from('goals')
      .select('id')
      .eq('user_id', userId)
      .limit(1);

    if (existingGoals && existingGoals.length > 0) {
      return; // Seed già presente
    }

    // 1. Goal Target principale (10K 22 novembre 2026, 47:45)
    const { data: targetGoal, error: targetError } = await supabase
      .from('goals')
      .insert({
        user_id: userId,
        name: 'Gara 10K (Obiettivo Autunno)',
        kind: 'target',
        race_date: '2026-11-22',
        distance_m: 10000,
        target_time_s: 2865, // 47:45
        priority: 'A',
        plan_source: 'external_pacer',
        status: 'planned',
        feasibility_visibility: 'hidden_until_after_race',
        notes: 'Gara obiettivo principale. Piano Kiprun Pacer sovrano.'
      })
      .select()
      .single();

    if (targetError) {
      console.warn('Avviso inserimento targetGoal seed:', targetError.message);
      return;
    }

    // 2. Gara Intermedia: Deejay Ten 2026-10-04 (10,12 km, 53:51)
    const { data: intermediateGoal } = await supabase
      .from('goals')
      .insert({
        user_id: userId,
        name: 'Deejay Ten Milano (Gara Intermedia)',
        kind: 'intermediate',
        parent_goal_id: targetGoal.id,
        race_date: '2026-10-04',
        distance_m: 10120,
        target_time_s: 3231, // 53:51
        priority: 'B',
        plan_source: 'manual',
        status: 'completed',
        notes: 'Test di ritmo e riferimento di partenza.'
      })
      .select()
      .single();

    // Registra anche il risultato ufficiale della Deejay Ten in race_results
    await supabase.from('race_results').insert({
      user_id: userId,
      goal_id: intermediateGoal?.id || null,
      date: '2026-10-04',
      distance_m: 10120,
      official_time_s: 3231,
      rpe: 8,
      notes: 'Deejay Ten Milano (Riferimento passato)'
    });

    // 3. Due Goal "Idea" per il 2027
    await supabase.from('goals').insert([
      {
        user_id: userId,
        name: 'Obiettivo 10K Sub-45:00',
        kind: 'idea',
        distance_m: 10000,
        target_time_s: 2700, // 45:00
        priority: 'B',
        status: 'planned',
        notes: 'Idea per primavera 2027.'
      },
      {
        user_id: userId,
        name: 'Mezza Maratona (1:40 - 1:45)',
        kind: 'idea',
        distance_m: 21097,
        target_time_s: 6150, // 1:42:30 media
        priority: 'B',
        status: 'planned',
        notes: 'Idea autunno 2027.'
      }
    ]);

    // Genera i passi del protocollo per il target goal
    await syncGoalProtocolAndPhases(targetGoal, userId);

  } catch (err) {
    console.warn('Avviso: inizializzazione seed goals non riuscita (tabelle forse non ancora migrate):', err.message);
  }
}

/**
 * Salva il risultato di una gara in race_results
 * @param {object} resultData 
 * @returns {Promise<object>}
 */
export async function saveRaceResult(resultData) {
  const user = await getCachedAuthUser();
  if (!user) throw new Error('Utente non autenticato');

  const { data, error } = await supabase
    .from('race_results')
    .insert({
      user_id: user.id,
      goal_id: resultData.goal_id || null,
      date: resultData.date,
      distance_m: Number(resultData.distance_m),
      official_time_s: Number(resultData.official_time_s),
      activity_id: resultData.activity_id || null,
      splits_json: resultData.splits_json || [],
      conditions_json: resultData.conditions_json || {},
      rpe: resultData.rpe ? Number(resultData.rpe) : null,
      notes: resultData.notes || null
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Salva l'analisi post-gara in race_analysis e aggiorna lo stato del goal a 'completed'
 * @param {object} analysisData 
 * @returns {Promise<object>}
 */
export async function saveRaceAnalysis(analysisData) {
  const user = await getCachedAuthUser();
  if (!user) throw new Error('Utente non autenticato');

  const { data, error } = await supabase
    .from('race_analysis')
    .insert({
      user_id: user.id,
      goal_id: analysisData.goal_id,
      race_result_id: analysisData.race_result_id || null,
      predictions_json: analysisData.predictions_json || {},
      errors_json: analysisData.errors_json || {},
      hypothesis: analysisData.hypothesis || 'H2',
      pre_race_state_json: analysisData.pre_race_state_json || {},
      pacing_json: analysisData.pacing_json || {},
      learnings: analysisData.learnings || '',
      next_actions_json: analysisData.next_actions_json || {}
    })
    .select()
    .single();

  if (error) throw error;

  // Se l'analisi è completata, archivia il goal target impostando status = 'completed'
  if (analysisData.goal_id) {
    try {
      await supabase
        .from('goals')
        .update({ status: 'completed', updated_at: new Date().toISOString() })
        .eq('id', analysisData.goal_id)
        .eq('user_id', user.id);
    } catch (gErr) {
      console.warn('Avviso aggiornamento status goal:', gErr);
    }
  }

  return data;
}

/**
 * Recupera l'analisi post-gara per un goal
 * @param {string} goalId 
 * @returns {Promise<object|null>}
 */
export async function getRaceAnalysis(goalId) {
  if (!goalId) return null;

  const { data, error } = await supabase
    .from('race_analysis')
    .select('*')
    .eq('goal_id', goalId)
    .order('created_at', { ascending: false })
    .maybeSingle();

  if (error) {
    console.warn('Errore getRaceAnalysis:', error);
    return null;
  }
  return data;
}

