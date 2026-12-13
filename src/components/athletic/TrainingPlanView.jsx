import React, { useState, useEffect, useCallback, Suspense, lazy } from 'react';
import { 
  Flag, 
  Target, 
  ChevronDown, 
  ChevronUp, 
  ChevronLeft, 
  ChevronRight, 
  Plus, 
  SlidersHorizontal, 
  ArrowLeft, 
  Calendar, 
  Clock, 
  Gauge, 
  X, 
  Edit3, 
  Trash2, 
  CalendarDays, 
  Check, 
  Sparkles,
  Zap,
  Layers,
  Link2,
  Unlink,
  Copy
} from 'lucide-react';
import { getActiveTargetGoal } from '../../lib/goals/goalsService';
import { 
  getPlannedSessionsList, 
  savePlannedSession, 
  reschedulePlannedSession, 
  deletePlannedSession,
  getCompletedSessionsMap,
  unlinkPlannedSession,
  linkActivityToPlannedSession,
  getUnlinkedActivities,
  recalibrateFuturePlan
} from '../../lib/trainingPlanService';
import { getWeekBounds, getLocalDateStr, addDays, formatDate } from '../../lib/dateUtils';
import { normalizePaceInput } from '../../lib/formatters';
import { parseWorkoutBlocks, generateIntervalsWorkoutText } from '../../lib/workoutExport';
import TrainingPlanCreatorModal from './TrainingPlanCreatorModal';

const BaseBuildingWizard = lazy(() => import('../BaseBuildingWizard'));

// Configurazione standard dei tipi di seduta con chip visive e palette
const SESSION_TYPES = [
  { 
    id: 'facile', 
    label: 'Facile', 
    subtitle: 'Fondo Lento', 
    emoji: '🏃', 
    color: '#10B981',
    badgeClass: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
  },
  { 
    id: 'soglia', 
    label: 'Soglia', 
    subtitle: 'Soglia Anaerobica', 
    emoji: '🔥', 
    color: '#F97316',
    badgeClass: 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30'
  },
  { 
    id: 'ripetute', 
    label: 'Ripetute', 
    subtitle: 'Intervalli / Fartlek', 
    emoji: '⚡', 
    color: '#3B82F6',
    badgeClass: 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30'
  },
  { 
    id: 'lungo', 
    label: 'Lungo', 
    subtitle: 'Lungo Aerobico', 
    emoji: '⛰️', 
    color: '#8B5CF6',
    badgeClass: 'bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/30'
  },
  { 
    id: 'gara', 
    label: 'Gara', 
    subtitle: 'Gara o Test', 
    emoji: '🏁', 
    color: '#EF4444',
    badgeClass: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
  },
  { 
    id: 'riposo', 
    label: 'Riposo', 
    subtitle: 'Recupero Attivo', 
    emoji: '🛌', 
    color: '#64748B',
    badgeClass: 'bg-slate-500/15 text-slate-600 dark:text-slate-400 border-slate-500/30'
  }
];

function getTypeConfig(typeId) {
  const norm = (typeId || 'facile').toLowerCase();
  return SESSION_TYPES.find(t => t.id === norm) || {
    id: norm,
    label: norm.charAt(0).toUpperCase() + norm.slice(1),
    subtitle: 'Allenamento',
    emoji: '🏃',
    color: 'var(--brand-primary)',
    badgeClass: 'bg-primary/15 text-primary border-primary/30'
  };
}

// Formatta un intervallo settimanale in italiano (es. "12 Mag - 18 Mag 2026")
function formatWeekLabel(startStr, endStr) {
  if (!startStr || !endStr) return '';
  const months = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
  const [sY, sM, sD] = startStr.split('-').map(Number);
  const [eY, eM, eD] = endStr.split('-').map(Number);
  if (sM === eM) {
    return `${sD} - ${eD} ${months[sM - 1]} ${sY}`;
  }
  return `${sD} ${months[sM - 1]} - ${eD} ${months[eM - 1]} ${eY}`;
}

// Formatta una data estesa per la modale (es. "Mercoledì 13 Maggio 2026")
function formatFullDate(dateStr) {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const days = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'];
  const months = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];
  return `${days[dt.getUTCDay()]} ${d} ${months[m - 1]} ${y}`;
}

