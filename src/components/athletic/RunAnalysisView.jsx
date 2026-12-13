import React, { useState, useEffect } from 'react';
import { MapPin, Clock3, Gauge, HeartPulse, Zap, MessageCircle, ChevronDown, ChevronUp, ArrowLeft, HelpCircle, Sparkles, ShieldCheck } from 'lucide-react';
import { getUnifiedActivities } from '../../lib/selfCoaching';
import { calculateCardiacDrift } from '../../lib/sentinels';
import { formatSpeedToPace, formatDuration } from '../../lib/ai';
import { formatPace } from '../../lib/formatters';
import { formatDate } from '../../lib/dateUtils';
import { useAI } from '../../hooks/useAI';
const AI_DISCLAIMER_SHORT = 'Analisi dimostrativa generata localmente a solo scopo informativo.';

export default function RunAnalysisView({ selectedActivity: propActivity, onClearActivity, onBack, backLabel = 'Attività' }) {
  const [activities, setActivities] = useState([]);
  const [currentActivity, setCurrentActivity] = useState(propActivity || null);
  const [loadingList, setLoadingList] = useState(!propActivity);
  const [activeLap, setActiveLap] = useState('02');
  const [showDriftGuide, setShowDriftGuide] = useState(false);
  const {
    getCachedActivityFeedback,
    getActivityFeedback,
    loading: aiLoading,
    error: aiError,
    requiresAIConsent,
    clearError,
  } = useAI();
  const [aiFeedback, setAiFeedback] = useState('');
  const [grantingConsent, setGrantingConsent] = useState(false);

  // Sincronizza se il prop cambia dall'esterno
  useEffect(() => {
    if (propActivity) {
      setCurrentActivity(propActivity);
    }
  }, [propActivity]);

  // Carica le attività recenti se nessuna è selezionata
  useEffect(() => {
    if (propActivity) return;
    getUnifiedActivities({ limit: 15 })
      .then((data) => {
        setActivities(data || []);
        if (data && data.length > 0) {
          setCurrentActivity(data[0]);
        }
        setLoadingList(false);
      })
      .catch((err) => {
        console.warn('Errore getUnifiedActivities in RunAnalysisView:', err);
        setLoadingList(false);
      });
  }, [propActivity]);

  // Carica SOLO l'eventuale feedback già salvato nel DB (zero chiamate automatiche a Gemini!)
  useEffect(() => {
    let active = true;
    setAiFeedback('');
    clearError();
    if (currentActivity?.id) {
      getCachedActivityFeedback(currentActivity)
        .then((cached) => {
          if (active && cached) setAiFeedback(cached);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [currentActivity, getCachedActivityFeedback]);

  const handleRequestAIFeedback = async (forceRegenerate = false) => {
    if (!currentActivity) return;
    const result = await getActivityFeedback(currentActivity, { forceRegenerate });
    if (result) setAiFeedback(result);
  };

  const handleGrantAIConsentAndRun = async () => {
    setGrantingConsent(true);
    try {
      clearError();
      await handleRequestAIFeedback(false);
    } catch (err) {
      console.error('Errore salvataggio consenso AI:', err);
    } finally {
      setGrantingConsent(false);
    }
  };

  // Se non abbiamo attività, mostriamo skeleton
  if (loadingList && !currentActivity) {
    return (
      <div className="space-y-4 animate-pulse px-6 pt-5">
        <div className="h-8 w-32 rounded-xl" style={{ background: 'var(--bg-card)' }}></div>
        <div className="h-44 w-full rounded-[22px]" style={{ background: 'var(--bg-card)' }}></div>
      </div>
    );
  }

  // Dati calcolati per l'attività selezionata
  const km = currentActivity?.distance_km != null 
    ? Number(currentActivity.distance_km).toFixed(2) 
    : (currentActivity?.distance ? (Number(currentActivity.distance) / 1000).toFixed(2) : (currentActivity?.distance_m ? (Number(currentActivity.distance_m) / 1000).toFixed(2) : '--'));

  const movingSecs = currentActivity?.moving_time ?? currentActivity?.moving_s;
  const duration = movingSecs ? formatDuration(movingSecs) : '--';

  let pace = '--';
  if (currentActivity?.avg_pace_s_km) {
    const m = Math.floor(currentActivity.avg_pace_s_km / 60);
    const s = String(currentActivity.avg_pace_s_km % 60).padStart(2, '0');
    pace = `${m}'${s}"`;
  } else if (currentActivity?.average_speed) {
    pace = formatSpeedToPace(currentActivity.average_speed);
  }

  const hrAvg = currentActivity?.average_heartrate 
    ? Math.round(currentActivity.average_heartrate) 
    : (currentActivity?.avg_hr ? Math.round(currentActivity.avg_hr) : '--');

  const decoupling = calculateCardiacDrift(currentActivity);
  const hasDecoupling = decoupling !== null && !isNaN(decoupling);

  let driftLabel = 'Aerobicamente Stabile';
  let driftBadgeColor = 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30';
  let driftSummary = 'Rapporto velocità/FC costante. Il metabolismo lipidico è rimasto dominante con eccellente stabilità cardiovascolare.';

  if (hasDecoupling) {
    if (decoupling > 7.0) {
      driftLabel = 'Deriva Cardiaca Elevata';
      driftBadgeColor = 'text-rose-400 bg-rose-500/10 border-rose-500/30';
      driftSummary = 'Aumento marcato della frequenza cardiaca a parità di passo nella seconda metà. Indica deplezione di glicogeno, disidratazione o ritmo superiore alla soglia aerobica.';
    } else if (decoupling > 5.0) {
      driftLabel = 'Deriva Cardiaca Moderata';
      driftBadgeColor = 'text-amber-400 bg-amber-500/10 border-amber-500/30';
      driftSummary = 'Lieve flessione dell\'efficienza aerobica nella seconda metà. Fisiologico per uscite lunghe o in condizioni di calore/umidità.';
    }
  }

  const tss = currentActivity?.load ? Math.round(Number(currentActivity.load)) : (currentActivity?.raw_json?.icu_training_load ? Math.round(Number(currentActivity.raw_json.icu_training_load)) : null);
  const elevation = currentActivity?.elevation_gain || currentActivity?.raw_json?.total_elevation_gain || 0;
  const maxHr = currentActivity?.max_heartrate || currentActivity?.raw_json?.max_heartrate || null;
  const avgCadence = currentActivity?.raw_json?.average_cadence ? Math.round(currentActivity.raw_json.average_cadence * 2) : null; // da rpm a spm se orologio ciclico
  const actDate = currentActivity?.start_ts || currentActivity?.start_date;
  const dateStr = actDate ? formatDate(actDate) : 'Recente';

  // Laps reali se presenti da Intervals.icu (icu_intervals) o da Strava (splits_metric)
  const icuIntervals = Array.isArray(currentActivity?.raw_json?.icu_intervals) && currentActivity.raw_json.icu_intervals.length > 0
    ? currentActivity.raw_json.icu_intervals.map((inter, idx) => {
        const lapDistKm = inter.distance ? (inter.distance / 1000).toFixed(2) + ' km' : '--';
        const lapSecs = inter.moving_time || inter.elapsed_time || 0;
        const lapPace = inter.distance && lapSecs > 0 ? formatSpeedToPace(inter.distance / lapSecs) : '--';
        return {
          lap: String(idx + 1).padStart(2, '0'),
          name: inter.type || inter.label || `Frazione ${idx + 1}`,
          distance: lapDistKm,
          pace: lapPace,
          time: formatDuration(lapSecs),
          detail: `FC Media: ${inter.average_heartrate ? Math.round(inter.average_heartrate) + ' bpm' : '--'} · Carico: ${inter.load || '--'}`
        };
      })
    : [];

  const stravaSplits = Array.isArray(currentActivity?.raw_json?.splits_metric) && currentActivity.raw_json.splits_metric.length > 0
    ? currentActivity.raw_json.splits_metric.map((split, idx) => {
        const lapDistKm = split.distance ? (split.distance / 1000).toFixed(2) + ' km' : `Km ${idx + 1}`;
        const lapSecs = split.moving_time || split.elapsed_time || 0;
        const lapPace = split.average_speed && split.average_speed > 0
          ? formatSpeedToPace(split.average_speed)
          : (split.distance && lapSecs > 0 ? formatSpeedToPace(split.distance / lapSecs) : '--');
        return {
          lap: String(split.split || idx + 1).padStart(2, '0'),
          name: `Chilometro ${idx + 1}`,
          distance: lapDistKm,
          pace: lapPace,
          time: formatDuration(lapSecs),
          detail: `FC Media: ${split.average_heartrate ? Math.round(split.average_heartrate) + ' bpm' : '--'} · Quota: ${split.elevation_difference != null ? (split.elevation_difference > 0 ? '+' : '') + Math.round(split.elevation_difference) + 'm' : '--'}`
        };
      })
    : [];

  const realIntervals = icuIntervals.length > 0 ? icuIntervals : stravaSplits;

  return (
    <div className="px-6 pt-5 pb-16 animate-fadeIn">
      {/* Back button se navigato da feed o da Today */}
      {(onBack || onClearActivity) && (
        <button
          onClick={onBack || onClearActivity}
          className="mb-4 flex items-center gap-1.5 text-[11px] font-bold transition active:opacity-60 cursor-pointer"
          style={{ color: 'var(--text-secondary)' }}
        >
          <ArrowLeft size={15} /> {backLabel}
        </button>
      )}

      {/* Intestazione Corsa */}
      <header>
        <p className="text-[10px] font-bold uppercase tracking-[0.14em]" style={{ color: 'var(--brand-primary)' }}>Analisi Corsa</p>
        <h1 className="mt-1 font-condensed text-[27px] font-bold leading-[1.08]" style={{ color: 'var(--text-main)' }}>
          {currentActivity?.name || 'Corsa di Allenamento'}
        </h1>
        <div className="mt-1.5 flex items-center gap-2 text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
          <span>{dateStr}</span>
          <span style={{ color: 'var(--text-tertiary)' }}>·</span>
          <span>Sincronizzata da {currentActivity?.source === 'strava' ? 'Strava' : 'Intervals.icu'}</span>
        </div>
      </header>

      {/* 4 Hero Metrics in griglia 2x2 pulita */}
      <section className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-[18px]" style={{ background: 'var(--border-soft)' }}>
        <div className="p-4" style={{ background: 'var(--bg-card)' }}>
          <div className="flex items-center gap-1.5" style={{ color: 'var(--text-tertiary)' }}>
            <MapPin size={13} />
            <span className="text-[10px] font-bold uppercase tracking-wide">Distanza</span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-1">
            <span className="font-condensed text-[28px] font-bold leading-none" style={{ color: 'var(--text-main)' }}>{km}</span>
            <span className="text-[10px] font-bold" style={{ color: 'var(--text-muted)' }}>km</span>
          </div>
        </div>

        <div className="p-4" style={{ background: 'var(--bg-card)' }}>
          <div className="flex items-center gap-1.5" style={{ color: 'var(--text-tertiary)' }}>
            <Clock3 size={13} />
            <span className="text-[10px] font-bold uppercase tracking-wide">Tempo</span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-1">
            <span className="font-condensed text-[28px] font-bold leading-none" style={{ color: 'var(--text-main)' }}>{duration}</span>
          </div>
        </div>

        <div className="p-4" style={{ background: 'var(--bg-card)' }}>
          <div className="flex items-center gap-1.5" style={{ color: 'var(--text-tertiary)' }}>
            <Gauge size={13} />
            <span className="text-[10px] font-bold uppercase tracking-wide">Ritmo Medio</span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-1">
            <span className="font-condensed text-[28px] font-bold leading-none" style={{ color: 'var(--brand-primary)' }}>{pace}</span>
            <span className="text-[10px] font-bold" style={{ color: 'var(--text-muted)' }}>/km</span>
          </div>
        </div>

        <div className="p-4" style={{ background: 'var(--bg-card)' }}>
          <div className="flex items-center gap-1.5" style={{ color: 'var(--text-tertiary)' }}>
            <HeartPulse size={13} />
            <span className="text-[10px] font-bold uppercase tracking-wide">FC Media</span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-1">
            <span className="font-condensed text-[28px] font-bold leading-none" style={{ color: 'var(--text-main)' }}>{hrAvg}</span>
            <span className="text-[10px] font-bold" style={{ color: 'var(--text-muted)' }}>bpm</span>
          </div>
        </div>
      </section>

      {/* Aerobic Efficiency & Decoupling */}
      <section className="mt-7">
        <div className="flex items-center justify-between mb-2">
          <h2 className="font-condensed text-[19px] font-bold" style={{ color: 'var(--text-main)' }}>
            Efficienza Aerobica & Deriva
          </h2>
          <button
            type="button"
            onClick={() => setShowDriftGuide(!showDriftGuide)}
            className="text-[11px] font-bold text-muted hover:text-main flex items-center gap-1 cursor-pointer transition active:scale-95"
            style={{ color: 'var(--text-secondary)' }}
          >
            <HelpCircle size={13} />
            <span>Guida Pw:Hr</span>
          </button>
        </div>

        <div className="rounded-[18px] p-4 border" style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-cyan-400/10 text-cyan-400">
                <Zap size={17} />
              </div>
              <div>
                <p className="text-[12px] font-bold leading-tight" style={{ color: 'var(--text-main)' }}>
                  Disaccoppiamento Aerobico (Pw:Hr)
                </p>
                {hasDecoupling ? (
                  <div className="mt-1 flex items-center gap-2 flex-wrap">
                    <span className="font-condensed text-base font-bold" style={{ color: 'var(--text-main)' }}>
                      {decoupling > 0 ? '+' : ''}{decoupling}%
                    </span>
                    <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${driftBadgeColor}`}>
                      {driftLabel}
                    </span>
                  </div>
                ) : (
                  <p className="mt-1 text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                    Dati cardio/intertempi insufficienti per il calcolo Pw:Hr
                  </p>
                )}
              </div>
            </div>
            {tss != null && (
              <div className="text-right">
                <p className="text-[9px] font-bold uppercase tracking-wide" style={{ color: 'var(--text-tertiary)' }}>Carico</p>
                <p className="mt-0.5 font-condensed text-[24px] font-bold leading-none" style={{ color: 'var(--text-main)' }}>
                  {tss} <span className="font-sans text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>TSS</span>
                </p>
              </div>
            )}
          </div>

          {hasDecoupling && (
            <p className="mt-2.5 text-[11px] leading-relaxed border-t pt-2.5" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
              {driftSummary}
            </p>
          )}

          {/* Guida Tattica Pw:Hr Espandibile (Progressive Disclosure) */}
          {showDriftGuide && (
            <div 
              className="mt-3 p-3.5 rounded-xl border text-[11px] space-y-1.5 animate-fadeIn"
              style={{
                borderColor: 'rgba(6, 182, 212, 0.3)',
                background: 'rgba(6, 182, 212, 0.06)'
              }}
            >
              <p className="font-bold text-cyan-400">Cos'è il Disaccoppiamento Aerobico (Pw:Hr)?</p>
              <p className="leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Misura lo scostamento tra lo sforzo (passo) e la risposta cardiovascolare (FC), confrontando la prima metà della corsa con la seconda:
              </p>
              <ul className="space-y-1 pl-1" style={{ color: 'var(--text-main)' }}>
                <li>🟢 <strong>&lt; 5.0%:</strong> Ottima tenuta. Il cuore non deriva a parità di passo, base lipidica Z2 consolidata.</li>
                <li>🟡 <strong>5.0% - 7.0%:</strong> Deriva fisiologica moderata. Tipica di uscite lunghe o temperature calde; cura l'idratazione.</li>
                <li>🔴 <strong>&gt; 7.0%:</strong> Flessione evidente. Indica ritmo di partenza troppo veloce per il motore attuale o riserve esaurite.</li>
              </ul>
            </div>
          )}

          {tss != null && (
            <div 
              className="mt-3.5 h-1.5 rounded-full overflow-hidden" 
              style={{ background: 'var(--border-soft)' }}
            >
              <div 
                className="h-full rounded-full bg-cyan-400" 
                style={{ width: `${Math.min(100, (tss / 120) * 100)}%` }} 
              />
            </div>
          )}
        </div>
      </section>

      {/* Tabella Splits / Laps Reali o Dettagli Tecnici */}
      <section className="mt-7">
        <div className="mb-2.5 flex items-end justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.13em]" style={{ color: 'var(--text-tertiary)' }}>
              {realIntervals.length > 0 ? 'Frazioni' : 'Dettagli Sessione'}
            </p>
            <h2 className="mt-0.5 font-condensed text-[20px] font-bold" style={{ color: 'var(--text-main)' }}>
              {realIntervals.length > 0 ? 'Analisi Intertempi' : 'Biometria & Corsa'}
            </h2>
          </div>
          {realIntervals.length > 0 && (
            <span className="text-[10px] font-bold" style={{ color: 'var(--text-tertiary)' }}>
              {realIntervals.length} FRAZIONI
            </span>
          )}
        </div>

        {realIntervals.length > 0 ? (
          <div className="overflow-hidden rounded-[18px]" style={{ background: 'var(--bg-card)' }}>
            <div 
              className="grid grid-cols-[40px_1fr_64px_58px] gap-2 border-b px-4 py-2.5 text-[9px] font-bold uppercase tracking-wide" 
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-tertiary)' }}
            >
              <span>Lap</span>
              <span>Session</span>
              <span>Dist</span>
              <span className="text-right">Passo</span>
            </div>

            {realIntervals.map((split) => {
              const active = activeLap === split.lap;
              return (
                <div key={split.lap} className="border-b last:border-b-0" style={{ borderColor: 'var(--border-subtle)' }}>
                  <button 
                    onClick={() => setActiveLap(active ? null : split.lap)} 
                    className="grid w-full grid-cols-[40px_1fr_64px_58px] items-center gap-2 px-4 py-3 text-left transition active:opacity-70 cursor-pointer"
                  >
                    <span className="font-condensed text-[16px] font-bold" style={{ color: active ? 'var(--brand-primary)' : 'var(--text-tertiary)' }}>
                      {split.lap}
                    </span>
                    <span>
                      <span className="block text-[11px] font-bold" style={{ color: 'var(--text-main)' }}>{split.name}</span>
                      <span className="mt-0.5 block text-[9px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>{split.time}</span>
                    </span>
                    <span className="text-[10px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                      {split.distance}
                    </span>
                    <span className="flex items-center justify-end gap-1 font-condensed text-[15px] font-bold" style={{ color: 'var(--text-main)' }}>
                      {split.pace}
                      {active ? <ChevronUp size={12} /> : <ChevronDown size={12} style={{ color: 'var(--text-tertiary)' }} />}
                    </span>
                  </button>
                  {active && (
                    <div className="mx-4 mb-3 border-l-2 border-primary pl-3 text-[10px] leading-relaxed animate-fadeIn" style={{ color: 'var(--text-muted)' }}>
                      {split.detail}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-[18px] p-4 border space-y-3" style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}>
            <p className="text-xs font-medium text-muted">
              Corsa registrata a ritmo continuo. Nessun intertempo manuale o intervallo strutturato rilevato.
            </p>
            <div className="grid grid-cols-3 gap-2 pt-1 border-t border-border">
              <div className="text-center p-2 rounded-xl" style={{ background: 'var(--bg-elevated)' }}>
                <span className="text-[9px] font-bold text-muted block uppercase">Dislivello</span>
                <span className="font-condensed text-base font-bold text-main">+{elevation}m</span>
              </div>
              <div className="text-center p-2 rounded-xl" style={{ background: 'var(--bg-elevated)' }}>
                <span className="text-[9px] font-bold text-muted block uppercase">FC Max</span>
                <span className="font-condensed text-base font-bold text-main">{maxHr ? `${Math.round(maxHr)} bpm` : '--'}</span>
              </div>
              <div className="text-center p-2 rounded-xl" style={{ background: 'var(--bg-elevated)' }}>
                <span className="text-[9px] font-bold text-muted block uppercase">Cadenza</span>
                <span className="font-condensed text-base font-bold text-main">{avgCadence ? `${avgCadence} spm` : '--'}</span>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Feedback AI Coach (ON-DEMAND, mai dati finti hardcoded) */}
      <section className="mt-7">
        <div className="flex items-center justify-between mb-2.5">
          <h2 className="font-condensed text-[19px] font-bold" style={{ color: 'var(--text-main)' }}>
            Coach Feedback
          </h2>
          {aiFeedback && !aiLoading && (
            <button
              type="button"
              onClick={() => handleRequestAIFeedback(true)}
              className="text-[11px] font-bold text-primary hover:underline cursor-pointer min-h-[36px] px-2"
            >
              Rigenera
            </button>
          )}
        </div>
        <div className="rounded-[18px] border-l-2 border-primary p-4 space-y-3" style={{ background: 'var(--bg-card-elevated)' }}>
          <div className="flex items-center gap-2">
            <MessageCircle size={16} className="text-primary" />
            <span className="text-[10px] font-bold uppercase tracking-[0.13em] text-primary">Athena Coach AI</span>
          </div>

          {aiLoading ? (
            <div className="flex items-center gap-2.5 py-2 text-xs font-semibold text-muted">
              <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              Analisi fisiologica in corso...
            </div>
          ) : requiresAIConsent ? (
            <div className="space-y-3">
              <p className="text-xs text-muted leading-relaxed">
                Per generare il feedback AI, i dati anonimizzati di questa seduta (passo, distanza, FC) vengono elaborati dal provider AI esterno (Google Gemini, senza nome né email).
              </p>
              <button
                type="button"
                disabled={grantingConsent}
                onClick={handleGrantAIConsentAndRun}
                className="w-full min-h-[44px] rounded-xl bg-primary text-white text-xs font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer"
              >
                <ShieldCheck size={15} />
                {grantingConsent ? 'Attivazione consenso...' : 'Acconsenti e genera analisi AI'}
              </button>
            </div>
          ) : aiError ? (
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-red-500">{aiError}</p>
              <button
                type="button"
                onClick={() => handleRequestAIFeedback(false)}
                className="min-h-[44px] px-4 rounded-xl bg-primary/15 text-primary text-xs font-bold active:scale-[0.98] cursor-pointer"
              >
                Riprova
              </button>
            </div>
          ) : aiFeedback ? (
            <>
              <p className="text-[12px] sm:text-[13px] font-medium leading-relaxed whitespace-pre-line" style={{ color: 'var(--text-main)' }}>
                {aiFeedback}
              </p>
              <p className="pt-2 border-t border-border text-[10px] text-muted leading-snug">
                {AI_DISCLAIMER_SHORT}
              </p>
            </>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-muted leading-relaxed">
                Nessuna analisi AI ancora generata per questa seduta. Richiedila su domanda per consumare un consulto solo quando ti serve.
              </p>
              <button
                type="button"
                onClick={() => handleRequestAIFeedback(false)}
                className="w-full min-h-[44px] rounded-xl bg-primary text-white text-xs font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer"
              >
                <Sparkles size={15} />
                Chiedi analisi ad Athena Coach
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
