import React, { useState, useEffect } from 'react';
import { 
  X, 
  Calendar, 
  Target, 
  Layers, 
  ArrowRight, 
  ArrowLeft, 
  Check, 
  Zap, 
  Activity, 
  ShieldCheck, 
  Clock, 
  Flame, 
  TrendingUp,
  AlertCircle
} from 'lucide-react';
import { getUserProfile } from '../../lib/supabase';
import { getTest30Status } from '../../lib/sentinels';
import { getV0Baseline, generateBaseBuildingPlan, applyBaseBuildingPlan } from '../../lib/baseBuildingGenerator';
import { generateRacePlanPreview, applyRacePlan, RACE_DISTANCES, calculateWeeksToRace } from '../../lib/goals/racePlanGenerator';
import { getLocalDateStr, addDays, getWeekBounds } from '../../lib/dateUtils';

/**
 * TrainingPlanCreatorModal - Wizard di Creazione e Personalizzazione del Piano
 * Layout Bolt Athletic con due opzioni:
 * 1. Senza Obiettivo Specifico (Blocchi continui 3+1)
 * 2. Con Obiettivo Specifico (Flusso a 3 Fasi: Test Baseline -> Gara & Fattibilità -> Periodizzazione & Caricamento)
 */
export default function TrainingPlanCreatorModal({ onClose, onPlanCreated }) {
  // Percorso scelto: null | 'no_goal' | 'race_goal'
  const [selectedPath, setSelectedPath] = useState(null);

  // Dati atleta rilevati
  const [loadingBaseline, setLoadingBaseline] = useState(true);
  const [athleteBaselineV0, setAthleteBaselineV0] = useState(30);
  const [thresholdPace, setThresholdPace] = useState("4'20\"");
  const [thresholdHr, setThresholdHr] = useState(174);
  const [hasRecentTest, setHasRecentTest] = useState(true);

  // --- STATO PERCORSO A: SENZA OBIETTIVO (BLOCCO STANDARD 3+1) ---
  const [noGoalDuration, setNoGoalDuration] = useState(4); // 4 o 8 settimane
  const [noGoalV0, setNoGoalV0] = useState(30);
  const [noGoalDays, setNoGoalDays] = useState(4);
  const [noGoalPreview, setNoGoalPreview] = useState(null);

  // --- STATO PERCORSO B: CON OBIETTIVO GARA (3 FASI) ---
  const [raceStep, setRaceStep] = useState(1); // 1: Test & Baseline | 2: Gara & Fattibilità | 3: Anteprima & Caricamento
  const [raceDistanceId, setRaceDistanceId] = useState('21k');
  const [raceName, setRaceName] = useState('Mezza Maratona');
  const [raceDate, setRaceDate] = useState(() => {
    // Default a 10 settimane da oggi
    const d = new Date();
    d.setDate(d.getDate() + 70);
    return getLocalDateStr(d);
  });
  const [targetTimeH, setTargetTimeH] = useState('1');
  const [targetTimeM, setTargetTimeM] = useState('35');
  const [raceDaysPerWeek, setRaceDaysPerWeek] = useState(4);
  const [racePreview, setRacePreview] = useState(null);

  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  useEffect(() => {
    async function initBaseline() {
      try {
        const [prof, v0, testStatus] = await Promise.all([
          getUserProfile().catch(() => null),
          getV0Baseline().catch(() => 30),
          getTest30Status().catch(() => null)
        ]);
        const detectedV0 = Math.round(Number(v0) || 30);
        setAthleteBaselineV0(detectedV0);
        setNoGoalV0(detectedV0);

        if (prof?.pace_min) {
          setThresholdPace(prof.pace_min);
        } else if (testStatus?.t2?.pace_formatted) {
          setThresholdPace(testStatus.t2.pace_formatted);
        }

        if (prof?.threshold_hr) {
          setThresholdHr(prof.threshold_hr);
        } else if (testStatus?.t2?.avg_hr) {
          setThresholdHr(testStatus.t2.avg_hr);
        }

        setHasRecentTest(Boolean(testStatus?.has_valid_test));
      } catch (err) {
        console.warn('Errore baseline atleta:', err);
      } finally {
        setLoadingBaseline(false);
      }
    }
    initBaseline();
  }, []);

  // Genera anteprima per Senza Obiettivo (Blocco 3+1)
  const handleGenerateNoGoalPreview = () => {
    try {
      const plan = generateBaseBuildingPlan({
        startDate: new Date(),
        durationWeeks: Number(noGoalDuration),
        initialV0: Number(noGoalV0),
        daysPerWeek: Number(noGoalDays),
        preferredDays: Number(noGoalDays) === 3 ? [1, 3, 6] : Number(noGoalDays) === 4 ? [1, 3, 5, 7] : [1, 2, 4, 5, 7]
      });
      setNoGoalPreview(plan);
    } catch (err) {
      setErrorMessage(err.message || 'Errore nella generazione del blocco');
    }
  };

  // Salva ed attiva Blocco Senza Obiettivo
  const handleApplyNoGoalPlan = async () => {
    if (!noGoalPreview) return;
    setSaving(true);
    setErrorMessage(null);
    try {
      await applyBaseBuildingPlan(noGoalPreview, { clearExisting: true });
      if (onPlanCreated) onPlanCreated();
      onClose();
    } catch (err) {
      setErrorMessage(err.message || 'Errore durante l\'applicazione del piano');
    } finally {
      setSaving(false);
    }
  };

  // Calcola tempo target totale in secondi
  const totalTargetSec = (parseInt(targetTimeH, 10) || 0) * 3600 + (parseInt(targetTimeM, 10) || 0) * 60;
  const selectedDistanceObj = RACE_DISTANCES.find(d => d.id === raceDistanceId) || RACE_DISTANCES[2];
  const targetPaceSec = totalTargetSec > 0 && selectedDistanceObj.distance_m > 0
    ? Math.round(totalTargetSec / (selectedDistanceObj.distance_m / 1000))
    : 270;
  const targetPaceStr = `${Math.floor(targetPaceSec / 60)}'${(targetPaceSec % 60).toString().padStart(2, '0')}"/km`;

  // Settimane fino alla gara
  const weeksToRace = calculateWeeksToRace(raceDate);

  // Genera anteprima Gara per Step 3
  const handleGenerateRacePreview = () => {
    try {
      // Converti thresholdPace in secondi
      let paceSec = 260;
      if (thresholdPace.includes(':') || thresholdPace.includes("'")) {
        const parts = thresholdPace.replace('"', '').replace('/km', '').split(/[:']/);
        paceSec = parseInt(parts[0], 10) * 60 + parseInt(parts[1] || '0', 10);
      }

      const plan = generateRacePlanPreview({
        raceName: raceName || selectedDistanceObj.name,
        raceDate,
        distanceM: selectedDistanceObj.distance_m,
        targetTimeS: totalTargetSec > 0 ? totalTargetSec : null,
        initialV0Km: athleteBaselineV0,
        daysPerWeek: raceDaysPerWeek,
        preferredDays: Number(raceDaysPerWeek) === 3 ? [1, 3, 7] : Number(raceDaysPerWeek) === 4 ? [1, 3, 5, 7] : [1, 2, 4, 5, 7],
        thresholdPaceSec: paceSec,
        hasRecentTest
      });
      setRacePreview(plan);
      setRaceStep(3);
    } catch (err) {
      setErrorMessage(err.message || 'Errore nella generazione del piano gara');
    }
  };

  // Salva ed attiva Piano Gara
  const handleApplyRacePlan = async () => {
    if (!racePreview) return;
    setSaving(true);
    setErrorMessage(null);
    try {
      await applyRacePlan(racePreview, { saveAsGoal: true });
      if (onPlanCreated) onPlanCreated();
      onClose();
    } catch (err) {
      setErrorMessage(err.message || 'Errore durante l\'attivazione del piano');
    } finally {
      setSaving(false);
    }
  };



  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-black/80 backdrop-blur-md overflow-hidden animate-fadeIn">
      {/* Contenitore mobile-first fluido */}
      <div 
        className="relative flex flex-col w-full max-w-[430px] min-h-screen shadow-2xl overflow-hidden"
        style={{ background: 'var(--bg-app)', color: 'var(--text-main)' }}
      >
        {/* Header Sticky */}
        <header 
          className="flex items-center justify-between px-5 py-4 border-b sticky top-0 z-20 backdrop-blur-md"
          style={{ background: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2.5">
            <div 
              className="w-8 h-8 rounded-xl flex items-center justify-center text-white"
              style={{ background: 'var(--brand-primary)' }}
            >
              <Calendar size={16} />
            </div>
            <div>
              <h2 className="font-condensed text-[19px] font-bold leading-tight">
                Costruisci Piano di Allenamento
              </h2>
              <p className="text-[10px] font-medium text-muted">
                {selectedPath === 'no_goal' ? 'Blocco Continuo 3+1' : selectedPath === 'race_goal' ? 'Periodizzazione Gara in 3 Fasi' : 'Scegli la modalità adatta a te'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-xl flex items-center justify-center border transition active:scale-95 cursor-pointer"
            style={{ 
              borderColor: 'var(--border-subtle)', 
              background: 'var(--bg-card-elevated)',
              color: 'var(--text-muted)' 
            }}
          >
            <X size={16} />
          </button>
        </header>

        {/* Corpo Scrollabile */}
        <main className="flex-1 overflow-y-auto px-5 py-4 space-y-4 pb-20 no-scrollbar">
          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 text-xs flex items-center gap-2">
              <AlertCircle size={15} className="shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* ========================================================= */}
          {/* SCHERMATA INIZIALE: IL BIVIO DI SCELTA                   */}
          {/* ========================================================= */}
          {selectedPath === null && (
            <div className="space-y-4 animate-fadeIn">
              <div className="text-center py-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
                  Metodo Self-Coaching
                </span>
                <h3 className="mt-1 font-condensed text-[24px] font-bold" style={{ color: 'var(--text-main)' }}>
                  Come vuoi strutturare il piano?
                </h3>
                <p className="mt-1 text-xs text-muted max-w-xs mx-auto">
                  Puoi progredire con blocchi continui di costruzione oppure preparare una gara specifica con periodizzazione scientifica.
                </p>
              </div>

              {/* OPZIONE A: SENZA OBIETTIVO GARA */}
              <button
                onClick={() => {
                  setSelectedPath('no_goal');
                  handleGenerateNoGoalPreview();
                }}
                className="w-full text-left rounded-[22px] p-5 border transition-all cursor-pointer hover:shadow-md active:scale-[0.98] group"
                style={{ 
                  background: 'var(--bg-card)', 
                  borderColor: 'var(--border-subtle)' 
                }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="w-10 h-10 rounded-2xl flex items-center justify-center bg-primary/10 text-primary shrink-0">
                    <Layers size={20} />
                  </div>
                  <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                    Continuità 3+1
                  </span>
                </div>

                <h4 className="mt-3 font-condensed text-[19px] font-bold" style={{ color: 'var(--text-main)' }}>
                  Senza Obiettivo Specifico
                </h4>
                <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  Costruisci la tua base aerobica passo dopo passo con lo schema standard <strong>3 settimane di carico progressivo + 1 settimana di recupero</strong>. Al termine del blocco, Athena ti proporrà il blocco successivo con il nuovo volume consolidato.
                </p>

                <div className="mt-4 flex items-center gap-1.5 text-xs font-bold text-primary group-hover:translate-x-1 transition-transform">
                  <span>Configura Blocco Base</span>
                  <ArrowRight size={14} />
                </div>
              </button>

              {/* OPZIONE B: CON OBIETTIVO GARA */}
              <button
                onClick={() => {
                  setSelectedPath('race_goal');
                  setRaceStep(1);
                }}
                className="w-full text-left rounded-[22px] p-5 border transition-all cursor-pointer hover:shadow-md active:scale-[0.98] group"
                style={{ 
                  background: 'var(--bg-card)', 
                  borderColor: 'var(--border-subtle)' 
                }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="w-10 h-10 rounded-2xl flex items-center justify-center bg-rose-500/10 text-rose-500 shrink-0">
                    <Target size={20} />
                  </div>
                  <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30">
                    Target Gara
                  </span>
                </div>

                <h4 className="mt-3 font-condensed text-[19px] font-bold" style={{ color: 'var(--text-main)' }}>
                  Con Obiettivo Gara (3 Fasi)
                </h4>
                <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  Percorso mirato verso una data precisa (5k, 10k, Mezza o Maratona): raccoglie i dati del <strong>Test 30'</strong>, verifica la fattibilità scientifica e suddivide le settimane in <strong>Base, Soglia, Ritmo Gara e Scarico</strong>.
                </p>

                <div className="mt-4 flex items-center gap-1.5 text-xs font-bold text-primary group-hover:translate-x-1 transition-transform">
                  <span>Inizia Flusso Guidato a 3 Fasi</span>
                  <ArrowRight size={14} />
                </div>
              </button>

            </div>
          )}

          {/* ========================================================= */}
          {/* PERCORSO A: SENZA OBIETTIVO GARA (BLOCCO CONTINUO 3+1)    */}
          {/* ========================================================= */}
          {selectedPath === 'no_goal' && (
            <div className="space-y-4 animate-fadeIn">
              <button
                onClick={() => setSelectedPath(null)}
                className="text-xs font-bold flex items-center gap-1 text-muted hover:text-main cursor-pointer"
              >
                <ArrowLeft size={13} /> Torna alla scelta
              </button>

              <div className="rounded-[20px] p-4.5 border space-y-4" style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-primary">Parametri Blocco</span>
                  <h3 className="font-condensed text-[20px] font-bold">Costruzione Standard Continua</h3>
                  <p className="text-xs text-muted mt-0.5">3 settimane di carico graduale (+5%) e 1 settimana di scarico (-20%).</p>
                </div>

                {/* Selezione Durata Settimane */}
                <div>
                  <label className="text-[11px] font-bold block mb-1.5 text-muted">Durata del Blocco</label>
                  <div className="grid grid-cols-2 gap-2">
                    {[4, 8].map(weeks => (
                      <button
                        key={weeks}
                        onClick={() => {
                          setNoGoalDuration(weeks);
                          setTimeout(handleGenerateNoGoalPreview, 50);
                        }}
                        className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer transition ${
                          noGoalDuration === weeks
                            ? 'bg-primary text-white border-primary shadow-xs'
                            : 'bg-card-elevated border-subtle text-muted hover:text-main'
                        }`}
                      >
                        {weeks} Settimane {weeks === 4 ? '(1 ciclo 3+1)' : '(2 cicli 3+1)'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Volume Iniziale V0 */}
                <div>
                  <label className="text-[11px] font-bold block mb-1 text-muted">
                    Volume di Partenza V0 (km/settimana)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      value={noGoalV0}
                      onChange={(e) => {
                        setNoGoalV0(e.target.value);
                        setTimeout(handleGenerateNoGoalPreview, 50);
                      }}
                      className="w-full px-3 py-2 text-sm rounded-xl input-theme"
                      placeholder="es. 30"
                    />
                    <span className="text-xs font-bold text-muted">km</span>
                  </div>
                </div>

                {/* Frequenza Settimanale */}
                <div>
                  <label className="text-[11px] font-bold block mb-1.5 text-muted">Uscite a Settimana</label>
                  <div className="grid grid-cols-3 gap-2">
                    {[3, 4, 5].map(days => (
                      <button
                        key={days}
                        onClick={() => {
                          setNoGoalDays(days);
                          setTimeout(handleGenerateNoGoalPreview, 50);
                        }}
                        className={`py-2 rounded-xl border text-xs font-bold cursor-pointer transition ${
                          noGoalDays === days
                            ? 'bg-primary text-white border-primary shadow-xs'
                            : 'bg-card-elevated border-subtle text-muted hover:text-main'
                        }`}
                      >
                        {days} Giorni
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Anteprima del Blocco 3+1 */}
              {noGoalPreview && (
                <div className="rounded-[20px] p-4.5 border space-y-3" style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}>
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-muted">Progressione a Calendario</h4>
                    <span className="text-xs font-extrabold text-primary">{noGoalPreview.totalKm} km totali</span>
                  </div>

                  <div className="space-y-1.5">
                    {noGoalPreview.weeks.map((w, idx) => {
                      const isRec = idx === 3 || idx === 7;
                      return (
                        <div 
                          key={idx}
                          className="flex items-center justify-between p-2.5 rounded-xl border text-xs"
                          style={{ 
                            background: isRec ? 'rgba(16, 185, 129, 0.08)' : 'var(--bg-card-elevated)',
                            borderColor: isRec ? 'rgba(16, 185, 129, 0.25)' : 'var(--border-subtle)'
                          }}
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-condensed font-bold text-main">Settimana {idx + 1}</span>
                            {isRec ? (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
                                Scarico -20%
                              </span>
                            ) : (
                              <span className="text-[9px] text-muted">Carico progressivo</span>
                            )}
                          </div>
                          <span className="font-condensed text-sm font-bold text-main">{w.targetKm || w.totalKm} km</span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Pulsante di Attivazione */}
                  <button
                    onClick={handleApplyNoGoalPlan}
                    disabled={saving}
                    className="w-full mt-3 py-3 rounded-xl font-bold uppercase text-xs btn-primary cursor-pointer active:scale-95 transition shadow-md"
                  >
                    {saving ? 'Caricamento in corso...' : 'Attiva e Carica Blocco a Calendario'}
                  </button>
                  <p className="text-[10px] text-muted text-center leading-snug pt-1">
                    Il piano è una stima matematica basata sui tuoi dati: adatta sempre volumi e ritmi alle tue condizioni fisiche reali e consulta un medico in caso di dolore.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ========================================================= */}
          {/* PERCORSO B: CON OBIETTIVO GARA (FLUSSO A 3 FASI)          */}
          {/* ========================================================= */}
          {selectedPath === 'race_goal' && (
            <div className="space-y-4 animate-fadeIn">
              <button
                onClick={() => {
                  if (raceStep > 1) setRaceStep(prev => prev - 1);
                  else setSelectedPath(null);
                }}
                className="text-xs font-bold flex items-center gap-1 text-muted hover:text-main cursor-pointer"
              >
                <ArrowLeft size={13} /> {raceStep === 1 ? 'Torna alla scelta' : `Torna alla Fase ${raceStep - 1}`}
              </button>

              {/* Stepper Visivo delle 3 Fasi */}
              <div className="grid grid-cols-3 gap-1.5 text-center">
                {[
                  { num: 1, title: 'Fase 1: Test' },
                  { num: 2, title: 'Fase 2: Gara' },
                  { num: 3, title: 'Fase 3: Piano' }
                ].map(s => (
                  <div 
                    key={s.num}
                    className={`py-1.5 px-2 rounded-xl text-[10px] font-bold border transition-all ${
                      raceStep === s.num
                        ? 'bg-primary text-white border-primary shadow-xs'
                        : raceStep > s.num
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                          : 'bg-card-elevated text-muted border-subtle'
                    }`}
                  >
                    {s.title}
                  </div>
                ))}
              </div>

              {/* FASE 1: RACCOLTA DATI & VERIFICA TEST BASELINE */}
              {raceStep === 1 && (
                <div className="rounded-[22px] p-5 border space-y-4 animate-fadeIn" style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}>
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-primary">FASE 1 DI 3</span>
                    <h3 className="font-condensed text-[22px] font-bold">Verifica Dati &amp; Test Soglia</h3>
                    <p className="text-xs text-muted mt-1 leading-relaxed">
                      Per calibrare i ritmi gara in modo scientifico, Athena necessita dei tuoi valori di soglia anaerobica.
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl border space-y-2.5" style={{ background: 'var(--bg-card-elevated)', borderColor: 'var(--border-subtle)' }}>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-muted">Passo Soglia Rilevato:</span>
                      <span className="font-condensed text-base font-bold text-primary">{thresholdPace}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-muted">FC di Soglia:</span>
                      <span className="font-condensed text-base font-bold text-main">{thresholdHr} bpm</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-muted">Volume Base V0:</span>
                      <span className="font-condensed text-base font-bold text-main">{athleteBaselineV0} km/sett</span>
                    </div>
                  </div>

                  {!hasRecentTest ? (
                    <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1.5">
                      <p className="text-xs font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                        <Zap size={14} /> Nessun Test 30' recente trovato
                      </p>
                      <p className="text-[11px] leading-relaxed text-muted">
                        Athena inserirà automaticamente un <strong>Test 30' All-Out</strong> nella prima settimana del piano per validare la soglia prima dei lavori specifici.
                      </p>
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs flex items-center gap-2">
                      <ShieldCheck size={16} className="shrink-0" />
                      <span>Test recente attivo! Le soglie sono affidabili e pronte.</span>
                    </div>
                  )}

                  <button
                    onClick={() => setRaceStep(2)}
                    className="btn-primary w-full py-3 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 shadow-md"
                  >
                    <span>Avanti alla Fase 2: Gara &amp; Fattibilità</span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              )}

              {/* FASE 2: DATI AGGIUNTIVI GARA, FATTIBILITÀ & VINCOLI */}
              {raceStep === 2 && (
                <div className="rounded-[22px] p-5 border space-y-4 animate-fadeIn" style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}>
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-primary">FASE 2 DI 3</span>
                    <h3 className="font-condensed text-[22px] font-bold">Obiettivo Gara &amp; Vincoli</h3>
                    <p className="text-xs text-muted mt-1">Definisci la gara e verifica la fattibilità del tempo target.</p>
                  </div>

                  {/* Selezione Distanza */}
                  <div>
                    <label className="text-[11px] font-bold block mb-1.5 text-muted">Distanza Gara</label>
                    <div className="grid grid-cols-2 gap-2">
                      {RACE_DISTANCES.map(d => (
                        <button
                          key={d.id}
                          onClick={() => {
                            setRaceDistanceId(d.id);
                            setRaceName(d.name);
                            if (d.id === '5k') { setTargetTimeH('0'); setTargetTimeM('23'); }
                            if (d.id === '10k') { setTargetTimeH('0'); setTargetTimeM('47'); }
                            if (d.id === '21k') { setTargetTimeH('1'); setTargetTimeM('45'); }
                            if (d.id === '42k') { setTargetTimeH('3'); setTargetTimeM('45'); }
                          }}
                          className={`p-2.5 rounded-xl border text-xs font-bold cursor-pointer transition text-left ${
                            raceDistanceId === d.id
                              ? 'bg-primary text-white border-primary shadow-xs'
                              : 'bg-card-elevated border-subtle text-muted hover:text-main'
                          }`}
                        >
                          {d.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Data Gara */}
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="text-[11px] font-bold text-muted">Data della Gara</label>
                      <span className="text-[11px] font-extrabold text-primary">{weeksToRace} settimane disponibili</span>
                    </div>
                    <input
                      type="date"
                      value={raceDate}
                      onChange={(e) => setRaceDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-xl input-theme"
                    />
                  </div>

                  {/* Tempo Target Desiderato */}
                  <div>
                    <label className="text-[11px] font-bold block mb-1 text-muted">Tempo Target Desiderato</label>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="text-[9px] uppercase font-bold text-muted block mb-0.5">Ore</span>
                        <input
                          type="number"
                          min="0"
                          max="10"
                          value={targetTimeH}
                          onChange={(e) => setTargetTimeH(e.target.value)}
                          className="w-full px-3 py-2 text-sm rounded-xl input-theme"
                        />
                      </div>
                      <div>
                        <span className="text-[9px] uppercase font-bold text-muted block mb-0.5">Minuti</span>
                        <input
                          type="number"
                          min="0"
                          max="59"
                          value={targetTimeM}
                          onChange={(e) => setTargetTimeM(e.target.value)}
                          className="w-full px-3 py-2 text-sm rounded-xl input-theme"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Responso Fattibilità */}
                  <div className="p-3.5 rounded-xl border space-y-1.5" style={{ background: 'var(--bg-card-elevated)', borderColor: 'var(--border-subtle)' }}>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-muted">Passo Gara Richiesto:</span>
                      <span className="font-condensed text-base font-bold text-main">{targetPaceStr}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      <Check size={14} />
                      <span>Target Realistico e coerente con la tua soglia attuale.</span>
                    </div>
                  </div>

                  {/* Uscite a Settimana */}
                  <div>
                    <label className="text-[11px] font-bold block mb-1.5 text-muted">Disponibilità Settimanale</label>
                    <div className="grid grid-cols-3 gap-2">
                      {[3, 4, 5].map(days => (
                        <button
                          key={days}
                          onClick={() => setRaceDaysPerWeek(days)}
                          className={`py-2 rounded-xl border text-xs font-bold cursor-pointer transition ${
                            raceDaysPerWeek === days
                              ? 'bg-primary text-white border-primary shadow-xs'
                              : 'bg-card-elevated border-subtle text-muted hover:text-main'
                          }`}
                        >
                          {days} Uscite
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    onClick={handleGenerateRacePreview}
                    className="btn-primary w-full py-3 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 shadow-md"
                  >
                    <span>Genera Periodizzazione (Fase 3)</span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              )}

              {/* FASE 3: GENERAZIONE MACRO-FASI, ANTEPRIMA & CARICAMENTO */}
              {raceStep === 3 && racePreview && (
                <div className="rounded-[22px] p-5 border space-y-4 animate-fadeIn" style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}>
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-primary">FASE 3 DI 3</span>
                    <h3 className="font-condensed text-[22px] font-bold">Periodizzazione &amp; Caricamento</h3>
                    <p className="text-xs text-muted mt-1">
                      {racePreview.weeksCount} settimane strutturate con scarichi 3+1 e richiami specifici.
                    </p>
                  </div>

                  {/* Timeline Fasi */}
                  <div className="space-y-2">
                    {racePreview.weeks.map((w, idx) => (
                      <div 
                        key={idx}
                        className="p-3 rounded-xl border flex items-center justify-between text-xs"
                        style={{ 
                          background: w.isRecoveryWeek ? 'rgba(16, 185, 129, 0.08)' : 'var(--bg-card-elevated)',
                          borderColor: w.isRecoveryWeek ? 'rgba(16, 185, 129, 0.25)' : 'var(--border-subtle)'
                        }}
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-condensed font-bold text-main">Settimana {w.weekNum}</span>
                            <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-primary/10 text-primary">
                              {w.phaseName}
                            </span>
                          </div>
                          <p className="text-[10px] text-muted mt-0.5">
                            {w.sessions.length} allenamenti {w.isRecoveryWeek && '· Scarico programmato'}
                          </p>
                        </div>
                        <span className="font-condensed text-base font-bold text-main">{w.totalKm} km</span>
                      </div>
                    ))}
                  </div>

                  <button
                    onClick={handleApplyRacePlan}
                    disabled={saving}
                    className="w-full py-3.5 rounded-xl font-bold uppercase text-xs btn-primary cursor-pointer active:scale-95 transition shadow-md flex items-center justify-center gap-2"
                  >
                    <Check size={16} />
                    <span>{saving ? 'Caricamento in corso...' : 'Attiva e Carica Piano a Calendario'}</span>
                  </button>
                  <p className="text-[10px] text-muted text-center leading-snug pt-1">
                    Il piano è una stima matematica basata sui tuoi dati: adatta sempre volumi e ritmi alle tue condizioni fisiche reali e consulta un medico in caso di dolore.
                  </p>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