export default function TrainingPlanView({ onOpenGoals }) {
  const todayStr = getLocalDateStr(new Date());

  // Stato dati obiettivo e sedute
  const [targetGoal, setTargetGoal] = useState(null);
  const [plannedSessions, setPlannedSessions] = useState([]);
  const [completedSessionsMap, setCompletedSessionsMap] = useState({});
  const [loading, setLoading] = useState(true);

  // Navigazione settimanale (0 = settimana corrente, -1 = precedente, +1 = successiva)
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedDayDate, setSelectedDayDate] = useState(null); // Filtro giorno opzionale

  // Toggle per visualizzare a tutto schermo il costruttore del Blocco Base
  const [showBaseBuilding, setShowBaseBuilding] = useState(false);

  // Stato Modale Costruttore Guidato del Piano (Senza Obiettivo 3+1 vs Con Obiettivo 3 Fasi)
  const [showPlanCreator, setShowPlanCreator] = useState(false);

  // Stato Modale Ricalibrazione Ritmi del Piano
  const [showRecalibrateModal, setShowRecalibrateModal] = useState(false);
  const [recalOldPace, setRecalOldPace] = useState('4:45');
  const [recalNewPace, setRecalNewPace] = useState('4:35');
  const [recalibrating, setRecalibrating] = useState(false);
  const [recalResultMsg, setRecalResultMsg] = useState(null);

  // Stato Modale Ibrida Inserimento / Modifica Seduta
  const [showFormModal, setShowFormModal] = useState(false);
  const [formInitialData, setFormInitialData] = useState(null); // null = creazione, oggetto = modifica
  const [formPresetDate, setFormPresetDate] = useState(todayStr);

  // Stato Modale / Bottom Sheet di Riprogrammazione Seduta
  const [selectedSessionForAction, setSelectedSessionForAction] = useState(null);

  // Calcola i limiti della settimana corrente selezionata
  const currentBounds = (() => {
    const base = new Date();
    base.setDate(base.getDate() + weekOffset * 7);
    return getWeekBounds(base);
  })();

  // Caricamento dati della settimana visualizzata
  const loadData = useCallback(async () => {
    try {
      const [goalRes, sessionsRes, completedMapRes] = await Promise.all([
        getActiveTargetGoal().catch(() => null),
        getPlannedSessionsList(currentBounds.week_start, currentBounds.week_end).catch(() => []),
        getCompletedSessionsMap(currentBounds.week_start, currentBounds.week_end).catch(() => ({}))
      ]);
      setTargetGoal(goalRes);
      setPlannedSessions(sessionsRes || []);
      setCompletedSessionsMap(completedMapRes || {});
    } catch (err) {
      console.warn('Errore nel recupero piano di allenamento:', err);
    } finally {
      setLoading(false);
    }
  }, [currentBounds.week_start, currentBounds.week_end]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Ascolta aggiornamenti emessi da altre viste o dal backend agent
  useEffect(() => {
    const handleSessionsUpdated = () => {
      loadData();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('planned-sessions-updated', handleSessionsUpdated);
      return () => {
        window.removeEventListener('planned-sessions-updated', handleSessionsUpdated);
      };
    }
  }, [loadData]);

  // Countdown Gara Reale
  const countdown = (() => {
    if (!targetGoal?.race_date) return null;
    const gDate = new Date(targetGoal.race_date + 'T00:00:00');
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diff = Math.round((gDate - today) / (1000 * 60 * 60 * 24));
    return {
      days: diff >= 0 ? diff : 0,
      name: targetGoal.name || 'Gara Obiettivo',
      pace: targetGoal.target_pace || '4:45/km',
      target: targetGoal.target_time || 'Gara Target'
    };
  })();

  // Genera i 7 giorni (LUN - DOM) per la settimana selezionata
  const weekDays = (() => {
    const dayNames = ['LUN', 'MAR', 'MER', 'GIO', 'VEN', 'SAB', 'DOM'];
    const days = [];
    for (let i = 0; i < 7; i++) {
      const dateStr = addDays(currentBounds.week_start, i);
      const [y, m, d] = dateStr.split('-').map(Number);
      const daySessions = plannedSessions.filter(s => s.date === dateStr);
      const totalKm = daySessions.reduce((acc, s) => acc + (Number(s.target_km) || 0), 0);
      days.push({
        dateStr,
        dayName: dayNames[i],
        dayNum: d,
        isToday: dateStr === todayStr,
        sessions: daySessions,
        hasSession: daySessions.length > 0,
        totalKm: totalKm > 0 ? totalKm.toFixed(totalKm % 1 === 0 ? 0 : 1) : null
      });
    }
    return days;
  })();

  // Calcolo totale km della settimana
  const totalWeeklyKm = plannedSessions.reduce((acc, s) => acc + (Number(s.target_km) || 0), 0);

  // Sedute da mostrare (filtrate per giorno se selezionato, altrimenti tutta la settimana)
  const visibleSessions = selectedDayDate
    ? plannedSessions.filter(s => s.date === selectedDayDate)
    : plannedSessions;

  // Esecuzione ricalibrazione ritmi piano futuro
  const handleRecalibratePlan = async (e) => {
    if (e) e.preventDefault();
    setRecalibrating(true);
    setRecalResultMsg(null);
    try {
      const parsePaceToSec = (p) => {
        const parts = String(p).trim().replace('/km', '').split(':');
        return parseInt(parts[0], 10) * 60 + parseInt(parts[1] || '0', 10);
      };
      const oldSec = parsePaceToSec(recalOldPace);
      const newSec = parsePaceToSec(recalNewPace);
      if (!oldSec || !newSec || oldSec <= 0 || newSec <= 0) {
        setRecalResultMsg('Inserisci ritmi validi (es. 4:45)');
        return;
      }
      const res = await recalibrateFuturePlan(oldSec, newSec, todayStr);
      setRecalResultMsg(`✓ ${res.updatedCount} sedute future ricalibrate con successo!`);
      await loadData();
      setTimeout(() => {
        setShowRecalibrateModal(false);
        setRecalResultMsg(null);
      }, 1500);
    } catch (err) {
      setRecalResultMsg(`Errore: ${err.message || 'operazione fallita'}`);
    } finally {
      setRecalibrating(false);
    }
  };

  // Apertura form per creare seduta
  const handleOpenCreateModal = (presetDate = null) => {
    setFormInitialData(null);
    setFormPresetDate(presetDate || (weekOffset === 0 ? todayStr : currentBounds.week_start));
    setShowFormModal(true);
  };

  // Apertura form in modalità modifica
  const handleOpenEditModal = (session) => {
    setSelectedSessionForAction(null); // Chiudi la modale di azione
    setFormInitialData(session);
    setFormPresetDate(session.date);
    setShowFormModal(true);
  };

  // Se l'utente ha richiesto la costruzione del blocco base a tutto schermo
  if (showBaseBuilding) {
    return (
      <div className="px-4 sm:px-6 pt-5 pb-16 animate-fadeIn">
        <button
          onClick={() => {
            setShowBaseBuilding(false);
            loadData();
          }}
          className="mb-4 flex items-center gap-1.5 text-xs font-bold cursor-pointer transition active:scale-95"
          style={{ color: 'var(--brand-primary)' }}
        >
          <ArrowLeft size={14} />
          <span>Torna al Piano</span>
        </button>

        <Suspense fallback={
          <div className="py-20 text-center text-xs text-muted">
            Caricamento Costruttore Blocco Base...
          </div>
        }>
          <BaseBuildingWizard
            onPlanActivated={() => {
              setShowBaseBuilding(false);
              loadData();
            }}
          />
        </Suspense>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse px-4 sm:px-6 pt-5">
        <div className="h-8 w-44 rounded-xl" style={{ background: 'var(--bg-card)' }}></div>
        <div className="h-36 w-full rounded-[22px]" style={{ background: 'var(--bg-card)' }}></div>
        <div className="h-24 w-full rounded-[22px]" style={{ background: 'var(--bg-card)' }}></div>
      </div>
    );
  }

  return (
    <div className="px-4 sm:px-6 pt-5 pb-20 animate-fadeIn space-y-6">
      {/* Intestazione Principale */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-primary">Athena Coach · Piano</p>
          <h1 className="mt-1 font-condensed text-[28px] sm:text-[32px] font-bold leading-none" style={{ color: 'var(--text-main)' }}>
            Piano di Allenamento
          </h1>
          <p className="mt-1 text-[11px] sm:text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
            Microciclo settimanale, gestione uscite e periodizzazione
          </p>
        </div>

        {/* Pulsanti Azione Primaria (Costruisci Piano, Ricalibra e Nuova Seduta) */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            onClick={() => setShowRecalibrateModal(true)}
            className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold border transition active:scale-95 cursor-pointer shadow-xs"
            style={{ 
              background: 'var(--bg-card)', 
              borderColor: 'var(--border-soft)',
              color: 'var(--text-main)' 
            }}
            title="Ricalibra i ritmi target delle sedute future in base al tuo nuovo ritmo"
          >
            <Gauge size={14} className="text-amber-500" />
            <span className="hidden sm:inline">Ricalibra Ritmi</span>
            <span className="sm:hidden">Ricalibra</span>
          </button>

          <button
            onClick={() => setShowPlanCreator(true)}
            className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold border transition active:scale-95 cursor-pointer shadow-xs"
            style={{ 
              background: 'var(--bg-card)', 
              borderColor: 'var(--border-soft)',
              color: 'var(--text-main)' 
            }}
            title="Costruisci o personalizza il piano di allenamento"
          >
            <Layers size={14} className="text-primary" />
            <span className="hidden sm:inline">Costruisci Piano</span>
            <span className="sm:hidden">Costruisci</span>
          </button>

          <button
            onClick={() => handleOpenCreateModal()}
            className="btn-primary py-2 px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-md active:scale-95 transition"
            title="Inserisci seduta da piano offline o manuale"
          >
            <Plus size={14} />
            <span>Nuova Seduta</span>
          </button>
        </div>
      </div>

      {/* 1. Smart Summary Bar (Compatta ed Elegante) */}
      {countdown ? (
        <section 
          className="rounded-[20px] p-3.5 sm:p-4 border shadow-xs flex items-center justify-between gap-3 transition hover:shadow-sm" 
          style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl flex items-center justify-center bg-primary/10 text-primary shrink-0">
              <Flag size={18} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-condensed text-base sm:text-lg font-bold truncate" style={{ color: 'var(--text-main)' }}>
                  {countdown.name}
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/15 text-primary">
                  D-{countdown.days} gg
                </span>
              </div>
              <p className="text-[11px] font-semibold text-muted truncate">
                Target: {countdown.target} · {countdown.pace} · <strong className="text-main">{totalWeeklyKm > 0 ? `${totalWeeklyKm.toFixed(1)} km` : '0 km'}</strong> previsti
              </p>
            </div>
          </div>

          <button
            onClick={() => { if (onOpenGoals) onOpenGoals(); }}
            className="px-3 py-1.5 rounded-xl text-xs font-bold border transition active:scale-95 cursor-pointer shrink-0"
            style={{ 
              borderColor: 'var(--border-soft)', 
              background: 'var(--bg-card-elevated)', 
              color: 'var(--text-main)' 
            }}
          >
            <span className="hidden sm:inline">Modifica Gara</span>
            <span className="sm:hidden">Gara</span>
          </button>
        </section>
      ) : (
        <section 
          className="rounded-[20px] p-3.5 sm:p-4 border shadow-xs flex items-center justify-between gap-3" 
          style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-2xl flex items-center justify-center bg-emerald-500/10 text-emerald-600 shrink-0">
              <Layers size={17} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-condensed text-sm sm:text-base font-bold text-main">
                  Costruzione Base Continua
                </span>
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  Schema 3+1
                </span>
              </div>
              <p className="text-[11px] font-semibold text-muted">
                {totalWeeklyKm > 0 ? `${totalWeeklyKm.toFixed(1)} km programmati questa settimana` : 'Nessun piano attivo per questa settimana'}
              </p>
            </div>
          </div>

          <button
            onClick={() => setShowPlanCreator(true)}
            className="px-3 py-1.5 rounded-xl text-xs font-bold border transition active:scale-95 cursor-pointer shrink-0 text-primary"
            style={{ borderColor: 'var(--border-soft)', background: 'var(--bg-card-elevated)' }}
          >
            Configura
          </button>
        </section>
      )}

      {/* Riconoscimento Automatico: Card Transizione Fine Blocco */}
      {weekOffset === 0 && plannedSessions.length > 0 && plannedSessions.some(s => s.description?.toLowerCase().includes('scarico') || s.type === 'test') && (
        <section 
          className="rounded-[20px] p-4 border border-emerald-500/30 bg-emerald-500/5 flex items-center justify-between gap-3 animate-fadeIn"
        >
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-bold text-xs">
              <Sparkles size={14} />
              <span>Settimana di Scarico / Fine Blocco 3+1</span>
            </div>
            <p className="text-[11px] text-muted">
              Il tuo corpo sta assimilando il carico. Puoi attivare il blocco successivo con il nuovo volume consolidato!
            </p>
          </div>
          <button
            onClick={() => setShowPlanCreator(true)}
            className="px-3 py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition active:scale-95 cursor-pointer shrink-0 shadow-xs"
          >
            🚀 Nuovo Blocco
          </button>
        </section>
      )}

      {/* 3. Sezione Calendario & Griglia Settimanale a 7 Giorni */}
      <section className="space-y-4">
        {/* Barra di Navigazione Settimana */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card p-3.5 rounded-[20px] border" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-card)' }}>
          <div className="flex items-center justify-between sm:justify-start gap-2">
            <div className="flex items-center gap-1">
              <button
                onClick={() => setWeekOffset(prev => prev - 1)}
                className="w-8 h-8 rounded-xl flex items-center justify-center border transition active:scale-95 cursor-pointer"
                style={{ borderColor: 'var(--border-soft)', background: 'var(--bg-card-elevated)', color: 'var(--text-main)' }}
                title="Settimana precedente"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                onClick={() => setWeekOffset(prev => prev + 1)}
                className="w-8 h-8 rounded-xl flex items-center justify-center border transition active:scale-95 cursor-pointer"
                style={{ borderColor: 'var(--border-soft)', background: 'var(--bg-card-elevated)', color: 'var(--text-main)' }}
                title="Settimana successiva"
              >
                <ChevronRight size={16} />
              </button>
            </div>

            <div className="text-left">
              <div className="flex items-center gap-2">
                <span className="font-condensed text-base sm:text-lg font-bold" style={{ color: 'var(--text-main)' }}>
                  {formatWeekLabel(currentBounds.week_start, currentBounds.week_end)}
                </span>
                {weekOffset === 0 && (
                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-primary/15 text-primary">
                    Corrente
                  </span>
                )}
              </div>
              <p className="text-[10px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                {plannedSessions.length} sedute {totalWeeklyKm > 0 && `· ${totalWeeklyKm.toFixed(1)} km previsti`}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            {weekOffset !== 0 && (
              <button
                onClick={() => {
                  setWeekOffset(0);
                  setSelectedDayDate(null);
                }}
                className="px-2.5 py-1 text-[11px] font-bold rounded-lg border transition active:scale-95 cursor-pointer"
                style={{ borderColor: 'var(--border-soft)', color: 'var(--text-muted)', background: 'var(--bg-card-elevated)' }}
              >
                Oggi
              </button>
            )}

            <button
              onClick={() => handleOpenCreateModal()}
              className="btn-primary py-1.5 px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95"
            >
              <Plus size={14} />
              <span>Nuova Seduta</span>
            </button>
          </div>
        </div>

        {/* Griglia Settimanale Interattiva a 7 Giorni (LUN - DOM) */}
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
          {weekDays.map((day) => {
            const isSelected = selectedDayDate === day.dateStr;
            const primarySession = day.sessions[0];
            const typeCfg = primarySession ? getTypeConfig(primarySession.type) : null;

            return (
              <div
                key={day.dateStr}
                onClick={() => {
                  if (!day.hasSession) {
                    // Tap su giorno vuoto -> apre form preimpostato
                    handleOpenCreateModal(day.dateStr);
                  } else {
                    // Tap su giorno con seduta -> attiva/disattiva filtro
                    setSelectedDayDate(isSelected ? null : day.dateStr);
                  }
                }}
                className={`flex flex-col items-center justify-between p-2 rounded-[16px] transition-all cursor-pointer select-none min-h-[76px] sm:min-h-[84px] active:scale-95 border ${
                  isSelected 
                    ? 'ring-2 ring-primary border-primary shadow-sm' 
                    : day.isToday 
                      ? 'border-primary/80 bg-primary/5' 
                      : 'border-border hover:border-slate-400 dark:hover:border-slate-600'
                }`}
                style={{ 
                  background: isSelected 
                    ? 'var(--bg-card-elevated)' 
                    : day.isToday 
                      ? 'rgba(229, 9, 25, 0.05)' 
                      : 'var(--bg-card)'
                }}
                title={day.hasSession ? `Visualizza sedute del ${day.dateStr}` : `Aggiungi seduta per ${day.dayName} ${day.dayNum}`}
              >
                {/* Nome Giorno */}
                <div className="flex items-center gap-1">
                  <span className={`text-[9px] sm:text-[10px] font-bold ${day.isToday ? 'text-primary font-black' : ''}`} style={{ color: day.isToday ? 'var(--brand-primary)' : 'var(--text-tertiary)' }}>
                    {day.dayName}
                  </span>
                  {day.isToday && (
                    <span className="w-1 h-1 rounded-full bg-primary" />
                  )}
                </div>

                {/* Numero Giorno */}
                <span className="font-condensed text-[16px] sm:text-[18px] font-bold leading-none my-1" style={{ color: 'var(--text-main)' }}>
                  {day.dayNum}
                </span>

                {/* Indicatore Stato: Seduta programmata (pallino + km) o icona '+' discreta */}
                <div className="w-full flex flex-col items-center justify-center min-h-[22px]">
                  {day.hasSession ? (
                    <div className="flex flex-col items-center w-full">
                      <span 
                        className="w-2 h-2 rounded-full mb-0.5" 
                        style={{ background: typeCfg?.color || 'var(--brand-primary)' }} 
                      />
                      <span className="text-[9px] font-extrabold truncate max-w-full leading-none" style={{ color: 'var(--text-muted)' }}>
                        {day.totalKm ? `${day.totalKm}k` : (primarySession.type === 'riposo' ? 'OFF' : '1s')}
                      </span>
                    </div>
                  ) : (
                    <div className="w-5 h-5 rounded-full flex items-center justify-center text-muted hover:text-primary transition group">
                      <Plus size={11} strokeWidth={2.5} />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Barra Filtro Giorno Attivo (se selezionato) */}
        {selectedDayDate && (
          <div className="flex items-center justify-between px-3 py-2 rounded-xl text-xs bg-card border" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-card)' }}>
            <span className="text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>
              Filtro attivo: <strong className="text-primary">{formatFullDate(selectedDayDate)}</strong>
            </span>
            <button
              onClick={() => setSelectedDayDate(null)}
              className="text-[10px] font-bold uppercase tracking-wider text-primary hover:underline cursor-pointer"
            >
              Mostra tutta la settimana
            </button>
          </div>
        )}

        {/* 4. Elenco delle Card Sedute Programmate */}
        {plannedSessions.length === 0 ? (
          /* Empty State Senza CSV con Unica Hero CTA Chiara */
          <div 
            className="rounded-[22px] p-7 text-center border border-dashed space-y-4 my-2"
            style={{ background: 'var(--bg-card)', borderColor: 'var(--border-soft)' }}
          >
            <div className="w-13 h-13 rounded-2xl mx-auto flex items-center justify-center text-primary bg-primary/10">
              <Calendar size={26} />
            </div>
            <div className="max-w-md mx-auto">
              <h3 className="text-base font-bold" style={{ color: 'var(--text-main)' }}>
                Nessun allenamento programmato per questa settimana
              </h3>
              <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Pianifica le tue sedute per strutturare il carico, bilanciare i lavori di qualità e preparare i tuoi obiettivi.
              </p>
            </div>
            <div className="pt-2">
              <button
                onClick={() => handleOpenCreateModal()}
                className="btn-primary px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-primary/20 transition active:scale-95"
              >
                <Plus size={15} strokeWidth={2.5} />
                <span>+ Pianifica un Allenamento</span>
              </button>
            </div>
          </div>
        ) : visibleSessions.length === 0 ? (
          <div className="rounded-[18px] p-6 text-center border border-dashed text-xs text-muted" style={{ background: 'var(--bg-card)', borderColor: 'var(--border-soft)' }}>
            Nessuna seduta programmata per questo giorno specifico.
            <div className="mt-2.5">
              <button
                onClick={() => handleOpenCreateModal(selectedDayDate)}
                className="btn-primary px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={13} />
                <span>Pianifica seduta qui</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {visibleSessions.map((session) => {
              const completedInfo = completedSessionsMap[session.id] || null;
              const typeCfg = getTypeConfig(session.type);
              const [y, m, d] = session.date.split('-').map(Number);
              const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
              const dayNames = ['DOM', 'LUN', 'MAR', 'MER', 'GIO', 'VEN', 'SAB'];
              const dayLabel = dayNames[dt.getUTCDay()];
              // Estrazione eventuale ritmo target inserito esplicitamente [Ritmo: ...]
              let explicitPace = null;
              let cleanDesc = session.description || '';
              const paceTagMatch = cleanDesc.match(/\[Ritmo:\s*([^\]]+)\]/i);
              if (paceTagMatch) {
                explicitPace = normalizePaceInput(paceTagMatch[1]);
                cleanDesc = cleanDesc.replace(/\[Ritmo:\s*[^\]]+\]\s*/i, '').trim();
              }
              const displayTitle = cleanDesc || typeCfg.subtitle || typeCfg.label;

              // Calcolo passo medio stimato se min e km sono disponibili
              const computedPace = explicitPace 
                ? `${explicitPace}/km` 
                : (session.target_min && session.target_km && session.target_km > 0
                    ? `${Math.floor(session.target_min / session.target_km)}:${Math.round((session.target_min / session.target_km % 1) * 60).toString().padStart(2, '0')}/km`
                    : null);

              return (
                <div
                  key={session.id}
                  onClick={() => setSelectedSessionForAction(session)}
                  className={`rounded-[18px] p-3.5 sm:p-4 border transition-all cursor-pointer hover:shadow-md active:scale-[0.99] group relative ${
                    completedInfo ? 'border-emerald-500/40 bg-emerald-500/[0.04]' : ''
                  }`}
                  style={{ 
                    background: completedInfo ? undefined : 'var(--bg-card)',
                    borderColor: completedInfo ? undefined : 'var(--border-subtle)'
                  }}
                >
                  <div className="flex items-start gap-3">
                    {/* Badge Data */}
                    <div 
                      className={`flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl border ${
                        completedInfo ? 'border-emerald-500/40 bg-emerald-500/10' : ''
                      }`}
                      style={{ 
                        background: completedInfo ? undefined : 'var(--bg-card-elevated)',
                        borderColor: completedInfo ? undefined : 'var(--border-subtle)'
                      }}
                    >
                      <span className="text-[9px] font-extrabold uppercase leading-none" style={{ color: completedInfo ? '#10B981' : 'var(--text-tertiary)' }}>
                        {dayLabel}
                      </span>
                      <span className="font-condensed text-[18px] font-bold leading-none mt-0.5" style={{ color: 'var(--text-main)' }}>
                        {d}
                      </span>
                    </div>

                    {/* Dettagli Centrali */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${typeCfg.badgeClass}`}>
                          <span>{typeCfg.emoji}</span>
                          <span>{typeCfg.label}</span>
                        </span>

                        {completedInfo && (
                          <span className="inline-flex items-center gap-1 text-[9px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/40">
                            ✓ Svolta
                          </span>
                        )}

                        {session.is_key_session && (
                          <span className="inline-flex items-center gap-1 text-[9px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                            ⭐ Chiave
                          </span>
                        )}

                        {session.expected_rpe && !completedInfo && (
                          <span className="text-[10px] font-bold text-muted ml-auto hidden sm:inline-block">
                            RPE: <strong className="text-main">{session.expected_rpe}/10</strong>
                          </span>
                        )}
                      </div>

                      <h3 className="mt-1.5 text-xs sm:text-sm font-bold truncate" style={{ color: 'var(--text-main)' }}>
                        {displayTitle}
                      </h3>

                      {/* Metriche Rapide (Km, Min, Ritmo) */}
                      <div className="mt-1 flex items-center gap-2 sm:gap-3 text-[11px] font-semibold flex-wrap" style={{ color: 'var(--text-muted)' }}>
                        {session.target_km != null && (
                          <span className="font-bold text-main">
                            {session.target_km} km
                          </span>
                        )}

                        {session.target_min != null && (
                          <>
                            <span>·</span>
                            <span>{session.target_min} min</span>
                          </>
                        )}

                        {computedPace && (
                          <>
                            <span>·</span>
                            <span className="font-condensed text-[13px] font-bold" style={{ color: 'var(--text-main)' }}>
                              {computedPace}
                            </span>
                          </>
                        )}

                        {session.expected_rpe && !completedInfo && (
                          <span className="sm:hidden ml-auto text-[10px] text-muted">
                            RPE {session.expected_rpe}
                          </span>
                        )}
                      </div>

                      {/* Metriche Effettive se Svolta & Collegata */}
                      {completedInfo && (
                        <div className="mt-2 pt-2 border-t flex items-center justify-between text-[11px]" style={{ borderColor: 'var(--border-subtle)' }}>
                          <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-bold">
                            <Check size={12} strokeWidth={3} />
                            <span>Effettivi: {completedInfo.actualKm} km</span>
                            {completedInfo.actualPace && <span>@ {completedInfo.actualPace}</span>}
                            {completedInfo.actualMin && <span>({completedInfo.actualMin}')</span>}
                          </div>
                          <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                            RPE {completedInfo.actualRpe}/10
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Trigger Riprogrammazione / Dettagli */}
                    <div className="shrink-0 flex items-center self-center text-muted group-hover:text-primary transition">
                      <span className="text-[10px] font-bold hidden sm:inline-block mr-1">Gestisci</span>
                      <ChevronRight size={16} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 5. Modale / Bottom Sheet di Riprogrammazione Seduta */}
      {selectedSessionForAction && (
        <RescheduleActionModal
          session={selectedSessionForAction}
          completedInfo={completedSessionsMap[selectedSessionForAction.id] || null}
          weekBounds={currentBounds}
          onClose={() => setSelectedSessionForAction(null)}
          onEdit={() => handleOpenEditModal(selectedSessionForAction)}
          onRescheduled={async () => {
            setSelectedSessionForAction(null);
            await loadData();
          }}
          onDeleted={async () => {
            setSelectedSessionForAction(null);
            await loadData();
          }}
          onUpdated={async () => {
            setSelectedSessionForAction(null);
            await loadData();
          }}
        />
      )}

      {/* 6. Modale Ibrida Inserimento / Modifica Seduta */}
      {showFormModal && (
        <HybridSessionFormModal
          initialSession={formInitialData}
          presetDate={formPresetDate}
          onClose={() => {
            setShowFormModal(false);
            setFormInitialData(null);
          }}
          onSaved={async () => {
            setShowFormModal(false);
            setFormInitialData(null);
            await loadData();
          }}
        />
      )}

      {/* 7. Modale Costruttore Guidato del Piano (Senza Obiettivo 3+1 o Gara a 3 Fasi) */}
      {showPlanCreator && (
        <TrainingPlanCreatorModal
          onClose={() => setShowPlanCreator(false)}
          onPlanCreated={async () => {
            setShowPlanCreator(false);
            await loadData();
          }}
        />
      )}

      {/* 8. Modale Ricalibrazione Ritmi del Piano a Cascata */}
      {showRecalibrateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn">
          <div 
            className="w-full max-w-sm rounded-2xl border p-5 shadow-2xl relative"
            style={{ 
              background: 'var(--bg-card)', 
              borderColor: 'var(--border-subtle)' 
            }}
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Gauge size={18} className="text-amber-500" />
                <h3 className="font-condensed text-lg font-bold" style={{ color: 'var(--text-main)' }}>
                  Ricalibra Ritmi Futuri
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowRecalibrateModal(false)}
                className="w-7 h-7 rounded-full flex items-center justify-center text-xs text-muted hover:text-main cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-muted leading-relaxed mb-4">
              Hai completato un test o migliorato il tuo ritmo? Aggiorna proporzionalmente i ritmi target di tutte le sedute future del piano a partire da oggi.
            </p>

            <form onSubmit={handleRecalibratePlan} className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-muted uppercase tracking-wider mb-1">
                  Passo di Riferimento Precedente
                </label>
                <input
                  type="text"
                  value={recalOldPace}
                  onChange={(e) => setRecalOldPace(e.target.value)}
                  placeholder="4:45"
                  className="w-full px-3 py-2 rounded-xl text-sm font-condensed font-bold border"
                  style={{ 
                    background: 'var(--bg-card-elevated)', 
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-main)'
                  }}
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-muted uppercase tracking-wider mb-1">
                  Nuovo Passo di Riferimento
                </label>
                <input
                  type="text"
                  value={recalNewPace}
                  onChange={(e) => setRecalNewPace(e.target.value)}
                  placeholder="4:35"
                  className="w-full px-3 py-2 rounded-xl text-sm font-condensed font-bold border"
                  style={{ 
                    background: 'var(--bg-card-elevated)', 
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-main)'
                  }}
                  required
                />
              </div>

              {recalResultMsg && (
                <div className={`p-2.5 rounded-xl text-xs font-semibold ${
                  recalResultMsg.startsWith('✓') ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'
                }`}>
                  {recalResultMsg}
                </div>
              )}

              <div className="pt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowRecalibrateModal(false)}
                  className="flex-1 py-2.5 rounded-xl text-xs font-bold border cursor-pointer transition active:scale-95"
                  style={{ 
                    borderColor: 'var(--border-subtle)',
                    background: 'var(--bg-card-elevated)',
                    color: 'var(--text-muted)'
                  }}
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={recalibrating}
                  className="flex-1 py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer transition active:scale-95 disabled:opacity-50"
                  style={{ background: 'var(--brand-primary)' }}
                >
                  {recalibrating ? 'Ricalibrazione...' : 'Aggiorna Piano'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Modale / Bottom Sheet di Riprogrammazione e Gestione Seduta
 * Permette di:
 * 1. Spostare rapidamente la data (reschedulePlannedSession)
 * 2. Modificare tutti i campi della seduta (apre HybridSessionFormModal)
 * 3. Eliminare la seduta con conferma (deletePlannedSession)
 */
function RescheduleActionModal({ 
  session, 
  completedInfo, 
  weekBounds, 
  onClose, 
  onEdit, 
  onRescheduled, 
  onDeleted, 
  onUpdated 
}) {
  const [newDate, setNewDate] = useState(session.date);
  const [submitting, setSubmitting] = useState(false);
  const [showLinkSelector, setShowLinkSelector] = useState(false);
  const [loadingUnlinked, setLoadingUnlinked] = useState(false);
  const [unlinkedActivities, setUnlinkedActivities] = useState([]);
  const [copied, setCopied] = useState(false);
  const typeCfg = getTypeConfig(session.type);

  const workoutBlocks = session ? parseWorkoutBlocks(session) : null;

  const handleCopyWorkout = async () => {
    if (!session) return;
    const text = generateIntervalsWorkoutText(session);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.warn('Errore copia appunti:', err);
    }
  };

  // Azione Sposta Data
  const handleReschedule = async () => {
    if (!newDate || newDate === session.date) {
      alert('Seleziona una data diversa da quella attuale');
      return;
    }
    setSubmitting(true);
    try {
      await reschedulePlannedSession(session.id, newDate);
      onRescheduled();
    } catch (err) {
      alert(`Errore nello spostamento: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  // Azione Elimina Seduta
  const handleDelete = async () => {
    const confirmDelete = window.confirm(
      `Confermi l'eliminazione della seduta ${typeCfg.label} del ${formatDate(session.date)}?`
    );
    if (!confirmDelete) return;

    setSubmitting(true);
    try {
      await deletePlannedSession(session.id);
      onDeleted();
    } catch (err) {
      alert(`Errore nell'eliminazione: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  // Azione Disaccoppia Attività
  const handleUnlink = async () => {
    const confirmUnlink = window.confirm(
      'Vuoi scollegare l\'attività sincronizzata da questa seduta pianificata? La seduta tornerà da svolgere e l\'uscita resterà nel tuo storico come corsa libera.'
    );
    if (!confirmUnlink) return;

    setSubmitting(true);
    try {
      await unlinkPlannedSession(session.id);
      if (onUpdated) onUpdated();
      else onRescheduled();
    } catch (err) {
      alert(`Errore nello scollegamento: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  // Toggle e Caricamento Attività Non Collegate
  const handleToggleLinkSelector = async () => {
    const nextState = !showLinkSelector;
    setShowLinkSelector(nextState);
    if (nextState && unlinkedActivities.length === 0) {
      setLoadingUnlinked(true);
      try {
        const acts = await getUnlinkedActivities(weekBounds?.week_start, weekBounds?.week_end);
        setUnlinkedActivities(acts || []);
      } catch (err) {
        console.warn('Errore caricamento attività:', err);
      } finally {
        setLoadingUnlinked(false);
      }
    }
  };

  // Associazione manuale a posteriori
  const handleLinkActivity = async (activityId) => {
    setSubmitting(true);
    try {
      await linkActivityToPlannedSession({
        activityId,
        plannedId: session.id,
        rpe: session.expected_rpe || 5,
        warmupOk: true
      });
      if (onUpdated) onUpdated();
      else onRescheduled();
    } catch (err) {
      alert(`Errore nel collegamento: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div 
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 z-50 animate-fadeIn"
    >
      <div 
        className="w-full max-w-md rounded-t-[28px] sm:rounded-[24px] p-5 sm:p-6 border shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto"
        style={{ background: 'var(--bg-card)', borderColor: 'var(--border-color)' }}
      >
        {/* Grab bar touch ergonomica per mobile */}
        <div className="w-10 h-1 rounded-full mx-auto mb-2 bg-slate-300 dark:bg-slate-700 sm:hidden" />

        {/* Intestazione Seduta */}
        <div className="flex items-start justify-between border-b pb-3.5" style={{ borderColor: 'var(--border-subtle)' }}>
          <div>
            <div className="flex items-center gap-1.5 mb-1">
              <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${typeCfg.badgeClass}`}>
                <span>{typeCfg.emoji}</span>
                <span>{typeCfg.label}</span>
              </span>
              {completedInfo && (
                <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/40">
                  ✓ Svolta
                </span>
              )}
              {session.is_key_session && (
                <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400">
                  ⭐ Chiave
                </span>
              )}
            </div>
            {(() => {
              let cleanDesc = session.description || '';
              const m = cleanDesc.match(/\[Ritmo:\s*([^\]]+)\]/i);
              if (m) cleanDesc = cleanDesc.replace(/\[Ritmo:\s*[^\]]+\]\s*/i, '').trim();
              return (
                <h3 className="font-condensed text-[20px] font-bold leading-tight" style={{ color: 'var(--text-main)' }}>
                  {cleanDesc || typeCfg.subtitle || typeCfg.label}
                </h3>
              );
            })()}
            <p className="text-[11px] font-semibold text-muted mt-0.5">
              Programmata per: <strong className="text-main">{formatFullDate(session.date)}</strong>
            </p>
          </div>

          <button
            onClick={onClose}
            className="w-7 h-7 rounded-full flex items-center justify-center text-muted hover:text-main cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Metriche Sintetiche */}
        <div className="grid grid-cols-3 gap-2 py-1 text-center">
          <div className="p-2 rounded-xl" style={{ background: 'var(--bg-card-elevated)' }}>
            <span className="text-[9px] font-bold uppercase tracking-wider text-muted block">Km Target</span>
            <span className="font-condensed text-base font-bold text-main">{session.target_km || '—'}</span>
          </div>
          <div className="p-2 rounded-xl" style={{ background: 'var(--bg-card-elevated)' }}>
            <span className="text-[9px] font-bold uppercase tracking-wider text-muted block">Durata</span>
            <span className="font-condensed text-base font-bold text-main">{session.target_min ? `${session.target_min}'` : '—'}</span>
          </div>
          <div className="p-2 rounded-xl" style={{ background: 'var(--bg-card-elevated)' }}>
            <span className="text-[9px] font-bold uppercase tracking-wider text-muted block">RPE</span>
            <span className="font-condensed text-base font-bold text-main">{session.expected_rpe ? `${session.expected_rpe}/10` : '—'}</span>
          </div>
        </div>

        {/* Struttura Allenamento e Copia per Orologio */}
        {session && session.type !== 'riposo' && (
          <div className="p-3.5 rounded-2xl border space-y-2 text-xs" style={{ background: 'var(--bg-card-elevated)', borderColor: 'var(--border-subtle)' }}>
            <div className="flex items-center justify-between">
              <span className="font-bold text-[11px] uppercase tracking-wider text-muted">
                {workoutBlocks?.isInterval ? '⚡ Struttura Intervalli' : '🏃 Struttura Corsa'}
              </span>
              <button
                type="button"
                onClick={handleCopyWorkout}
                className="text-[11px] font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer transition active:scale-95"
                title="Copia negli appunti la struttura dell'allenamento"
              >
                {copied ? (
                  <>
                    <Check size={12} className="text-emerald-400" />
                    <span className="text-emerald-400 font-bold">Copiato! ✓</span>
                  </>
                ) : (
                  <>
                    <Copy size={12} />
                    <span>Copia per Orologio</span>
                  </>
                )}
              </button>
            </div>

            {workoutBlocks?.isInterval ? (
              <>
                <div className="grid grid-cols-3 gap-2 text-center pt-0.5">
                  <div className="p-2 rounded-lg bg-black/10 dark:bg-black/30">
                    <span className="text-[9px] text-muted block font-semibold">Risc</span>
                    <span className="font-condensed font-bold text-xs">{workoutBlocks.warmup.distanceKm} km</span>
                  </div>
                  <div className="p-2 rounded-lg bg-primary/15 border border-primary/30">
                    <span className="text-[9px] text-primary block font-bold">Lavoro</span>
                    <span className="font-condensed font-bold text-xs text-main">
                      {workoutBlocks.mainSet.reps}x {workoutBlocks.mainSet.workFraction}
                    </span>
                    <span className="text-[9px] block opacity-90 text-main">@ {workoutBlocks.mainSet.workPace}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-black/10 dark:bg-black/30">
                    <span className="text-[9px] text-muted block font-semibold">Defat</span>
                    <span className="font-condensed font-bold text-xs">{workoutBlocks.cooldown.distanceKm} km</span>
                  </div>
                </div>
                <div className="text-[10px] text-muted text-center pt-0.5">
                  Recupero: <strong className="text-main">{workoutBlocks.mainSet.recoveryTime}</strong> ({workoutBlocks.mainSet.recoveryHint})
                </div>
              </>
            ) : (
              <p className="text-[11px] text-muted">
                Passo target consigliato: <strong className="text-main">{workoutBlocks?.mainSet?.workPace || '—'}</strong>
              </p>
            )}
          </div>
        )}

        {/* SEZIONE 1: ATTIVITÀ COLLEGATA & DISACCOPPIAMENTO (SE COMPLETATA) */}
        {completedInfo ? (
          <div className="p-3.5 rounded-2xl border space-y-2.5 bg-emerald-500/10 border-emerald-500/30">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-extrabold text-xs">
                <Check size={14} strokeWidth={2.5} />
                <span>Attività Svolta & Collegata</span>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
                RPE {completedInfo.actualRpe}/10
              </span>
            </div>

            <div className="text-xs font-semibold text-main">
              <p className="font-bold truncate">{completedInfo.activity?.name || 'Corsa Registrata'}</p>
              <p className="text-[11px] text-muted mt-0.5">
                {completedInfo.actualKm} km {completedInfo.actualPace ? `· ${completedInfo.actualPace}` : ''} {completedInfo.actualMin ? `· ${completedInfo.actualMin} min` : ''}
                {completedInfo.actualHr ? ` · ${completedInfo.actualHr} bpm` : ''}
              </p>
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={handleUnlink}
              className="w-full py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border border-amber-500/40 text-amber-600 dark:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 transition active:scale-95 cursor-pointer mt-1"
            >
              <Unlink size={13} />
              <span>Scollega questa attività (Disaccoppia)</span>
            </button>
          </div>
        ) : (
          /* SEZIONE 1B: COLLEGAMENTO RETROATTIVO A CORSA REGISTRATA */
          <div className="p-3.5 rounded-2xl border space-y-2.5" style={{ background: 'var(--bg-card-elevated)', borderColor: 'var(--border-subtle)' }}>
            <button
              type="button"
              onClick={handleToggleLinkSelector}
              className="w-full flex items-center justify-between text-xs font-bold text-main cursor-pointer"
            >
              <span className="flex items-center gap-1.5 text-primary">
                <Link2 size={14} strokeWidth={2.2} />
                <span>Collega a una corsa già registrata...</span>
              </span>
              {showLinkSelector ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>

            {showLinkSelector && (
              <div className="space-y-2 pt-2 border-t animate-fadeIn" style={{ borderColor: 'var(--border-subtle)' }}>
                {loadingUnlinked ? (
                  <p className="text-[11px] text-muted py-2 text-center">Ricerca attività disponibili...</p>
                ) : unlinkedActivities.length === 0 ? (
                  <p className="text-[11px] text-muted py-1">Nessuna attività non collegata trovata per questa settimana.</p>
                ) : (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                    {unlinkedActivities.map(act => (
                      <div
                        key={act.id}
                        className="p-2 rounded-xl border flex items-center justify-between text-xs"
                        style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                      >
                        <div className="min-w-0 pr-2">
                          <p className="font-bold text-main truncate">{act.name || 'Corsa'} ({formatDate(act.dateStr)})</p>
                          <p className="text-[10px] text-muted">{act.distance_km} km {act.pace_formatted ? `· ${act.pace_formatted}` : ''}</p>
                        </div>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleLinkActivity(act.id)}
                          className="btn-primary py-1 px-2.5 rounded-lg text-[10px] font-bold cursor-pointer shrink-0"
                        >
                          Collega
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* 2. SEZIONE RIPROGRAMMAZIONE DATA */}
        <div className="p-3.5 rounded-2xl border space-y-3" style={{ background: 'var(--bg-card-elevated)', borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center gap-1.5 text-xs font-bold text-main">
            <CalendarDays size={14} className="text-primary" />
            <span>Sposta a un'altra data</span>
          </div>

          {/* Scorciatoie veloci */}
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => setNewDate(addDays(session.date, 1))}
              className="py-1 px-2 rounded-lg text-[10px] font-bold border transition active:scale-95 cursor-pointer text-muted hover:text-main"
              style={{ borderColor: 'var(--border-soft)' }}
            >
              +1 Giorno
            </button>
            <button
              type="button"
              onClick={() => setNewDate(addDays(session.date, 2))}
              className="py-1 px-2 rounded-lg text-[10px] font-bold border transition active:scale-95 cursor-pointer text-muted hover:text-main"
              style={{ borderColor: 'var(--border-soft)' }}
            >
              +2 Giorni
            </button>
            <button
              type="button"
              onClick={() => setNewDate(addDays(session.date, 7))}
              className="py-1 px-2 rounded-lg text-[10px] font-bold border transition active:scale-95 cursor-pointer text-muted hover:text-main"
              style={{ borderColor: 'var(--border-soft)' }}
            >
              +1 Settimana
            </button>
          </div>

          <div className="flex gap-2">
            <input
              type="date"
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
              className="input-theme flex-1 p-2 text-xs font-semibold"
            />
            <button
              type="button"
              disabled={submitting || newDate === session.date}
              onClick={handleReschedule}
              className="btn-primary px-3 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Sposto...' : 'Sposta'}
            </button>
          </div>
        </div>

        {/* 3. AZIONI MODIFICA & ELIMINAZIONE */}
        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={onEdit}
            className="w-full py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 border transition active:scale-95 cursor-pointer"
            style={{ 
              background: 'var(--bg-card-elevated)', 
              borderColor: 'var(--border-soft)',
              color: 'var(--text-main)' 
            }}
          >
            <Edit3 size={14} className="text-primary" />
            <span>Modifica Dettagli Seduta</span>
          </button>

          <button
            type="button"
            disabled={submitting}
            onClick={handleDelete}
            className="w-full py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition active:scale-95 cursor-pointer text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
          >
            <Trash2 size={14} />
            <span>Elimina Seduta dal Piano</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Modulo Ibrido di Inserimento / Modifica Seduta
 * Mobile-first (390px, touch-friendly, contrasti conformi al design system Bolt Athletic v2)
 * Campi primari sempre visibili: Data, Chip tipologia, Km, Minuti
 * Dettagli avanzati in fisarmonica collassabile: Ritmo target, RPE atteso (1-10), Note fasi, Sessione Chiave
 */
function HybridSessionFormModal({ initialSession, presetDate, onClose, onSaved }) {
  const isEditing = Boolean(initialSession?.id);

  // Estrai eventuale ritmo target inserito in descrizione formato [Ritmo: 7:09 min/km]
  let initialPace = '';
  let initialDesc = initialSession?.description || '';
  const paceMatch = initialDesc.match(/\[Ritmo:\s*([^\]]+)\]/i);
  if (paceMatch) {
    initialPace = normalizePaceInput(paceMatch[1].trim());
    initialDesc = initialDesc.replace(/\[Ritmo:\s*[^\]]+\]\s*/i, '').trim();
  }

  // Campi Primari
  const [date, setDate] = useState(initialSession?.date || presetDate || getLocalDateStr(new Date()));
  const [type, setType] = useState(initialSession?.type || 'facile');
  const [targetKm, setTargetKm] = useState(initialSession?.target_km != null ? String(initialSession.target_km) : '8');
  const [targetMin, setTargetMin] = useState(initialSession?.target_min != null ? String(initialSession.target_min) : '45');

  // Dettagli Avanzati (Collapsible)
  const [showAdvanced, setShowAdvanced] = useState(Boolean(initialPace || initialSession?.expected_rpe || initialSession?.is_key_session));
  const [targetPace, setTargetPace] = useState(initialPace);
  const [expectedRpe, setExpectedRpe] = useState(initialSession?.expected_rpe != null ? String(initialSession.expected_rpe) : '5');
  const [description, setDescription] = useState(initialDesc);
  const [isKeySession, setIsKeySession] = useState(Boolean(initialSession?.is_key_session));

  const [saving, setSaving] = useState(false);

  // Salvataggio tramite savePlannedSession
  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);

    try {
      // Costruisci eventuale descrizione combinata con ritmo target normalizzato (es. [Ritmo: 7:09 min/km])
      let finalDescription = description.trim();
      if (targetPace.trim()) {
        const normPace = normalizePaceInput(targetPace, true);
        finalDescription = `[Ritmo: ${normPace}] ${finalDescription}`.trim();
      }

      const payload = {
        id: initialSession?.id || undefined,
        date,
        type,
        target_km: targetKm ? parseFloat(targetKm) : null,
        target_min: targetMin ? parseInt(targetMin, 10) : null,
        description: finalDescription || null,
        is_key_session: Boolean(isKeySession),
        expected_rpe: expectedRpe ? parseInt(expectedRpe, 10) : null,
        source: initialSession?.source || 'manual'
      };

      await savePlannedSession(payload);
      onSaved();
    } catch (err) {
      alert(`Errore salvataggio seduta: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div 
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 z-50 animate-fadeIn"
    >
      <div 
        className="w-full max-w-lg rounded-t-[28px] sm:rounded-[24px] p-5 sm:p-6 border shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto"
        style={{ background: 'var(--bg-card)', borderColor: 'var(--border-color)' }}
      >
        {/* Grab bar per tocco ergonomico mobile */}
        <div className="w-10 h-1 rounded-full mx-auto mb-2 bg-slate-300 dark:bg-slate-700 sm:hidden" />

        <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--border-subtle)' }}>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-primary">Microciclo</p>
            <h3 className="font-condensed text-[21px] font-bold leading-tight" style={{ color: 'var(--text-main)' }}>
              {isEditing ? 'Modifica Seduta Programmata' : 'Pianifica Nuova Seduta'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-full flex items-center justify-center text-muted hover:text-main cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* CAMPO PRIMARIO 1: DATA */}
          <div>
            <label className="text-[11px] font-bold block mb-1 text-muted">
              Data della Seduta
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
              className="input-theme w-full p-2.5 text-xs font-semibold"
            />
          </div>

          {/* CAMPO PRIMARIO 2: TIPOLOGIA DI SEDUTA (CHIP INTERATTIVE) */}
          <div>
            <label className="text-[11px] font-bold block mb-1.5 text-muted">
              Tipologia di Seduta
            </label>
            <div className="grid grid-cols-3 gap-2">
              {SESSION_TYPES.map((st) => {
                const isSelected = type === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setType(st.id);
                      // Auto-toggle sessione chiave per soglia, ripetute e lungo
                      if (st.id === 'soglia' || st.id === 'ripetute' || st.id === 'lungo' || st.id === 'gara') {
                        setIsKeySession(true);
                      }
                    }}
                    className={`flex flex-col items-center justify-center p-2 rounded-xl border text-center transition-all cursor-pointer active:scale-95 ${
                      isSelected 
                        ? 'border-primary ring-2 ring-primary/40 bg-primary/10 font-bold' 
                        : 'border-border bg-card-elevated hover:border-slate-400 dark:hover:border-slate-600 font-medium'
                    }`}
                  >
                    <span className="text-base mb-0.5">{st.emoji}</span>
                    <span className="text-xs text-main leading-tight">{st.label}</span>
                    <span className="text-[9px] text-muted leading-none mt-0.5">{st.subtitle}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* CAMPO PRIMARIO 3: METRICHE PRINCIPALI (KM & DURATA) */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold block mb-1 text-muted">
                Distanza Prevista (km)
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                value={targetKm}
                onChange={(e) => setTargetKm(e.target.value)}
                placeholder="es. 10"
                className="input-theme w-full p-2.5 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold block mb-1 text-muted">
                Durata Prevista (min)
              </label>
              <input
                type="number"
                step="1"
                min="0"
                value={targetMin}
                onChange={(e) => setTargetMin(e.target.value)}
                placeholder="es. 50"
                className="input-theme w-full p-2.5 text-xs font-semibold"
              />
            </div>
          </div>

          {/* DETTAGLI AVANZATI (ACCORDION COLLAPSIBILE) */}
          <div className="border rounded-2xl overflow-hidden" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-card-elevated)' }}>
            <button
              type="button"
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="w-full flex items-center justify-between p-3 text-xs font-bold text-left transition cursor-pointer"
              style={{ color: 'var(--text-main)' }}
            >
              <span className="flex items-center gap-1.5">
                <Gauge size={14} className="text-primary" />
                <span>Dettagli Avanzati (Ritmo, RPE, Note)</span>
              </span>
              {showAdvanced ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>

            {showAdvanced && (
              <div className="p-3.5 pt-0 space-y-3.5 border-t animate-fadeIn" style={{ borderColor: 'var(--border-subtle)' }}>
                {/* Ritmo Target */}
                <div>
                  <label className="text-[11px] font-bold block mb-1 text-muted">
                    Ritmo Target Opzionale (min/km)
                  </label>
                  <input
                    type="text"
                    value={targetPace}
                    onChange={(e) => setTargetPace(e.target.value)}
                    onBlur={() => setTargetPace(normalizePaceInput(targetPace))}
                    placeholder="es. 7:09 o 7:09 min/km"
                    className="input-theme w-full p-2.5 text-xs font-semibold"
                  />
                </div>

                {/* RPE Atteso (1-10) */}
                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="text-[11px] font-bold text-muted">
                      RPE Atteso (Sforzo Percepito)
                    </label>
                    <span className="text-xs font-extrabold text-primary">
                      {expectedRpe}/10 · {
                        expectedRpe <= 3 ? 'Molto Facile' :
                        expectedRpe <= 5 ? 'Moderato' :
                        expectedRpe <= 7 ? 'Impegnativo' :
                        expectedRpe <= 8 ? 'Molto Duro' : 'Massimo'
                      }
                    </span>
                  </div>
                  <div className="flex gap-1 justify-between">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setExpectedRpe(String(num))}
                        className={`flex-1 py-1.5 text-[10px] font-bold rounded-lg border transition active:scale-90 cursor-pointer ${
                          expectedRpe === String(num)
                            ? 'bg-primary text-white border-primary shadow-xs'
                            : 'bg-card border-border text-muted hover:text-main'
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Note / Fasi Seduta */}
                <div>
                  <label className="text-[11px] font-bold block mb-1 text-muted">
                    Note &amp; Fasi della Seduta
                  </label>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="es. 2km risc + 6x800m rec 400m + 1km def"
                    className="input-theme w-full p-2.5 text-xs font-medium leading-relaxed resize-none"
                  />
                </div>

                {/* Toggle Sessione Chiave */}
                <div className="flex items-center justify-between p-2.5 rounded-xl border" style={{ borderColor: 'var(--border-subtle)' }}>
                  <div>
                    <span className="text-xs font-bold block text-main">Sessione Chiave (⭐ Key Workout)</span>
                    <span className="text-[10px] text-muted block">Assegna priorità alta e visualizzazione in primo piano</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={isKeySession}
                    onChange={(e) => setIsKeySession(e.target.checked)}
                    className="w-4 h-4 rounded text-primary focus:ring-primary cursor-pointer"
                  />
                </div>
              </div>
            )}
          </div>

          {/* BOTTONI SALVATAGGIO */}
          <div className="flex gap-2 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="btn-primary flex-1 h-[44px] text-xs font-bold cursor-pointer shadow-md shadow-primary/20"
            >
              {saving ? 'Salvataggio in corso...' : (isEditing ? 'Salva Modifiche' : 'Salva Seduta nel Piano')}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 text-xs font-bold text-muted hover:text-main cursor-pointer"
            >
              Annulla
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
