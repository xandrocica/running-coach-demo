import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, Plus, Calendar, Flag, History, Sunrise, Link2, Unlink, CheckCircle2, RotateCcw, AlertTriangle } from 'lucide-react';
import { supabase, getUserProfile, getCachedAuthUser } from '../lib/supabase';
import {
  calculateTodayDecision,
  saveDecision,
  savePlannedSession,
  getRecentUnloggedActivity,
  saveSessionLog,
  getWeeklyData,
  saveDailyLog,
  getCompletedSessionsMap,
  unlinkPlannedSession
} from '../lib/selfCoaching';
import { getLocalDateStr, addDays } from '../lib/dateUtils';
import { getFitnessTrendsData } from '../lib/fitnessTrends';
import { getAthleteShoes } from '../lib/shoesService';
import { 
  reschedulePlannedSession, 
  deletePlannedSession, 
  getPlannedSessionsList, 
  notifyPlannedSessionsChanged 
} from '../lib/trainingPlanService';
import { getActiveTargetGoal, getGoalSteps } from '../lib/goals/goalsService';
import { getActiveSteps } from '../lib/goals';
import {
  detectInactivityGap,
  getLastRunActivityDate,
  getUpcomingWeekPlannedSessions,
  applyReturnToRunProtocol
} from '../lib/inactivityHelper';
import { detectMissedKeySession, resolveMissedSessionPlan } from '../lib/missedSessionHelper';
import DiarioRapido from '../components/DiarioRapido';
import MorningCheckinModal from '../components/MorningCheckinModal';
import DecisionsLog from './DecisionsLog';
import { useAutoSync } from '../hooks/useAutoSync';
import SyncStatusBadge from '../components/SyncStatusBadge';
import { getShoesList, resolveShoeForWorkout } from '../lib/shoesService';

// Nuovi componenti visivi atletici
import WorkoutHero from '../components/athletic/WorkoutHero';
import PostRunCheckinHero from '../components/athletic/PostRunCheckinHero';
import ProgressRings from '../components/athletic/ProgressRings';
import FormChart from '../components/athletic/FormChart';
import BiomarkerCapsules from '../components/athletic/BiomarkerCapsules';
import { formatPlannedSessionTitle } from '../lib/formatters';
import { toggleSessionTerrainMode } from '../lib/utils/terrainAdapter';

