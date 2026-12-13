import React, { useState, useEffect, useCallback } from 'react';
import {
  getGoals,
  getActiveTargetGoal,
  getIntermediateGoals,
  saveGoal,
  getGoalSteps,
  updateGoalStepStatus,
  ensureInitialGoalsSeed
} from '../lib/goals/goalsService';
import {
  daysDifference,
  postRaceRecoveryDays,
  feasibilityCheck,
  evaluateGoalFeasibility,
  DEFAULT_PROTOCOL_TEMPLATE_V1
} from '../lib/goals';
import { setPhaseMode } from '../lib/selfCoaching';
import { getCachedAuthUser } from '../lib/authHelper';
import { formatDuration, formatDate } from '../lib/formatters';
import RaceAnalysisWizard from '../components/RaceAnalysisWizard';

export default function Goals() {
  const [goals, setGoals] = useState([]);
  const [targetGoal, setTargetGoal] = useState(null);
  const [intermediateGoals, setIntermediateGoals] = useState([]);
  const [steps, setSteps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [coachAdvisory, setCoachAdvisory] = useState(null);
  const [activatingPhase, setActivatingPhase] = useState(false);

  // Stato Modale / Form Nuovo Goal
  const [showGoalModal, setShowGoalModal] = useState(false);
  const [showAnalysisWizard, setShowAnalysisWizard] = useState(false);
  const [goalForm, setGoalForm] = useState({
    name: '',
    kind: 'intermediate', // 'target' | 'intermediate' | 'idea'
    race_date: '',
    distance_km: '10',
    target_time_min: '',
    target_time_sec: '',
    priority: 'B',
    plan_source: 'manual',
    notes: ''
  });
  const [savingGoal, setSavingGoal] = useState(false);
  const [feasibilityInfo, setFeasibilityInfo] = useState(null);

  const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date());

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const user = await getCachedAuthUser();
      if (user) {
        await ensureInitialGoalsSeed(user.id);
      }

      const allGoals = await getGoals();
      setGoals(allGoals);

      const activeTarget = allGoals.find(g => g.kind === 'target' && g.status !== 'completed' && g.status !== 'cancelled') || null;
      setTargetGoal(activeTarget);

      if (activeTarget) {
        const intermediates = allGoals.filter(g => g.kind === 'intermediate' && g.parent_goal_id === activeTarget.id);
        setIntermediateGoals(intermediates);

        const goalSteps = await getGoalSteps(activeTarget.id);
        setSteps(goalSteps);

        // Calcola verifica di fattibilità
        const check = feasibilityCheck(activeTarget, [], [], DEFAULT_PROTOCOL_TEMPLATE_V1);
        setFeasibilityInfo(check);

        // Calcola consiglio del coach sulla fattibilità temporale
        const adv = evaluateGoalFeasibility(activeTarget);
        setCoachAdvisory(adv);
      } else {
        setIntermediateGoals([]);
        setSteps([]);
        setFeasibilityInfo(null);
        setCoachAdvisory(null);
      }
    } catch (err) {
      console.error('Errore nel caricamento obiettivi:', err);
      setError(err.message || 'Errore nel caricamento');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleActivateBaseBuilding = async () => {
    setActivatingPhase(true);
    try {
      await setPhaseMode('full', 'Costruzione Base');
      alert('Fase "Costruzione Continua / Base Building" attivata con successo! Le regole ammettono ora incrementi progressivi e Test 30 periodici.');
      await loadData();
    } catch (err) {
      alert(`Errore: ${err.message}`);
    } finally {
      setActivatingPhase(false);
    }
  };

  const handleStepAction = async (stepId, newStatus) => {
    let note = null;
    if (newStatus === 'skipped') {
      note = prompt('Indica la motivazione per cui salti questo passo:');
      if (note === null) return;
    }
    try {
      await updateGoalStepStatus(stepId, newStatus, note);
      if (targetGoal) {
        const updatedSteps = await getGoalSteps(targetGoal.id);
        setSteps(updatedSteps);
      }
    } catch (err) {
      alert(`Errore: ${err.message}`);
    }
  };

  const handleOpenAddModal = (kind = 'intermediate') => {
    setGoalForm({
      name: '',
      kind,
      race_date: '',
      distance_km: '10',
      target_time_min: '47',
      target_time_sec: '45',
      priority: kind === 'target' ? 'A' : 'B',
      plan_source: kind === 'target' ? 'external_pacer' : 'manual',
      notes: ''
    });
    setShowGoalModal(true);
  };

  const handleSubmitGoal = async (e) => {
    e.preventDefault();
    setSavingGoal(true);
    try {
      let totalSeconds = null;
      if (goalForm.target_time_min || goalForm.target_time_sec) {
        const m = parseInt(goalForm.target_time_min || '0', 10);
        const s = parseInt(goalForm.target_time_sec || '0', 10);
        totalSeconds = m * 60 + s;
      }

      const payload = {
        name: goalForm.name.trim(),
        kind: goalForm.kind,
        parent_goal_id: goalForm.kind === 'intermediate' && targetGoal ? targetGoal.id : null,
        race_date: goalForm.race_date || null,
        distance_m: Math.round(parseFloat(goalForm.distance_km || '10') * 1000),
        target_time_s: totalSeconds,
        priority: goalForm.priority,
        plan_source: goalForm.plan_source,
        notes: goalForm.notes?.trim() || null
      };

      await saveGoal(payload);
      setShowGoalModal(false);
      await loadData();
    } catch (err) {
      alert(`Errore durante il salvataggio: ${err.message}`);
    } finally {
      setSavingGoal(false);
    }
  };

  const daysToTargetRace = targetGoal?.race_date
    ? daysDifference(targetGoal.race_date, todayStr)
    : null;

  return (
    <div className="space-y-6 max-w-5xl mx-auto w-full pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-border pb-4">
        <div>
          <h1 className="text-xl md:text-2xl font-black text-main tracking-tight">
            Gare & Obiettivi
          </h1>
          <p className="text-xs md:text-sm text-muted font-medium mt-0.5">
            Protocollo scientifico di verifica, taper e analisi post-gara (1 Target attivo + max 2 Intermedie)
          </p>
        </div>

        <div className="flex items-center space-x-2">
          {!targetGoal ? (
            <button
              onClick={() => handleOpenAddModal('target')}
              className="btn-primary px-4 py-2 text-xs"
            >
              + Imposta Gara Obiettivo (A)
            </button>
          ) : intermediateGoals.length < 2 ? (
            <button
              onClick={() => handleOpenAddModal('intermediate')}
              className="btn-secondary px-3.5 py-2 text-xs"
            >
              + Aggiungi Gara Intermedia
            </button>
          ) : null}
        </div>
      </div>

      {error && (
        <div className="p-3.5 bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-xs rounded-xl">
          {error}
        </div>
      )}

      {/* 1. SEZIONE OBIETTIVO PRINCIPALE TARGET */}
      {targetGoal ? (
        <div className="card-theme rounded-3xl p-6 relative overflow-hidden space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border pb-5">
            <div className="space-y-1">
              <div className="flex items-center space-x-2">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-primary text-white uppercase tracking-wider">
                  Priorità {targetGoal.priority} • Obiettivo Target
                </span>
                <span className="text-xs font-semibold text-muted">
                  {targetGoal.plan_source === 'external_pacer' ? 'Piano Kiprun Pacer' : 'Piano Manuale/AI'}
                </span>
              </div>
              <h2 className="text-xl md:text-2xl font-black text-main tracking-tight">
                {targetGoal.name}
              </h2>
              <p className="text-xs text-muted">
                Data: <span className="font-bold text-main">{formatDate(targetGoal.race_date)}</span> • Distanza: <span className="font-bold text-main">{(targetGoal.distance_m / 1000).toFixed(1)} km</span>
              </p>
            </div>

            {/* Countdown Badge & Pulsante Debriefing */}
            <div className="flex flex-col sm:flex-row items-end sm:items-center gap-3">
              <div className="flex items-center space-x-3 card-inner border-primary/20 p-3.5 rounded-2xl">
                <div className="w-12 h-12 rounded-xl bg-primary text-white flex flex-col items-center justify-center font-black">
                  <span className="text-base leading-none">{daysToTargetRace != null ? Math.max(0, daysToTargetRace) : '-'}</span>
                  <span className="text-[8px] uppercase tracking-wider">giorni</span>
                </div>
                <div>
                  <p className="text-xs font-bold text-main">
                    {daysToTargetRace != null && daysToTargetRace > 0
                      ? `Mancano ${daysToTargetRace} giorni`
                      : daysToTargetRace === 0
                      ? 'Oggi è il Race Day! 🏁'
                      : 'Gara conclusa'}
                  </p>
                  <p className="text-[11px] text-muted">
                    Target: <span className="font-extrabold text-primary">{targetGoal.target_time_s ? formatDuration(targetGoal.target_time_s) : 'N/A'}</span> ({targetGoal.target_time_s ? (targetGoal.target_time_s / (targetGoal.distance_m / 1000) / 60).toFixed(2).replace('.', ':') : '-'} min/km)
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowAnalysisWizard(true)}
                className="btn-secondary px-4 py-3 text-xs flex items-center space-x-1.5"
              >
                <span>🔬</span>
                <span>Analisi Post-Gara</span>
              </button>
            </div>
          </div>

          {/* Schede Gare Intermedie Collegate */}
          {intermediateGoals.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold text-muted uppercase tracking-wider">
                Gare Intermedie ({intermediateGoals.length} / 2 massime consentite)
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {intermediateGoals.map((g) => (
                  <div key={g.id} className="p-3.5 card-inner rounded-2xl flex items-center justify-between">
                    <div>
                      <div className="flex items-center space-x-2">
                        <span className="text-xs font-bold text-main">{g.name}</span>
                        <span className="text-[9px] font-bold px-2 py-0.5 rounded-full card-theme text-muted">
                          {g.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-muted mt-0.5">
                        {formatDate(g.race_date)} • {(g.distance_m / 1000).toFixed(1)} km {g.target_time_s ? `• Target: ${formatDuration(g.target_time_s)}` : ''}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* BOX DI CONSULENZA DEL COACH SULLA FATTIBILITÀ (NON BLOCCANTE) */}
          {coachAdvisory && (coachAdvisory.level === 'warning' || coachAdvisory.level === 'alert') && (
            <div className={`p-4 md:p-5 rounded-2xl border ${
              coachAdvisory.level === 'alert' 
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200' 
                : 'bg-primary/5 border-primary/20 text-main'
            } space-y-3`}>
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="flex items-start space-x-2.5">
                  <span className="text-xl">⚠️</span>
                  <div>
                    <h4 className="text-xs font-black uppercase tracking-wider">
                      {coachAdvisory.title}
                    </h4>
                    <p className="text-xs font-medium mt-0.5 opacity-90">
                      {coachAdvisory.message}
                    </p>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full card-theme text-muted shrink-0">
                  Guida Prudenziale (Non Bloccante)
                </span>
              </div>

              {coachAdvisory.recommendations && coachAdvisory.recommendations.length > 0 && (
                <div className="card-theme rounded-xl p-3 space-y-1">
                  <span className="text-[10px] font-black uppercase tracking-wider text-muted block">
                    Raccomandazioni del coach:
                  </span>
                  <ul className="text-xs text-main space-y-1 pl-4 list-disc font-medium">
                    {coachAdvisory.recommendations.map((rec, idx) => (
                      <li key={idx}>{rec}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-border">
                <p className="text-[11px] text-muted italic">
                  💡 Questo avviso non ti impedisce di preparare la gara: serve a calibrare le aspettative e prevenire infortuni.
                </p>

                <button
                  type="button"
                  onClick={handleActivateBaseBuilding}
                  disabled={activatingPhase}
                  className="btn-primary px-3.5 py-2 text-xs shrink-0 flex items-center space-x-1.5 self-start sm:self-auto"
                >
                  <span>🏗️</span>
                  <span>{activatingPhase ? 'Attivazione...' : 'Attiva Fase Base Building'}</span>
                </button>
              </div>
            </div>
          )}

          {/* TIMELINE DEI PASSI DEL PROTOCOLLO */}
          <div className="space-y-3 pt-2">
            <h3 className="text-xs font-bold text-muted uppercase tracking-wider">
              Roadmap del Protocollo (Template v1)
            </h3>
            <div className="space-y-2.5">
              {steps.map((st) => {
                const isPending = st.status === 'pending';
                const isDone = st.status === 'done';
                const isSkipped = st.status === 'skipped';
                const isNotApp = st.status === 'not_applicable';

                return (
                  <div
                    key={st.id || st.step_key}
                    className={`p-3.5 rounded-2xl border transition-all flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                      isDone
                        ? 'bg-emerald-500/10 border-emerald-500/30'
                        : isNotApp
                        ? 'card-inner opacity-60 text-muted'
                        : isSkipped
                        ? 'bg-amber-500/10 border-amber-500/30'
                        : 'card-inner'
                    }`}
                  >
                    <div className="flex items-start space-x-3">
                      <div className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 ${
                        isDone ? 'bg-emerald-500 text-white' : isNotApp ? 'card-theme text-muted' : 'card-theme text-main'
                      }`}>
                        {isDone ? '✓' : isSkipped ? '↷' : isNotApp ? '–' : '•'}
                      </div>
                      <div>
                        <div className="flex items-center space-x-2">
                          <span className={`text-xs font-extrabold ${isNotApp ? 'line-through text-muted' : 'text-main'}`}>
                            {st.name}
                          </span>
                          <span className="text-[10px] text-muted">
                            {st.window_start === st.window_end ? formatDate(st.window_start) : `${formatDate(st.window_start)} → ${formatDate(st.window_end)}`}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted mt-0.5 leading-relaxed">
                          {st.description}
                        </p>
                        {st.user_note && (
                          <p className="text-[10px] text-amber-600 dark:text-amber-400 font-medium mt-1">
                            Nota: {st.user_note}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Azioni Step */}
                    <div className="flex items-center space-x-2 shrink-0 self-end md:self-center">
                      {isPending && (
                        <>
                          <button
                            onClick={() => handleStepAction(st.id, 'done')}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold rounded-lg transition-all active:scale-95 cursor-pointer"
                          >
                            ✓ Fatto
                          </button>
                          <button
                            onClick={() => handleStepAction(st.id, 'skipped')}
                            className="btn-secondary px-2.5 py-1 text-[11px]"
                          >
                            Salta
                          </button>
                        </>
                      )}
                      {isDone && (
                        <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-0.5 rounded-full">
                          Completato
                        </span>
                      )}
                      {isNotApp && (
                        <span className="text-[10px] font-bold text-muted card-theme px-2 py-0.5 rounded-full">
                          Non applicabile
                        </span>
                      )}
                      {isSkipped && (
                        <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-full">
                          Saltato
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="card-theme rounded-3xl p-8 text-center space-y-4 max-w-md mx-auto">
          <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto text-2xl font-black">
            🎯
          </div>
          <div>
            <h3 className="text-base font-bold text-main">Nessun Obiettivo Target Attivo</h3>
            <p className="text-xs text-muted mt-1 max-w-xs mx-auto">
              Definisci la tua prossima gara obiettivo. L'app genererà automaticamente le fasi e la sequenza temporale dei passi di verifica.
            </p>
          </div>
          <button
            onClick={() => handleOpenAddModal('target')}
            className="btn-primary px-5 py-2.5 text-xs"
          >
            Imposta Gara Obiettivo
          </button>
        </div>
      )}

      {/* 2. SEZIONE IDEE OBIETTIVI FUTURE (senza data fissata) */}
      <div className="card-theme rounded-3xl p-5 md:p-6 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-main">Idee per il Futuro (2027)</h3>
            <p className="text-xs text-muted">Obiettivi a lungo termine senza data fissata</p>
          </div>
          <button
            onClick={() => handleOpenAddModal('idea')}
            className="text-xs font-bold text-primary hover:underline cursor-pointer"
          >
            + Nuova Idea
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {goals.filter(g => g.kind === 'idea').map((idea) => (
            <div key={idea.id} className="p-3.5 card-inner rounded-2xl flex items-center justify-between">
              <div>
                <h4 className="text-xs font-extrabold text-main">{idea.name}</h4>
                <p className="text-[11px] text-muted mt-0.5">
                  {(idea.distance_m / 1000).toFixed(1)} km {idea.target_time_s ? `• Target: ${formatDuration(idea.target_time_s)}` : ''}
                </p>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full card-theme text-muted">
                Idea
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* MODALE DI CREAZIONE NUOVO OBIETTIVO */}
      {showGoalModal && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="card-theme max-w-md w-full p-6 shadow-2xl space-y-4 animate-fadeIn">
            <div className="flex justify-between items-center border-b border-border pb-3">
              <h3 className="text-base font-extrabold text-main">
                {goalForm.kind === 'target' ? 'Nuova Gara Obiettivo Target' : goalForm.kind === 'intermediate' ? 'Nuova Gara Intermedia' : 'Nuova Idea di Obiettivo'}
              </h3>
              <button
                onClick={() => setShowGoalModal(false)}
                className="text-muted hover:text-main text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitGoal} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-main mb-1">Nome Obiettivo / Gara *</label>
                <input
                  type="text"
                  required
                  placeholder="es. 10K Milano o Mezza delle Due Perle"
                  value={goalForm.name}
                  onChange={(e) => setGoalForm({ ...goalForm, name: e.target.value })}
                  className="input-theme w-full px-3 py-2 text-xs text-main"
                />
              </div>

              {goalForm.kind !== 'idea' && (
                <div>
                  <label className="block text-xs font-bold text-main mb-1">Data Gara *</label>
                  <input
                    type="date"
                    required
                    value={goalForm.race_date}
                    onChange={(e) => setGoalForm({ ...goalForm, race_date: e.target.value })}
                    className="input-theme w-full px-3 py-2 text-xs text-main"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-main mb-1">Distanza (km)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="1"
                    value={goalForm.distance_km}
                    onChange={(e) => setGoalForm({ ...goalForm, distance_km: e.target.value })}
                    className="input-theme w-full px-3 py-2 text-xs text-main"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-main mb-1">Priorità</label>
                  <select
                    value={goalForm.priority}
                    onChange={(e) => setGoalForm({ ...goalForm, priority: e.target.value })}
                    className="input-theme w-full px-3 py-2 text-xs text-main cursor-pointer"
                  >
                    <option value="A">A (Massima)</option>
                    <option value="B">B (Intermedia)</option>
                    <option value="C">C (Allenamento)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-main mb-1">Tempo Obiettivo (Min : Sec)</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    placeholder="Minuti (es. 47)"
                    value={goalForm.target_time_min}
                    onChange={(e) => setGoalForm({ ...goalForm, target_time_min: e.target.value })}
                    className="input-theme px-3 py-2 text-xs text-main"
                  />
                  <input
                    type="number"
                    placeholder="Secondi (es. 45)"
                    value={goalForm.target_time_sec}
                    onChange={(e) => setGoalForm({ ...goalForm, target_time_sec: e.target.value })}
                    className="input-theme px-3 py-2 text-xs text-main"
                  />
                </div>
              </div>

              {goalForm.kind === 'target' && (
                <div>
                  <label className="block text-xs font-bold text-main mb-1">Fonte Piano</label>
                  <select
                    value={goalForm.plan_source}
                    onChange={(e) => setGoalForm({ ...goalForm, plan_source: e.target.value })}
                    className="input-theme w-full px-3 py-2 text-xs text-main cursor-pointer"
                  >
                    <option value="external_pacer">Kiprun Pacer (rules_mode: solo riduzioni)</option>
                    <option value="manual">Manuale / App (rules_mode: completo)</option>
                  </select>
                </div>
              )}

              {/* Box di Consulenza Dinamica del Coach nel Form */}
              {(() => {
                if (!goalForm.race_date) return null;
                const formAdv = evaluateGoalFeasibility(goalForm);
                if (formAdv.level !== 'warning' && formAdv.level !== 'alert') return null;

                return (
                  <div className={`p-3.5 rounded-2xl border ${
                    formAdv.level === 'alert' 
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200' 
                      : 'bg-primary/5 border-primary/20 text-main'
                  } space-y-2`}>
                    <div className="flex items-start space-x-2">
                      <span className="text-base">⚠️</span>
                      <div>
                        <h5 className="text-[11px] font-black uppercase tracking-wider">{formAdv.title}</h5>
                        <p className="text-xs mt-0.5 leading-snug">{formAdv.message}</p>
                      </div>
                    </div>

                    {formAdv.recommendations && formAdv.recommendations.length > 0 && (
                      <div className="text-[11px] text-main card-inner p-2.5 rounded-xl">
                        <strong className="block mb-1 text-main uppercase text-[10px]">Raccomandazione del coach:</strong>
                        <ul className="list-disc pl-3.5 space-y-0.5 text-muted">
                          {formAdv.recommendations.slice(0, 2).map((r, i) => (
                            <li key={i}>{r}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-border">
                      <span className="text-[10px] text-muted font-semibold italic">
                        ℹ️ Non bloccante: puoi confermare l'obiettivo se lo desideri.
                      </span>
                      <button
                        type="button"
                        onClick={handleActivateBaseBuilding}
                        className="text-[11px] font-bold text-primary underline cursor-pointer self-start sm:self-auto"
                      >
                        Attiva Fase Base Building
                      </button>
                    </div>
                  </div>
                );
              })()}

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setShowGoalModal(false)}
                  className="btn-secondary px-4 py-2 text-xs"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={savingGoal}
                  className="btn-primary px-5 py-2 text-xs disabled:opacity-50"
                >
                  {savingGoal ? 'Salvataggio...' : 'Crea Obiettivo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODALE WIZARD ANALISI POST-GARA */}
      {showAnalysisWizard && targetGoal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-fadeIn">
          <div className="my-8 w-full max-w-3xl">
            <RaceAnalysisWizard
              goal={targetGoal}
              onCancel={() => setShowAnalysisWizard(false)}
              onCompleted={async () => {
                setShowAnalysisWizard(false);
                await loadData();
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

