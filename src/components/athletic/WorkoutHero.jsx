import React, { useState } from 'react';
import { ChevronRight, ChevronDown, ChevronUp, Check, Activity, Zap, Copy, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { normalizePaceInput } from '../../lib/formatters';
import { calculateCardiacDrift } from '../../lib/sentinels';
import { toggleSessionTerrainMode, HILLY_TACTICAL_GUIDE } from '../../lib/utils/terrainAdapter';
import { parseWorkoutBlocks, generateIntervalsWorkoutText } from '../../lib/workoutExport';
import { evaluateSessionCompliance } from '../../lib/complianceEngine';

export default function WorkoutHero({
  plannedSession,
  decisionData,
  decisionSaved,
  userChoice,
  savingDecision,
  completedSession,
  onUnlinkActivity,
  onOpenReport,
  onSaveDirectDecision,
  onOpenCustomChoice,
  onModifyDecision,
  onOpenDetails,
  onQuickReduceTime,
  onPostponeToTomorrow,
  onToggleTerrainMode
}) {
  const [showOptions, setShowOptions] = useState(false);
  const [sessionOverride, setSessionOverride] = useState(null);
  const [showHillyGuide, setShowHillyGuide] = useState(false);
  const [copiedWorkout, setCopiedWorkout] = useState(false);

  const activeSession = sessionOverride || plannedSession;
  const isHilly = Boolean(activeSession?.is_terrain_adapted || activeSession?.terrain_mode === 'hilly');

  const workoutBlocks = plannedSession ? parseWorkoutBlocks(activeSession) : null;

  const handleCopyWorkout = async () => {
    if (!activeSession) return;
    const text = generateIntervalsWorkoutText(activeSession);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedWorkout(true);
      setTimeout(() => setCopiedWorkout(false), 2000);
    } catch (err) {
      console.warn('Errore copia appunti:', err);
    }
  };

  const compliance = (completedSession && plannedSession)
    ? evaluateSessionCompliance(plannedSession, completedSession.activity || completedSession)
    : null;

  const handleTerrainToggle = (newIsHilly) => {
    if (!plannedSession) return;
    const updated = toggleSessionTerrainMode(activeSession, newIsHilly);
    setSessionOverride(updated);
    if (newIsHilly) {
      setShowHillyGuide(true);
    } else {
      setShowHillyGuide(false);
    }
    if (onToggleTerrainMode) {
      onToggleTerrainMode(newIsHilly, updated);
    }
  };

  // Mappatura semaforo pulita
  const getSessionTag = () => {
    if (completedSession) return 'Sessione di Oggi · COMPLETATA ✓';
    const color = decisionData?.suggested_color;
    if (color === 'stop_pain') return 'Stop Precauzionale · Dolore';
    if (color === 'override_pain') return 'Attenzione · Fastidio Muscolare';
    if (color === 'red') return 'Riduzione Carico · Scarico';
    if (color === 'yellow') return 'Cautela · Fatica Rilevata';
    const typeLabel = plannedSession?.type || 'Allenamento';
    return `Sessione di Oggi · ${typeLabel.toUpperCase()}`;
  };

  // Estrai eventuale ritmo target inserito in descrizione tipo [Ritmo: 7:09 min/km]
  let explicitPace = null;
  let cleanDesc = plannedSession?.description || '';
  const paceTagMatch = cleanDesc.match(/\[Ritmo:\s*([^\]]+)\]/i);
  if (paceTagMatch) {
    explicitPace = normalizePaceInput(paceTagMatch[1]);
    cleanDesc = cleanDesc.replace(/\[Ritmo:\s*[^\]]+\]\s*/i, '').trim();
  }

  // Formattazione ritmo target
  const formatPace = () => {
    if (!plannedSession) return null;
    if (explicitPace) return explicitPace.replace(/\s*(?:min\/km|\/km)\s*$/i, '');
    const km = Number(plannedSession.target_km);
    const min = Number(plannedSession.target_min);
    if (min > 0 && km > 0) {
      const minPerKm = min / km;
      const m = Math.floor(minPerKm);
      const s = Math.round((minPerKm - m) * 60);
      const adjM = s === 60 ? m + 1 : m;
      const adjS = s === 60 ? 0 : s;
      return `${adjM}:${adjS < 10 ? '0' : ''}${adjS}`;
    }
    if (plannedSession.pace_min && plannedSession.pace_max) {
      return `${plannedSession.pace_min}-${plannedSession.pace_max}`;
    }
    if (plannedSession.target_pace) {
      return String(plannedSession.target_pace).replace(/\s*(?:min\/km|\/km)\s*$/i, '');
    }
    return null;
  };

  const targetKm = plannedSession?.target_km ? Number(plannedSession.target_km).toFixed(1) : null;
  const targetMin = plannedSession?.target_min ? String(plannedSession.target_min) : (targetKm ? String(Math.round(Number(targetKm) * 5.5)) : null);
  const targetPace = formatPace();

  const typeLabels = {
    facile: 'Corsa Facile',
    lungo: 'Lungo Rigenerante',
    medio: 'Corsa Media',
    soglia: 'Corsa a Soglia',
    ripetute: 'Ripetute / Intervalli',
    gara: 'Gara Target',
    riposo: 'Riposo Totale',
    test: 'Test Fisiologico'
  };

  const fallbackTypeTitle = plannedSession?.type ? (typeLabels[plannedSession.type] || plannedSession.type) : 'Allenamento Previsto';
  const sessionTitle = plannedSession
    ? (cleanDesc || fallbackTypeTitle)
    : 'Recupero & Giornata Libera';

  return (
    <div className="px-6 mt-5">
      <div 
        className="rounded-[22px] p-5 transition-all"
        style={{ background: 'var(--bg-card)' }}
      >
        {/* Top Tag pulito in rosso atletico come in Bolt */}
        <p className={`text-[11px] font-bold uppercase tracking-[0.14em] ${completedSession ? 'text-emerald-400' : 'text-primary'}`}>
          {getSessionTag()}
        </p>

        {/* Titolo Sessione */}
        <h2 
          className="font-condensed mt-3 text-[28px] font-bold leading-[1.05] tracking-tight"
          style={{ color: 'var(--text-main)' }}
        >
          {completedSession?.activity?.name || completedSession?.activity?.raw_json?.name || completedSession?.sessionLog?.session_type || sessionTitle}
        </h2>

        {/* Selettore Terreno a 1-Tap (Pianeggiante vs Misto/Collinare) */}
        {plannedSession && !completedSession && plannedSession.type !== 'riposo' && (
          <div className="flex items-center justify-between mt-3 mb-1">
            <div 
              className="inline-flex items-center gap-1 p-0.5 rounded-lg border text-[11px] font-bold"
              style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-card-elevated)' }}
            >
              <button
                type="button"
                onClick={() => handleTerrainToggle(false)}
                className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${!isHilly ? 'bg-white/15 text-white shadow-xs font-bold' : 'text-muted hover:text-white'}`}
              >
                🏞️ Pianura
              </button>
              <button
                type="button"
                onClick={() => handleTerrainToggle(true)}
                className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${isHilly ? 'bg-amber-500/25 text-amber-300 border border-amber-500/40 shadow-xs font-bold' : 'text-muted hover:text-white'}`}
              >
                ⛰️ Misto / Collinare
              </button>
            </div>

            {isHilly && (
              <button
                type="button"
                onClick={() => setShowHillyGuide(!showHillyGuide)}
                className="text-[11px] font-bold text-amber-300 hover:text-amber-200 underline cursor-pointer flex items-center gap-0.5"
              >
                <span>Guida Tattica</span>
                {showHillyGuide ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              </button>
            )}
          </div>
        )}

        {/* Guida Tattica Espandibile per percorsi collinari */}
        {isHilly && showHillyGuide && !completedSession && (
          <div className="mt-2.5 mb-2 p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs animate-fadeIn">
            <p className="font-bold text-amber-300 mb-1.5 flex items-center gap-1">
              🧭 Guida Tattica al Terreno Misto / Collinare
            </p>
            <div className="space-y-1 text-[11px]" style={{ color: 'var(--text-main)' }}>
              <p>⛰️ <strong>In Salita:</strong> FC e respiro costanti (+20-40"/km accettato, non forzare per mantenere il passo).</p>
              <p>📉 <strong>In Discesa:</strong> Cadenza rapida (180 spm), appoggio morbido, non frenare con il tallone.</p>
              <p>⏱️ <strong>Tratti a Ritmo Gara:</strong> Convertiti in Z4 Cardio (RPE 6.5-7) costante.</p>
            </div>
          </div>
        )}

        {/* Metriche Chiave nel trio identico al prototipo Bolt */}
        {completedSession ? (
          <div>
            <div className="flex items-baseline gap-3 mt-4">
              <MetricItem value={completedSession.actualKm != null ? `${completedSession.actualKm}` : '—'} unit="km" />
              <span className="text-[20px]" style={{ color: 'var(--text-tertiary)' }}>·</span>
              <MetricItem value={completedSession.actualMin != null ? `${completedSession.actualMin}` : '—'} unit="min" />
              {completedSession.actualPace && (
                <>
                  <span className="text-[20px]" style={{ color: 'var(--text-tertiary)' }}>·</span>
                  <MetricItem value={completedSession.actualPace} unit="" accent />
                </>
              )}
            </div>
            {plannedSession && (
              <p className="mt-2 text-[11px] font-medium text-muted">
                Target pianificato: {targetKm ? `${targetKm} km` : ''} {plannedSession.type ? `(${plannedSession.type})` : ''} · RPE effettivo: <strong className="text-main">{completedSession.actualRpe}/10</strong>
              </p>
            )}

            {/* Pillola Deriva Cardiaca Pw:Hr se rilevata */}
            {(() => {
              const driftVal = completedSession.actualDriftPct != null 
                ? completedSession.actualDriftPct 
                : (completedSession.activity ? calculateCardiacDrift(completedSession.activity) : (completedSession.sessionLog?.drift_pct != null ? Number(completedSession.sessionLog.drift_pct) : null));
              
              if (driftVal === null || isNaN(driftVal)) return null;

              const isStable = driftVal <= 5.0;
              const isMod = driftVal <= 7.0;

              return (
                <div className="mt-2.5 flex items-center gap-2">
                  <span 
                    className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                      isStable 
                        ? 'bg-emerald-500/15 text-emerald-500 dark:text-emerald-400 border-emerald-500/30' 
                        : (isMod ? 'bg-amber-500/15 text-amber-500 dark:text-amber-400 border-amber-500/30' : 'bg-rose-500/15 text-rose-500 dark:text-rose-400 border-rose-500/30')
                    }`}
                    title="Disaccoppiamento Aerobico (rapporto Passo/FC tra prima e seconda metà)"
                  >
                    <Zap size={11} className="shrink-0" />
                    <span>Deriva Pw:Hr: {driftVal > 0 ? '+' : ''}{driftVal}%</span>
                    <span className="text-[9px] font-medium opacity-90">
                      · {isStable ? 'Stabile' : (isMod ? 'Moderata' : 'Elevata')}
                    </span>
                  </span>
                </div>
              );
            })()}

            {/* Box Valutazione Ritmo & Compliance Tattica (Eseguito vs Pianificato) */}
            {compliance && compliance.status !== 'unknown' && (
              <div 
                className={`mt-3 p-3 rounded-xl border text-xs transition-all ${
                  compliance.badgeColor === 'warning'
                    ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                    : (compliance.badgeColor === 'success'
                        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                        : 'bg-blue-500/15 border-blue-500/35 text-blue-300')
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold mb-1">
                  {compliance.badgeColor === 'warning' ? (
                    <AlertTriangle size={14} className="text-amber-400 shrink-0" />
                  ) : (
                    <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                  )}
                  <span>{compliance.title}</span>
                </div>
                <p className="text-[11px] leading-relaxed opacity-95">
                  {compliance.message}
                </p>
              </div>
            )}
          </div>
        ) : plannedSession ? (
          isHilly ? (
            <div>
              <div className="flex items-baseline gap-3 mt-3">
                <MetricItem value={activeSession.target_min || activeSession.targetDurationMinutes || targetMin || '—'} unit="min" />
                <span className="text-[20px]" style={{ color: 'var(--text-tertiary)' }}>·</span>
                <MetricItem 
                  value={activeSession.targetRpeRange ? `${activeSession.targetRpeRange.min}-${activeSession.targetRpeRange.max}` : `${activeSession.expected_rpe || 6}`} 
                  unit="RPE" 
                  accent 
                />
                {activeSession.targetHrZone && (
                  <>
                    <span className="text-[20px]" style={{ color: 'var(--text-tertiary)' }}>·</span>
                    <MetricItem value={activeSession.targetHrZone} unit="" />
                  </>
                )}
              </div>
              <p className="mt-2 text-[11px] font-medium text-amber-300/90">
                ⛰️ Durata & Sforzo primari · Stima secondaria: ~{targetKm} km (ignora il passo al km)
              </p>
            </div>
          ) : (
            <div className="flex items-baseline gap-3 mt-4">
              <MetricItem value={targetKm || '—'} unit="km" />
              <span className="text-[20px]" style={{ color: 'var(--text-tertiary)' }}>·</span>
              <MetricItem value={targetMin || '—'} unit="min" />
              {targetPace && (
                <>
                  <span className="text-[20px]" style={{ color: 'var(--text-tertiary)' }}>·</span>
                  <MetricItem value={targetPace} unit="/km" accent />
                </>
              )}
            </div>
          )
        ) : (
          <p className="mt-3 text-[13px] font-medium" style={{ color: 'var(--text-muted)' }}>
            Nessun allenamento programmato. Recupero attivo, mobilità o riposo completo.
          </p>
        )}

        {/* Struttura Intervalli o Dettaglio Seduta con Tasto Copia per Orologio */}
        {plannedSession && !completedSession && plannedSession.type !== 'riposo' && (
          <div className="mt-3.5 pt-3 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            {workoutBlocks?.isInterval ? (
              <div 
                className="p-3 rounded-xl border space-y-2 text-xs transition-all"
                style={{ 
                  background: 'var(--bg-card-elevated)', 
                  borderColor: 'var(--border-subtle)' 
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[11px] uppercase tracking-wider text-muted">
                    ⚡ Struttura Intervalli
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyWorkout}
                    className="text-[11px] font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer transition active:scale-95"
                    title="Copia la sintassi compatibile con Intervals.icu e Garmin"
                  >
                    {copiedWorkout ? (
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
                <div className="grid grid-cols-3 gap-2 text-center pt-1">
                  <div className="p-2 rounded-lg bg-black/10 dark:bg-black/30">
                    <span className="text-[10px] text-muted block font-semibold">Risc</span>
                    <span className="font-condensed font-bold text-xs">{workoutBlocks.warmup.distanceKm} km</span>
                  </div>
                  <div className="p-2 rounded-lg bg-primary/15 border border-primary/30">
                    <span className="text-[10px] text-primary block font-bold">Lavoro</span>
                    <span className="font-condensed font-bold text-xs text-main">
                      {workoutBlocks.mainSet.reps}x {workoutBlocks.mainSet.workFraction}
                    </span>
                    <span className="text-[10px] block opacity-90 text-main">@ {workoutBlocks.mainSet.workPace}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-black/10 dark:bg-black/30">
                    <span className="text-[10px] text-muted block font-semibold">Defat</span>
                    <span className="font-condensed font-bold text-xs">{workoutBlocks.cooldown.distanceKm} km</span>
                  </div>
                </div>
                <div className="text-[10px] text-muted text-center pt-0.5">
                  Recupero: <strong className="text-main">{workoutBlocks.mainSet.recoveryTime}</strong> ({workoutBlocks.mainSet.recoveryHint})
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-muted font-medium">Pronto per uscire a correre?</span>
                <button
                  type="button"
                  onClick={handleCopyWorkout}
                  className="text-[11px] font-bold text-primary hover:underline flex items-center gap-1.5 cursor-pointer transition active:scale-95 py-1 px-2.5 rounded-lg border border-primary/30 bg-primary/10"
                  title="Copia la sintassi per Intervals.icu / Garmin"
                >
                  {copiedWorkout ? (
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
            )}
          </div>
        )}

        {/* Pulsante Azione Principale a 1-click */}
        <div className="mt-5 space-y-2.5">
          {completedSession ? (
            <>
              <div 
                className="flex items-center justify-between p-3.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 text-xs sm:text-sm font-bold"
              >
                <div className="flex items-center gap-2 truncate pr-2">
                  <Check size={16} className="text-emerald-400 flex-shrink-0" />
                  <span className="truncate">Attività collegata con successo ({completedSession.actualKm} km)</span>
                </div>
                {onUnlinkActivity && (
                  <button
                    type="button"
                    onClick={onUnlinkActivity}
                    className="text-[11px] font-bold text-amber-300 hover:text-amber-200 underline cursor-pointer flex-shrink-0 ml-2"
                  >
                    Scollega
                  </button>
                )}
              </div>

              {onOpenReport && (
                <button
                  type="button"
                  onClick={onOpenReport}
                  className="h-[48px] w-full rounded-xl text-[14px] font-extrabold text-white transition hover:brightness-110 active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2 shadow-sm btn-athletic"
                  style={{ background: 'var(--brand-primary)' }}
                >
                  <Activity size={17} />
                  <span>📊 Consulta Report Corsa & Deriva</span>
                </button>
              )}
            </>
          ) : decisionSaved ? (
            <div 
              className="flex items-center justify-between p-3.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 text-xs sm:text-sm font-bold"
            >
              <div className="flex items-center gap-2 truncate pr-2">
                <Check size={16} className="text-emerald-400 flex-shrink-0" />
                <span className="truncate">Decisione registrata: {userChoice}</span>
              </div>
              <button
                type="button"
                onClick={onModifyDecision}
                className="text-[11px] font-bold text-muted hover:text-main underline cursor-pointer flex-shrink-0"
              >
                Modifica
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={savingDecision}
              onClick={() => onSaveDirectDecision(
                plannedSession 
                  ? `Eseguo l'allenamento previsto (${targetKm ? `${targetKm} km ` : ''}${plannedSession.type || ''})`
                  : 'Giorno di recupero rispettato'
              )}
              className="h-[52px] w-full rounded-xl text-[15px] font-extrabold text-white transition hover:brightness-110 active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2 btn-athletic"
              style={{ background: 'var(--brand-primary)' }}
            >
              <span>{savingDecision ? 'Salvataggio...' : (plannedSession ? 'Inizia / Registra Allenamento' : 'Conferma Recupero')}</span>
            </button>
          )}

          {/* Micro-Azioni Vita Reale a 1-Tap (Se c'è una seduta in programma non ancora completata) */}
          {plannedSession && !completedSession && !decisionSaved && (onQuickReduceTime || onPostponeToTomorrow) && (
            <div className="grid grid-cols-2 gap-2 mt-2 pt-1 animate-fadeIn">
              {onQuickReduceTime && (
                <button
                  type="button"
                  onClick={onQuickReduceTime}
                  className="py-2 px-2.5 rounded-xl text-[11px] font-bold border transition active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    background: 'var(--bg-card-elevated)',
                    color: 'var(--text-main)'
                  }}
                  title="Ricalcola la seduta accorciandola a 30 minuti"
                >
                  <span>⏱️ Ho solo 30 min</span>
                </button>
              )}

              {onPostponeToTomorrow && (
                <button
                  type="button"
                  onClick={onPostponeToTomorrow}
                  className="py-2 px-2.5 rounded-xl text-[11px] font-bold border transition active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    background: 'var(--bg-card-elevated)',
                    color: 'var(--text-main)'
                  }}
                  title="Sposta la seduta di allenamento a domani"
                >
                  <span>🗓️ Sposta a domani</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Link Dettagli & Opzioni */}
        <div className="mt-3 flex items-center justify-between text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
          <button
            type="button"
            onClick={onOpenDetails}
            className="flex items-center gap-1 hover:text-white transition cursor-pointer"
          >
            <span>Dettagli e calcolo coach</span>
            <ChevronRight size={13} />
          </button>

          {!decisionSaved && plannedSession && (
            <button
              type="button"
              onClick={() => setShowOptions(!showOptions)}
              className="text-primary hover:underline cursor-pointer"
            >
              {showOptions ? 'Chiudi opzioni' : 'Altre scelte...'}
            </button>
          )}
        </div>

        {/* Disclaimer medico contestuale su semaforo rosso / dolore S5 */}
        {['red', 'override_pain', 'stop_pain'].includes(decisionData?.suggested_color) && (
          <div className="mt-3 p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-[10px] text-red-400 leading-snug">
            <strong>Nota di sicurezza:</strong> Athena Coach non è un dispositivo medico. In presenza di dolore acuto, persistente o sintomi cardiovascolari, sospendi l&apos;attività e consulta un medico dello sport o un fisioterapista.
          </div>
        )}

        {/* Opzioni secondarie rapide se cliccato "Altre scelte" */}
        {showOptions && !decisionSaved && (
          <div className="mt-3 pt-3 border-t flex flex-wrap gap-2 animate-fadeIn" style={{ borderColor: 'var(--border-subtle)' }}>
            <button
              type="button"
              onClick={() => {
                onSaveDirectDecision('Scala a corsa facile (6 km)');
                setShowOptions(false);
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-bold border hover:bg-white/5 transition"
              style={{ borderColor: 'var(--border-soft)', color: 'var(--text-main)' }}
            >
              🏃 Scala a facile (6 km)
            </button>
            <button
              type="button"
              onClick={() => {
                onSaveDirectDecision('Riposo totale');
                setShowOptions(false);
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-bold border hover:bg-white/5 transition"
              style={{ borderColor: 'var(--border-soft)', color: 'var(--text-main)' }}
            >
              🛋️ Riposo totale
            </button>
            <button
              type="button"
              onClick={() => {
                onOpenCustomChoice();
                setShowOptions(false);
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-bold text-primary hover:underline"
            >
              Personalizza...
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function MetricItem({ value, unit, accent = false }) {
  return (
    <div className="flex items-baseline gap-1">
      <span 
        className="font-condensed text-[30px] font-bold leading-none" 
        style={{ color: accent ? 'var(--brand-primary)' : 'var(--text-main)' }}
      >
        {value}
      </span>
      <span className="text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>
        {unit}
      </span>
    </div>
  );
}