export default function Today({ onOpenActivity }) {
  const navigate = useNavigate();

  const [decisionData, setDecisionData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showDiario, setShowDiario] = useState(false);
  const [showAddPlan, setShowAddPlan] = useState(false);
  const [showWhyModal, setShowWhyModal] = useState(false);
  const [showMorningModal, setShowMorningModal] = useState(false);
  const [showDecisionsLog, setShowDecisionsLog] = useState(false);

  // Form e storico decisione utente
  const [userChoice, setUserChoice] = useState('');
  const [userNote, setUserNote] = useState('');
  const [savingDecision, setSavingDecision] = useState(false);
  const [decisionSaved, setDecisionSaved] = useState(false);
  const [showCustomChoice, setShowCustomChoice] = useState(false);

  // Check-in mattutino
  const [morningLogData, setMorningLogData] = useState(null);

  // Forma atletica (TSB, CTL, ATL)
  const [fitnessTrends, setFitnessTrends] = useState(null);

  // Sintesi settimanale
  const [weeklyData, setWeeklyData] = useState(null);
  const [userProfile, setUserProfile] = useState(null);

  // Obiettivo target attivo (Countdown Gara)
  const [activeTargetGoal, setActiveTargetGoal] = useState(null);

  // Stato Attività Recente Non Loggata (Prompt Post-Corsa)
  const [recentActivity, setRecentActivity] = useState(null);
  const [actRpe, setActRpe] = useState(5);
  const [actWarmupOk, setActWarmupOk] = useState(true);
  const [actSentinelTag, setActSentinelTag] = useState(null);
  const [actNote, setActNote] = useState('');
  const [actShoeId, setActShoeId] = useState('');
  const [shoesList, setShoesList] = useState([]);
  const [savingActivityLog, setSavingActivityLog] = useState(false);
  const [activityLogSuccess, setActivityLogSuccess] = useState(false);

  // Stati associazione attività post-corsa con seduta del piano
  const [linkMode, setLinkMode] = useState('match'); // 'match' | 'other' | 'none'
  const [selectedPlannedId, setSelectedPlannedId] = useState('');
  const [todayCompletedSession, setTodayCompletedSession] = useState(null);
  const [savingQuickMorning, setSavingQuickMorning] = useState(false);

  // Stato Rientro Graduale / Gap di Inattività (>= 8 giorni)
  const [inactivityGapData, setInactivityGapData] = useState(null);
  const [applyingReturnToRun, setApplyingReturnToRun] = useState(false);

  // Stato Seduta Chiave Saltata (Missed Key Session)
  const [missedKeySession, setMissedKeySession] = useState(null);
  const [handlingMissedAction, setHandlingMissedAction] = useState(false);

  // Data odierna in lingua italiana
  const getTodayDateString = (d = new Date()) => {
    const weekday = d.toLocaleDateString('it-IT', { weekday: 'short' });
    const capitalizedWeekday = weekday.charAt(0).toUpperCase() + weekday.slice(1);
    const day = String(d.getDate()).padStart(2, '0');
    const month = d.toLocaleDateString('it-IT', { month: 'short' });
    return {
      weekday: capitalizedWeekday,
      formattedDate: `${capitalizedWeekday} ${day} ${month}`
    };
  };
  const todayDate = getTodayDateString();

  const loadToday = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const todayIso = getLocalDateStr(new Date());
      const user = await getCachedAuthUser();

      const [
        result,
        targetGoal,
        unloggedAct,
        savedDecRes,
        morningLogRes,
        trendsRes,
        weekRes,
        completedMapRes,
        shoesRes
      ] = await Promise.all([
        calculateTodayDecision().catch(() => null),
        getActiveTargetGoal().catch(() => null),
        getRecentUnloggedActivity().catch(() => null),
        user ? supabase.from('decisions').select('*').eq('user_id', user.id).eq('date', todayIso).maybeSingle() : Promise.resolve({ data: null }),
        user ? supabase.from('daily_log').select('*').eq('user_id', user.id).eq('date', todayIso).maybeSingle() : Promise.resolve({ data: null }),
        getFitnessTrendsData(45).catch(() => null),
        getWeeklyData(todayIso).catch(() => null),
        getCompletedSessionsMap(todayIso, todayIso).catch(() => ({})),
        getShoesList({ includeRetired: false }).catch(() => [])
      ]);

      getUserProfile().then(p => setUserProfile(p)).catch(() => {});

      setDecisionData(result);
      setActiveTargetGoal(targetGoal);
      setRecentActivity(unloggedAct);
      setFitnessTrends(trendsRes);
      setWeeklyData(weekRes);
      setShoesList(shoesRes || []);

      // Verifica se la seduta odierna è già stata completata
      if (result?.planned_session?.id && completedMapRes && completedMapRes[result.planned_session.id]) {
        setTodayCompletedSession(completedMapRes[result.planned_session.id]);
      } else {
        setTodayCompletedSession(null);
      }

      // Pre-configurazione associazione per attività rilevata
      if (unloggedAct) {
        if (unloggedAct.candidatePlannedSession) {
          setSelectedPlannedId(unloggedAct.candidatePlannedSession.id);
          setLinkMode('match');
          if (unloggedAct.candidatePlannedSession.expected_rpe) {
            setActRpe(unloggedAct.candidatePlannedSession.expected_rpe);
          }
        } else {
          setSelectedPlannedId('');
          setLinkMode('none');
        }

        // Auto-assegnazione scarpa in base alla tipologia di attività
        if (shoesRes && shoesRes.length > 0) {
          const autoShoe = resolveShoeForWorkout(
            shoesRes,
            unloggedAct.candidatePlannedSession?.description || unloggedAct.candidatePlannedSession?.type || unloggedAct.name || 'corsa'
          );
          if (autoShoe) {
            setActShoeId(autoShoe.id);
          }
        }
      }

      if (savedDecRes?.data) {
        setUserChoice(savedDecRes.data.user_decision);
        setUserNote(savedDecRes.data.user_note || '');
        setDecisionSaved(true);
      } else {
        setDecisionSaved(false);
        if (result) {
          setUserChoice(result.suggested_action);
        }
      }

      setMorningLogData(morningLogRes?.data || null);

      // Rilevamento inattività (>= 8 giorni senza corse registrate)
      const dismissedKey = `return_to_run_dismissed_${todayIso}`;
      const isDismissed = typeof window !== 'undefined' && Boolean(localStorage.getItem(dismissedKey));
      if (!isDismissed && user) {
        try {
          const [lastActDate, upcomingWeekSess] = await Promise.all([
            getLastRunActivityDate(user.id),
            getUpcomingWeekPlannedSessions(user.id, todayIso)
          ]);
          const gapResult = detectInactivityGap({
            lastActivityDate: lastActDate,
            todayDate: todayIso,
            thresholdDays: 8,
            upcomingSessions: upcomingWeekSess
          });
          if (gapResult.isEligible) {
            setInactivityGapData({
              ...gapResult,
              lastActivityDate: lastActDate,
              upcomingSessions: upcomingWeekSess
            });
          } else {
            setInactivityGapData(null);
          }
        } catch (inactErr) {
          console.warn('Errore verifica inattività per rientro graduale:', inactErr);
          setInactivityGapData(null);
        }
      } else {
        setInactivityGapData(null);
      }

      // Rilevamento Seduta Chiave Saltata (ieri o l'altro ieri)
      try {
        const twoDaysAgoIso = addDays(todayIso, -2);
        const yesterdayIso = addDays(todayIso, -1);
        const [recentSessions, recentCompletedMap] = await Promise.all([
          getPlannedSessionsList(twoDaysAgoIso, yesterdayIso).catch(() => []),
          getCompletedSessionsMap(twoDaysAgoIso, yesterdayIso).catch(() => ({}))
        ]);
        const missed = detectMissedKeySession(recentSessions, recentCompletedMap, todayIso);
        setMissedKeySession(missed);
      } catch (missedErr) {
        console.warn('Errore verifica seduta chiave saltata:', missedErr);
        setMissedKeySession(null);
      }
    } catch (err) {
      console.error('Errore nel calcolo della decisione odierna:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const handleApplyReturnToRun = async () => {
    if (!inactivityGapData) return;
    setApplyingReturnToRun(true);
    try {
      const todayIso = getLocalDateStr(new Date());
      const user = await getCachedAuthUser();
      if (user) {
        await applyReturnToRunProtocol(user.id, todayIso, {
          gapDays: inactivityGapData.daysSinceLastActivity ?? inactivityGapData.gapDays ?? null,
        });
        if (typeof window !== 'undefined') {
          localStorage.setItem(`return_to_run_dismissed_${todayIso}`, 'applied');
        }
        setInactivityGapData(null);
        await loadToday(true);
      }
    } catch (err) {
      console.error('Errore durante l\'applicazione del rientro graduale:', err);
    } finally {
      setApplyingReturnToRun(false);
    }
  };

  const handleDismissReturnToRun = () => {
    const todayIso = getLocalDateStr(new Date());
    if (typeof window !== 'undefined') {
      localStorage.setItem(`return_to_run_dismissed_${todayIso}`, 'dismissed');
    }
    setInactivityGapData(null);
  };

  const handleResolveMissedKeySession = async (action) => {
    if (!missedKeySession) return;
    setHandlingMissedAction(true);
    try {
      const todayIso = getLocalDateStr(new Date());
      const resolution = resolveMissedSessionPlan({
        action,
        missedSession: missedKeySession,
        todaySession: decisionData?.planned_session,
        todayDate: todayIso
      });

      if (resolution.type === 'RECOVER_TODAY') {
        if (resolution.sessionToArchiveOrDeleteId) {
          await deletePlannedSession(resolution.sessionToArchiveOrDeleteId).catch(() => {});
        }
        await reschedulePlannedSession(resolution.sessionToUpdate.id, resolution.sessionToUpdate.date);
      } else if (resolution.type === 'SHIFT_TOMORROW') {
        await reschedulePlannedSession(resolution.sessionToUpdate.id, resolution.sessionToUpdate.date);
      } else if (resolution.type === 'DROP') {
        await deletePlannedSession(resolution.droppedSessionId).catch(() => {});
      }

      setMissedKeySession(null);
      // notifyPlannedSessionsChanged() già innesca il listener loadToday(true) senza doppio reload
      notifyPlannedSessionsChanged();
    } catch (err) {
      console.warn('Errore risoluzione seduta saltata:', err);
    } finally {
      setHandlingMissedAction(false);
    }
  };

  const handleAutoSyncSuccess = useCallback(() => {
    loadToday(true);
  }, [loadToday]);

  const {
    isSyncing,
    lastSyncTime,
    lastSyncRelativeTime,
    error: syncError,
    triggerManualSync
  } = useAutoSync({
    initialCheck: true,
    onSyncSuccess: handleAutoSyncSuccess
  });

  useEffect(() => {
    loadToday();
  }, [loadToday]);

  // Ascolta aggiornamenti reattivi sulle sedute pianificate per aggiornare subito la vista Today
  useEffect(() => {
    const handleSessionsChanged = () => {
      loadToday(true);
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('planned-sessions-updated', handleSessionsChanged);
      return () => {
        window.removeEventListener('planned-sessions-updated', handleSessionsChanged);
      };
    }
  }, [loadToday]);

  const handleQuickMorningCheckin = async () => {
    setSavingQuickMorning(true);
    try {
      const todayIso = getLocalDateStr(new Date());
      await saveDailyLog({
        date: todayIso,
        sleep_q: 4,
        legs: 4,
        energy: 4,
        pain_level: 0,
        note: 'Check-in rapido: sensazioni ottimali (1-tap)'
      });
      await loadToday(true);
    } catch (err) {
      console.warn('Errore check-in rapido:', err);
    } finally {
      setSavingQuickMorning(false);
    }
  };

  const handleQuickReduceToday = async () => {
    if (!plannedSession) return;
    try {
      const reducedKm = Math.max(4, Math.round(Number(plannedSession.target_km || 8) * 0.6));
      const reducedMin = Math.round(reducedKm * 5.5);
      await savePlannedSession({
        ...plannedSession,
        target_km: reducedKm,
        target_min: reducedMin,
        description: `Adattata: 30 min corsa facile (${reducedKm} km)`
      });
    } catch (err) {
      console.warn('Errore riduzione seduta:', err);
    }
  };

  const handlePostponeToTomorrow = async () => {
    if (!plannedSession?.id) return;
    try {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const tomorrowIso = getLocalDateStr(tomorrow);
      await reschedulePlannedSession(plannedSession.id, tomorrowIso);
    } catch (err) {
      console.warn('Errore posticipo seduta:', err);
    }
  };

  const handleToggleTerrainToday = async (isHilly, updatedSession) => {
    if (!plannedSession) return;
    try {
      const payload = updatedSession || toggleSessionTerrainMode(plannedSession, isHilly);
      await savePlannedSession(payload);
    } catch (err) {
      console.warn('Errore toggle terreno:', err);
    }
  };

  const handleSaveActivityFeedback = async (e) => {
    e.preventDefault();
    if (!recentActivity) return;
    setSavingActivityLog(true);
    try {
      const todayIso = getLocalDateStr(new Date());
      const chosenPlannedId = (linkMode === 'match' || linkMode === 'other') ? selectedPlannedId : null;

      await saveSessionLog({
        date: recentActivity.date || (recentActivity.start_ts ? getLocalDateStr(new Date(recentActivity.start_ts)) : todayIso),
        activity_id: recentActivity.id,
        planned_id: chosenPlannedId,
        session_type: actSentinelTag ? `Sentinella ${actSentinelTag}` : (recentActivity.name || 'corsa'),
        rpe: Number(actRpe),
        warmup_ok: actWarmupOk,
        sentinel_code: actSentinelTag || null,
        shoe_id: actShoeId || null,
        note: actNote,
        completed: true
      });
      setActivityLogSuccess(true);
      setRecentActivity(null);
      setTimeout(() => setActivityLogSuccess(false), 5000);
    } catch (err) {
      alert(`Errore nel salvataggio feedback: ${err.message}`);
    } finally {
      setSavingActivityLog(false);
    }
  };

  const handleUnlinkTodaySession = async () => {
    const targetSessionId = plannedSession?.id || todayCompletedSession?.sessionLog?.planned_id;
    if (!targetSessionId) return;
    const ok = window.confirm("Vuoi davvero scollegare l'attività registrata da questo allenamento pianificato?");
    if (!ok) return;

    try {
      await unlinkPlannedSession(targetSessionId);
    } catch (err) {
      alert(`Errore nello scollegamento: ${err.message}`);
    }
  };

  const handleOpenActivityReport = (act) => {
    const target = act || todayCompletedSession?.activity || recentActivity;
    if (target) {
      if (onOpenActivity) {
        onOpenActivity(target);
      } else {
        navigate('/run');
      }
    }
  };

  const handleSaveDecision = async (e) => {
    if (e) e.preventDefault();
    if (!userChoice) return;
    setSavingDecision(true);
    try {
      await saveDecision({
        suggested_color: decisionData?.suggested_color || 'green',
        suggested_action: decisionData?.suggested_action || 'Allenamento previsto',
        reasons_json: decisionData?.reasons || [],
        rule_version: decisionData?.rule_version || 1,
        user_decision: userChoice,
        user_note: userNote
      });
      setDecisionSaved(true);
      setShowCustomChoice(false);
      await loadToday(true);
    } catch (err) {
      alert(`Errore: ${err.message}`);
    } finally {
      setSavingDecision(false);
    }
  };

  const handleSaveDirectDecision = async (choiceText, optionalPlan = null) => {
    setSavingDecision(true);
    try {
      const todayIso = getLocalDateStr(new Date());
      if (optionalPlan && optionalPlan.type) {
        await savePlannedSession({
          date: todayIso,
          type: optionalPlan.type,
          target_km: optionalPlan.km || null,
          target_min: optionalPlan.target_min || null,
          description: optionalPlan.desc || choiceText,
          is_key_session: false
        });
      }
      await saveDecision({
        suggested_color: decisionData?.suggested_color || 'green',
        suggested_action: decisionData?.suggested_action || 'Allenamento previsto',
        reasons_json: decisionData?.reasons || [],
        rule_version: decisionData?.rule_version || 1,
        user_decision: choiceText,
        user_note: ''
      });
      setUserChoice(choiceText);
      setUserNote('');
      setDecisionSaved(true);
      setShowCustomChoice(false);
      setShowAddPlan(false);
      await loadToday(true);
    } catch (err) {
      alert(`Errore nel salvataggio: ${err.message}`);
    } finally {
      setSavingDecision(false);
    }
  };

  const handleSaveMorning = async (formData) => {
    const todayIso = getLocalDateStr(new Date());
    await saveDailyLog({
      ...formData,
      date: todayIso
    });
    await loadToday(true);
  };

  // Countdown Gara
  const raceCountdown = (() => {
    if (!activeTargetGoal || !activeTargetGoal.race_date) return null;
    const goalDate = new Date(activeTargetGoal.race_date + 'T00:00:00');
    const todayDate = new Date();
    todayDate.setHours(0, 0, 0, 0);
    const diffDays = Math.round((goalDate - todayDate) / (1000 * 60 * 60 * 24));
    return {
      days: diffDays,
      name: activeTargetGoal.name || 'Gara Obiettivo',
      distanceKm: activeTargetGoal.distance_m ? (activeTargetGoal.distance_m / 1000).toFixed(1) : null
    };
  })();

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse max-w-2xl mx-auto pt-4 px-4">
        <div className="h-10 w-44 rounded-2xl" style={{ background: 'var(--bg-card)' }}></div>
        <div className="h-64 w-full rounded-[24px]" style={{ background: 'var(--bg-card)' }}></div>
        <div className="grid grid-cols-2 gap-4">
          <div className="h-28 rounded-[20px]" style={{ background: 'var(--bg-card)' }}></div>
          <div className="h-28 rounded-[20px]" style={{ background: 'var(--bg-card)' }}></div>
        </div>
      </div>
    );
  }

  const plannedSession = decisionData?.planned_session;

  return (
    <div className="w-full max-w-2xl lg:max-w-none mx-auto pb-16 animate-fadeIn">
      
      {/* ========================================================
          1. HEADER ATLETICO NIKE-STYLE
         ======================================================== */}
      <div className="flex items-end justify-between px-4 sm:px-6 pt-4">
        <div>
          <h1 
            className="font-condensed text-[32px] sm:text-[36px] font-bold leading-none tracking-tight"
            style={{ color: 'var(--text-main)' }}
          >
            Oggi
          </h1>
          <p className="mt-1 text-[12px] font-semibold" style={{ color: 'var(--text-muted)' }}>
            {todayDate.formattedDate}
            {decisionData?.phase && (
              <span> · Fase <strong className="font-bold text-primary">{decisionData.phase.name}</strong></span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap justify-end">
          {raceCountdown && (
            <button
              onClick={() => navigate('/plan')}
              className="flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold transition active:scale-95 border cursor-pointer"
              style={{ 
                color: 'var(--text-main)', 
                borderColor: 'var(--border-soft)',
                background: 'var(--bg-card)'
              }}
              title="Vedi piano e obiettivo gara"
            >
              <Flag size={11} className="text-primary" />
              <span>D-{raceCountdown.days}</span>
            </button>
          )}

          {/* Pulsante Check-in Mattutino */}
          <button
            onClick={() => setShowMorningModal(true)}
            className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold transition active:scale-95 border cursor-pointer ${
              morningLogData 
                ? 'border-emerald-500/40 text-emerald-400 bg-emerald-500/10' 
                : 'border-amber-500/40 text-amber-400 bg-amber-500/10'
            }`}
            title={morningLogData ? 'Check-in registrato per oggi (clicca per modificare)' : 'Check-in del risveglio in attesa'}
          >
            <Sunrise size={11} className={morningLogData ? 'text-emerald-400' : 'text-amber-400'} />
            <span>{morningLogData ? 'Check-in ✓' : 'Check-in'}</span>
          </button>

          {/* Pulsante Diario Rapido */}
          <button
            onClick={() => setShowDiario(!showDiario)}
            className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold transition active:scale-95 border cursor-pointer ${
              showDiario 
                ? 'bg-primary text-white border-primary' 
                : 'border-[var(--border-soft)] text-[var(--text-main)] bg-[var(--bg-card)]'
            }`}
            title="Apri il diario di allenamento e sensazioni"
          >
            <BookOpen size={11} />
            <span>Diario</span>
          </button>

          {/* Pulsante Storico Decisioni */}
          <button
            onClick={() => setShowDecisionsLog(true)}
            className="flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold transition active:scale-95 border cursor-pointer"
            style={{ 
              borderColor: 'var(--border-soft)',
              background: 'var(--bg-card)',
              color: 'var(--text-muted)'
            }}
            title="Storico delle decisioni passate"
          >
            <History size={11} />
          </button>

          {/* Sync Trigger / Badge */}
          <SyncStatusBadge
            isSyncing={isSyncing}
            lastSyncTime={lastSyncTime}
            lastSyncRelativeTime={lastSyncRelativeTime}
            error={syncError}
            triggerManualSync={triggerManualSync}
            compact={true}
          />
        </div>
      </div>

      {/* Banner Soft-Landing Fine Trial (Visibile solo se trial scaduto e non superadmin) */}
      {false && (
        <section className="px-6 mt-3">
          <div 
            className="p-3.5 rounded-2xl border flex items-center justify-between gap-3 text-xs animate-fadeIn"
            style={{ 
              background: 'rgba(245, 158, 11, 0.08)', 
              borderColor: 'rgba(245, 158, 11, 0.3)' 
            }}
          >
            <div className="flex items-center gap-2.5">
              <span className="text-xl">⏳</span>
              <div>
                <strong style={{ color: 'var(--text-main)' }}>Periodo Pro completato</strong>
                <p className="text-[11px] text-muted leading-tight mt-0.5">
                  Il tuo piano è in sola lettura. Passa ad Athena Pro per riattivare l'adattamento automatico giornaliero e il Coach AI.
                </p>
              </div>
            </div>
            <button
              onClick={() => navigate('/profile')}
              className="px-3 py-1.5 rounded-xl text-xs font-bold text-white transition active:scale-95 cursor-pointer shrink-0 shadow-xs"
              style={{ background: 'var(--brand-primary)' }}
            >
              Piani
            </button>
          </div>
        </section>
      )}

      {/* Alert Sicurezza Salute: Red-Flag Fisiologiche (dolore prolungato, RHR persistente, overtraining) */}
      {decisionData?.medical_red_flags?.length > 0 && (
        <section className="px-6 mt-3" role="alert">
          <div
            className="p-3.5 rounded-2xl border space-y-1.5 text-xs animate-fadeIn"
            style={{
              background: 'rgba(229, 9, 25, 0.08)',
              borderColor: 'rgba(229, 9, 25, 0.35)'
            }}
          >
            <div className="flex items-center gap-2 font-black text-red-500 uppercase tracking-wider text-[10px]">
              <span>🩺</span>
              <span>Avviso di Prudenza Fisiologica</span>
            </div>
            {decisionData.medical_red_flags.map((flag) => (
              <p key={flag.code} className="text-[11px] leading-snug font-medium" style={{ color: 'var(--text-main)' }}>
                • {flag.message}
              </p>
            ))}
            <p className="text-[10px] text-muted pt-0.5">
              Indicazione informativa: in caso di sintomi persistenti consulta sempre un medico dello sport o un fisioterapista.
            </p>
          </div>
        </section>
      )}

      {/* Card Rientro Graduale Inattività (>= 8 giorni) */}
      {inactivityGapData && (
        <section className="px-6 mt-4">
          <div
            className="rounded-[22px] p-5 border transition-all animate-fadeIn relative overflow-hidden"
            style={{
              background: 'var(--bg-card)',
              borderColor: 'rgba(245, 158, 11, 0.4)'
            }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-500">
                <RotateCcw size={15} strokeWidth={2.5} />
                <span className="text-[10px] font-bold uppercase tracking-[0.14em]">Rientro in Sicurezza</span>
              </div>
              <button
                type="button"
                onClick={handleDismissReturnToRun}
                className="w-7 h-7 rounded-full flex items-center justify-center text-xs cursor-pointer transition active:scale-90"
                style={{ color: 'var(--text-muted)' }}
                title="Ignora per oggi"
              >
                ✕
              </button>
            </div>

            <h3 className="mt-2.5 font-condensed text-[20px] sm:text-[22px] font-bold leading-tight" style={{ color: 'var(--text-main)' }}>
              Bentornato! Sei stato fermo per {inactivityGapData.daysSinceLastActivity ? `${inactivityGapData.daysSinceLastActivity} giorni` : 'più di una settimana'}?
            </h3>

            <p className="mt-1.5 text-xs font-medium leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Vuoi che impostiamo i prossimi 7 giorni come rientro facile a volume ridotto (-30%) per riattivare la muscolatura ed evitare infortuni?
            </p>

            <div className="mt-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <button
                type="button"
                disabled={applyingReturnToRun}
                onClick={handleApplyReturnToRun}
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-white transition active:scale-95 cursor-pointer shadow-sm flex items-center justify-center gap-1.5 disabled:opacity-50 min-h-[44px]"
                style={{ background: 'linear-gradient(135deg, #10B981, #059669)' }}
              >
                <span>{applyingReturnToRun ? 'Applicazione in corso...' : 'Sì, imposta rientro graduale (-30%)'}</span>
              </button>

              <button
                type="button"
                onClick={handleDismissReturnToRun}
                className="px-3.5 py-2.5 rounded-xl text-xs font-bold border transition active:scale-95 cursor-pointer flex items-center justify-center gap-1.5 min-h-[44px]"
                style={{
                  borderColor: 'var(--border-subtle)',
                  background: 'var(--bg-card-elevated)',
                  color: 'var(--text-muted)'
                }}
              >
                <span>No, sto bene, riprendo normale</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Card Riorganizzazione Seduta Chiave Saltata */}
      {missedKeySession && (
        <section className="px-6 mt-4">
          <div
            className="rounded-[22px] p-5 border transition-all animate-fadeIn relative overflow-hidden"
            style={{
              background: 'var(--bg-card)',
              borderColor: 'rgba(239, 68, 68, 0.4)'
            }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-500">
                <AlertTriangle size={15} strokeWidth={2.5} />
                <span className="text-[10px] font-bold uppercase tracking-[0.14em]">Seduta Chiave Non Registrata</span>
              </div>
              <button
                type="button"
                onClick={() => setMissedKeySession(null)}
                className="w-7 h-7 rounded-full flex items-center justify-center text-xs cursor-pointer transition active:scale-90"
                style={{ color: 'var(--text-muted)' }}
                title="Ignora per ora"
              >
                ✕
              </button>
            </div>

            <h3 className="mt-2.5 font-condensed text-[20px] sm:text-[22px] font-bold leading-tight" style={{ color: 'var(--text-main)' }}>
              Ieri avevi in programma: {(missedKeySession.type || 'qualità').toUpperCase()} ({missedKeySession.target_km} km)
            </h3>

            <p className="mt-1.5 text-xs font-medium leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Non risulta completata. Come preferisci riorganizzare il piano per proteggere il recupero senza sovraccaricare?
            </p>

            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                disabled={handlingMissedAction}
                onClick={() => handleResolveMissedKeySession('RECOVER_TODAY')}
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-white transition active:scale-95 cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50 min-h-[44px]"
                style={{ background: 'var(--brand-primary)' }}
              >
                <span>🔄 Recupera Oggi (sostituisci seduta odierna)</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={handlingMissedAction}
                  onClick={() => handleResolveMissedKeySession('SHIFT_TOMORROW')}
                  className="px-3 py-2 rounded-xl text-xs font-bold border transition active:scale-95 cursor-pointer flex items-center justify-center gap-1 min-h-[44px]"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    background: 'var(--bg-card-elevated)',
                    color: 'var(--text-main)'
                  }}
                >
                  <span>📅 Sposta a Domani</span>
                </button>

                <button
                  type="button"
                  disabled={handlingMissedAction}
                  onClick={() => handleResolveMissedKeySession('DROP')}
                  className="px-3 py-2 rounded-xl text-xs font-bold border transition active:scale-95 cursor-pointer flex items-center justify-center gap-1 min-h-[44px]"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    background: 'var(--bg-card-elevated)',
                    color: 'var(--text-muted)'
                  }}
                >
                  <span>⏭️ Salta (Non rincorrere)</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Griglia Responsiva per Schermi Desktop (>= lg: 1024px) */}
      <div className="lg:grid lg:grid-cols-12 lg:gap-6 mt-2">
        {/* Colonna Sinistra (lg:col-span-7): Focus Workout, Check-in & Coach */}
        <div className="lg:col-span-7 space-y-4">
          {/* Box Check-in Mattutino (Stile Athletic con bordo tratteggiato identico ad Obiettivo Gara) */}
          {!morningLogData && (
        <section className="px-6 mt-4">
          <div 
            className="overflow-hidden rounded-[22px] p-5 border border-dashed transition-all animate-fadeIn" 
            style={{ 
              background: 'var(--bg-card)', 
              borderColor: 'var(--border-soft)' 
            }}
          >
            <div className="flex items-center gap-2 text-primary">
              <Sunrise size={16} strokeWidth={2.5} />
              <span className="text-[10px] font-bold uppercase tracking-[0.14em]">Check-in del Risveglio</span>
            </div>
            
            <h3 className="mt-2.5 font-condensed text-[21px] sm:text-[23px] font-bold leading-tight" style={{ color: 'var(--text-main)' }}>
              Registra le sensazioni del mattino
            </h3>
            
            <p className="mt-1.5 text-xs font-medium leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Bastano 30 secondi su qualità del sonno, sensazioni alle gambe, energia e livello di dolore per calibrare i consigli del coach odierno.
            </p>
            
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={savingQuickMorning}
                onClick={handleQuickMorningCheckin}
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-white transition active:scale-95 cursor-pointer shadow-sm flex items-center gap-1.5 disabled:opacity-50"
                style={{ background: 'linear-gradient(135deg, #10B981, #059669)' }}
              >
                <span>{savingQuickMorning ? 'Salvataggio...' : '⚡ Sto Bene, Procedi (1-Tap)'}</span>
              </button>
              
              <button
                type="button"
                onClick={() => setShowMorningModal(true)}
                className="px-3.5 py-2.5 rounded-xl text-xs font-bold border transition active:scale-95 cursor-pointer flex items-center gap-1.5"
                style={{ 
                  borderColor: 'var(--border-subtle)', 
                  background: 'var(--bg-card-elevated)',
                  color: 'var(--text-main)' 
                }}
              >
                <span>Personalizza Dettagli (30s)</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Pannello Espandibile Diario se aperto */}
      {showDiario && (
        <div className="px-6 mt-4 animate-fadeIn">
          <div 
            className="rounded-[22px] p-4 border space-y-3"
            style={{ 
              background: 'var(--bg-card)',
              borderColor: 'var(--border-color)'
            }}
          >
            <div className="flex items-center justify-between border-b pb-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex items-center gap-2">
                <BookOpen size={16} className="text-primary" />
                <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-main)' }}>
                  Diario di Self-Coaching
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowDiario(false)}
                className="w-7 h-7 rounded-full flex items-center justify-center text-xs text-muted hover:text-main cursor-pointer"
              >
                ✕
              </button>
            </div>
            <DiarioRapido onSaved={() => { setShowDiario(false); loadToday(true); }} />
          </div>
        </div>
      )}

      {/* Banner Successo Post-Corsa */}
      {activityLogSuccess && (
        <div className="mx-6 mt-4 bg-emerald-500/15 border border-emerald-500/40 text-emerald-600 dark:text-emerald-400 text-xs sm:text-sm font-bold p-3.5 rounded-2xl flex items-center gap-2 animate-fadeIn">
          <span>✓</span>
          <span>Valutazione seduta registrata con successo nel tuo diario.</span>
        </div>
      )}

      {/* ========================================================
          2. HERO WORKOUT CARD: ATHENA DECISION & COACH O POST-RUN CHECKIN
         ======================================================== */}
      {/* Cold Start Card per nuovo percorso senza sedute a calendario */}
      {!plannedSession && (!decisionData?.planned_sessions || decisionData.planned_sessions.length === 0) && !recentActivity && !todayCompletedSession && (
        <section className="px-6 mt-4">
          <div 
            className="rounded-[22px] p-5 border shadow-sm transition-all animate-fadeIn"
            style={{ 
              background: 'linear-gradient(135deg, rgba(229, 9, 25, 0.08), rgba(59, 130, 246, 0.08))', 
              borderColor: 'var(--brand-primary-ring)' 
            }}
          >
            <div className="flex items-center gap-2" style={{ color: 'var(--brand-primary)' }}>
              <Flag size={16} strokeWidth={2.5} />
              <span className="text-[10px] font-bold uppercase tracking-[0.14em]">Inizio Percorso</span>
            </div>
            
            <h3 className="mt-2 font-condensed text-[24px] font-bold leading-tight" style={{ color: 'var(--text-main)' }}>
              IL TUO PERCORSO INIZIA ORA
            </h3>
            <p className="font-condensed text-[16px] font-bold text-primary mt-0.5">
              Vuoi generare un piano di allenamento?
            </p>
            
            <p className="mt-2 text-xs font-medium leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Costruiamo insieme un blocco guidato di 4 settimane (3 carichi progressivi + 1 scarico automatico), calibrato esattamente sui tuoi giorni settimanali disponibili.
            </p>
            
            <button
              type="button"
              onClick={() => navigate('/plan')}
              className="mt-4 px-4 py-2.5 rounded-xl text-xs font-bold text-white transition active:scale-95 cursor-pointer shadow-md flex items-center gap-2"
              style={{ background: 'linear-gradient(135deg, var(--brand-primary), #E50919)' }}
            >
              <span>🛠️ Genera Piano di Allenamento</span>
            </button>
          </div>
        </section>
      )}

      {recentActivity ? (
        <PostRunCheckinHero
          activity={recentActivity}
          candidateSession={recentActivity.candidatePlannedSession}
          allCandidates={recentActivity.candidateSessions || []}
          linkMode={linkMode}
          setLinkMode={setLinkMode}
          selectedPlannedId={selectedPlannedId}
          setSelectedPlannedId={setSelectedPlannedId}
          actRpe={actRpe}
          setActRpe={setActRpe}
          actWarmupOk={actWarmupOk}
          setActWarmupOk={setActWarmupOk}
          actSentinelTag={actSentinelTag}
          setActSentinelTag={setActSentinelTag}
          shoesList={shoesList}
          selectedShoeId={actShoeId}
          setSelectedShoeId={setActShoeId}
          actNote={actNote}
          setActNote={setActNote}
          saving={savingActivityLog}
          onSubmit={handleSaveActivityFeedback}
          onIgnore={() => setRecentActivity(null)}
          onOpenReport={handleOpenActivityReport}
        />
      ) : (
        <WorkoutHero
          plannedSession={plannedSession}
          decisionData={decisionData}
          decisionSaved={decisionSaved}
          userChoice={userChoice}
          savingDecision={savingDecision}
          completedSession={todayCompletedSession}
          onUnlinkActivity={todayCompletedSession ? handleUnlinkTodaySession : null}
          onOpenReport={todayCompletedSession?.activity ? () => handleOpenActivityReport() : null}
          onSaveDirectDecision={handleSaveDirectDecision}
          onOpenCustomChoice={() => setShowCustomChoice(true)}
          onModifyDecision={() => {
            setDecisionSaved(false);
            setShowCustomChoice(false);
          }}
          onOpenDetails={() => setShowWhyModal(true)}
          onQuickReduceTime={handleQuickReduceToday}
          onPostponeToTomorrow={handlePostponeToTomorrow}
          onToggleTerrainMode={handleToggleTerrainToday}
        />
      )}

      {/* Promemoria compatto per eventuale 2ª seduta in programma oggi (doppia seduta) */}
      {recentActivity && (() => {
        const otherPlannedSessions = (decisionData?.planned_sessions || []).filter(
          s => s.id !== (recentActivity.candidatePlannedSession?.id || selectedPlannedId)
        );
        if (otherPlannedSessions.length === 0) return null;
        const secondSession = otherPlannedSessions[0];
        return (
          <div className="px-6 mt-3 animate-fadeIn">
            <div 
              className="rounded-2xl p-3.5 border flex items-center justify-between"
              style={{ background: 'var(--bg-card-elevated)', borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-primary block">
                  2ª Seduta in Programma
                </span>
                <span className="text-xs font-bold" style={{ color: 'var(--text-main)' }}>
                  {formatPlannedSessionTitle(secondSession)} · {secondSession.target_km} km
                </span>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full card-inner text-muted border border-border/40">
                In programma
              </span>
            </div>
          </div>
        );
      })()}

      {/* Form Personalizzazione Scelta (se cliccato "Altra scelta...") */}
      {showCustomChoice && (
        <div className="px-4 sm:px-6 mt-3 animate-fadeIn">
          <form 
            onSubmit={handleSaveDecision} 
            className="p-4 rounded-[20px] border space-y-3"
            style={{ 
              background: 'var(--bg-card)',
              borderColor: 'var(--border-color)'
            }}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs sm:text-sm font-bold" style={{ color: 'var(--text-main)' }}>
                Personalizza la tua decisione per oggi:
              </span>
              <button
                type="button"
                onClick={() => setShowCustomChoice(false)}
                className="text-xs text-muted hover:text-main p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {[
                'Solo corsa facile (6 km)',
                'Riposo totale',
                'Camminata svelta (4 km)',
                'Mobilità & Core (20 min)'
              ].map((opt, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setUserChoice(opt)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition ${
                    userChoice === opt 
                      ? 'bg-primary text-white' 
                      : 'border border-border text-muted hover:border-primary/50 hover:text-main'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={userChoice}
              onChange={(e) => setUserChoice(e.target.value)}
              required
              placeholder="La tua decisione..."
              className="input-theme w-full p-2.5 text-xs sm:text-sm font-semibold"
            />
            <div className="flex gap-2 pt-1">
              <button
                type="submit"
                disabled={savingDecision}
                className="btn-primary flex-1 h-[42px] text-xs font-bold"
              >
                {savingDecision ? 'Salvataggio...' : 'Salva Scelta'}
              </button>
              <button
                type="button"
                onClick={() => setShowCustomChoice(false)}
                className="px-4 text-xs font-bold text-muted hover:text-main cursor-pointer"
              >
                Annulla
              </button>
            </div>
          </form>
        </div>
      )}
        </div>

        {/* Colonna Destra (lg:col-span-5): Tendenze, Volume & Biomarcatori */}
        <div className="lg:col-span-5 space-y-4 mt-4 lg:mt-0">
          {/* ========================================================
              3. PROGRESS RINGS SETTIMANALI (VOLUME & TEMPO)
             ======================================================== */}
          <ProgressRings weeklyData={weeklyData} />

          {/* ========================================================
              4. FORMA ATLETICA / READINESS CURVE (SPLINE ULTIMI 7 GG)
             ======================================================== */}
          <FormChart fitnessTrends={fitnessTrends} />

          {/* ========================================================
              5. I 5 BIOMARCATORI S1 - S5 (CAPSULE CON BOTTOM SHEET)
             ======================================================== */}
          <BiomarkerCapsules 
            decisionData={decisionData} 
            morningLogData={morningLogData} 
          />
        </div>
      </div>

      {/* Modale Check-in Mattutino */}
      <MorningCheckinModal
        isOpen={showMorningModal}
        onClose={() => setShowMorningModal(false)}
        initialData={morningLogData}
        onSave={handleSaveMorning}
      />

      {/* Modale Trasparenza Regole e Biomarcatori */}
      {showWhyModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn"
        >
          <div 
            className="rounded-[24px] p-6 max-w-md w-full border shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto"
            style={{ 
              background: 'var(--bg-card)',
              borderColor: 'var(--border-color)'
            }}
          >
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--border-subtle)' }}>
              <div>
                <h3 className="font-condensed text-[22px] font-bold" style={{ color: 'var(--text-main)' }}>
                  Calcolo del Consiglio Fisiologico
                </h3>
                <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                  Regole trasparenti e ponderazione segnali S1–S5
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowWhyModal(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-muted hover:text-main text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2.5">
              <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-tertiary)' }}>
                Fattori che determinano il semaforo:
              </span>
              {decisionData?.reasons && decisionData.reasons.length > 0 ? (
                <ul className="space-y-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                  {decisionData.reasons.map((r, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-primary font-bold">•</span>
                      <span>{r}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs italic text-muted">
                  Nessun segnale anomalo rilevato. Parametri fisiologici stabili.
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowWhyModal(false)}
              className="btn-primary w-full h-[46px] text-xs font-bold mt-2"
            >
              Ho capito
            </button>
          </div>
        </div>
      )}

      {/* Modale Storico Decisioni */}
      {showDecisionsLog && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn"
        >
          <div 
            className="rounded-[24px] p-6 max-w-md w-full border shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto"
            style={{ 
              background: 'var(--bg-card)',
              borderColor: 'var(--border-color)'
            }}
          >
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex items-center gap-2">
                <History size={18} className="text-primary" />
                <h3 className="font-condensed text-[20px] font-bold" style={{ color: 'var(--text-main)' }}>
                  Storico Decisioni
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowDecisionsLog(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-muted hover:text-main text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            <DecisionsLog />
          </div>
        </div>
      )}

    </div>
  );
}
