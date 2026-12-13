import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { getCachedAuthUser } from '../lib/authHelper';
import {
  calculatePredictionErrorPct,
  classifyPrediction,
  equivalentTime,
  DEFAULT_PROTOCOL_TEMPLATE_V1
} from '../lib/goals';
import { saveRaceResult, saveRaceAnalysis } from '../lib/goals/goalsService';
import { generateRaceWhyAI } from '../lib/ai';
const AI_DISCLAIMER_SHORT = 'Analisi dimostrativa generata localmente a solo scopo informativo.';
import { formatDuration } from '../lib/formatters';
import { getLocalDateStr } from '../lib/dateUtils';

/**
 * RaceAnalysisWizard — Procedura guidata post-gara in 7 passi (Sezione 5.4)
 * 1. Dati ufficiali di gara
 * 2. Previsioni a confronto & errori %
 * 3. Classificazione automatica H1 / H2 / H3
 * 4. Stato pre-gara (ultimi 14 giorni: HRV, FC riposo, aderenza, sentinelle)
 * 5. Pacing (distribuzione passaggi, prima/seconda metà, deriva FC, calo finale)
 * 6. "Perché?" (riflessione guidata con prompt AI integrato)
 * 7. Decisioni per il blocco successivo (aggiornamento V0, nuovo riferimento, archiviazione)
 */
export default function RaceAnalysisWizard({ goal, onCompleted, onCancel }) {
  const [currentStep, setCurrentStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  // Passo 1: Dati ufficiali di gara
  const [officialTimeMin, setOfficialTimeMin] = useState('');
  const [officialTimeSec, setOfficialTimeSec] = useState('');
  const [raceDate, setRaceDate] = useState(goal?.race_date || getLocalDateStr());
  const [distanceM, setDistanceM] = useState(goal?.distance_m ? String(goal.distance_m) : '10000');
  const [rpe, setRpe] = useState('9');
  const [raceWeather, setRaceWeather] = useState('ottimale');
  const [tempCelsius, setTempCelsius] = useState('14');
  const [avgHr, setAvgHr] = useState('');
  const [maxHr, setMaxHr] = useState('');
  const [raceNotes, setRaceNotes] = useState('');

  // Passo 2: Previsioni da confrontare
  const [targetTimeS, setTargetTimeS] = useState(goal?.target_time_s || 2865);
  const [pacerTimeMin, setPacerTimeMin] = useState('47');
  const [pacerTimeSec, setPacerTimeSec] = useState('45');
  const [runalyzeTimeMin, setRunalyzeTimeMin] = useState('48');
  const [runalyzeTimeSec, setRunalyzeTimeSec] = useState('15');
  const [riegelTimeMin, setRiegelTimeMin] = useState('52');
  const [riegelTimeSec, setRiegelTimeSec] = useState('30');
  const [test30TimeMin, setTest30TimeMin] = useState('');
  const [test30TimeSec, setTest30TimeSec] = useState('');

  // Passo 4: Dati pre-gara (14 giorni)
  const [loadingPreRace, setLoadingPreRace] = useState(false);
  const [preRaceData, setPreRaceData] = useState({
    avgHrv: null,
    hrvTrend: 'n/d',
    avgRhr: null,
    rhrTrend: 'n/d',
    planAdherencePct: null,
    redDaysCount: 0,
    painSpikes: 0,
    sentinelSummary: 'Dati pre-gara in caricamento o non disponibili.'
  });

  // Passo 5: Pacing e passaggi
  const [firstHalfMin, setFirstHalfMin] = useState('23');
  const [firstHalfSec, setFirstHalfSec] = useState('40');
  const [secondHalfMin, setSecondHalfMin] = useState('24');
  const [secondHalfSec, setSecondHalfSec] = useState('10');
  const [pacingProfile, setPacingProfile] = useState('even'); // 'even' | 'negative_split' | 'positive_split'
  const [cardiacDriftNoticed, setCardiacDriftNoticed] = useState(false);
  const [finalKmDrop, setFinalKmDrop] = useState('nessuno'); // 'nessuno' | 'lieve' | 'marcato'

  // Passo 6: Riflessione e AI "Perché?"
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiError, setAiError] = useState(null);
  const [aiNeedsConsent, setAiNeedsConsent] = useState(false);
  const [aiHypothesisDraft, setAiHypothesisDraft] = useState('');
  const [athleteReflection, setAthleteReflection] = useState('');

  // Passo 7: Decisioni successive
  const [nextV0Action, setNextV0Action] = useState('update_with_race'); // 'update_with_race' | 'keep_current' | 'custom'
  const [customV0Km, setCustomV0Km] = useState('32');
  const [recoveryDaysAssigned, setRecoveryDaysAssigned] = useState(
    DEFAULT_PROTOCOL_TEMPLATE_V1.recovery_table_days?.[String(Math.round((goal?.distance_m || 10000) / 1000))] || 7
  );
  const [nextCycleFocus, setNextCycleFocus] = useState('Costruzione Invernale (Fase 3)');

  // Calcolo totale tempo ufficiale in secondi
  const totalOfficialS = (Number(officialTimeMin) || 0) * 60 + (Number(officialTimeSec) || 0);

  // Caricamento automatico delle metriche degli ultimi 14 giorni
  useEffect(() => {
    async function fetchPreRaceContext() {
      if (!goal?.race_date) return;
      setLoadingPreRace(true);
      try {
        const raceD = new Date(goal.race_date);
        const twoWeeksAgo = new Date(raceD);
        twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14);
        const startStr = getLocalDateStr(twoWeeksAgo);

        const user = await getCachedAuthUser();
        if (!user) return;

        const [
          { data: wellness },
          { data: dailyLogs },
          { data: decisions },
          { data: plannedSessions },
          { data: completedSessions }
        ] = await Promise.all([
          supabase.from('wellness_daily').select('*').eq('user_id', user.id).gte('date', startStr).lte('date', goal.race_date),
          supabase.from('daily_log').select('*').eq('user_id', user.id).gte('date', startStr).lte('date', goal.race_date),
          supabase.from('decisions').select('*').eq('user_id', user.id).gte('date', startStr).lte('date', goal.race_date),
          supabase.from('planned_sessions').select('id').eq('user_id', user.id).gte('date', startStr).lte('date', goal.race_date),
          supabase.from('session_log').select('id').eq('user_id', user.id).gte('date', startStr).lte('date', goal.race_date)
        ]);

        const hrvList = (wellness || []).filter(w => Number(w.hrv) > 0).map(w => Number(w.hrv));
        const rhrList = (wellness || []).filter(w => Number(w.rhr) > 0).map(w => Number(w.rhr));
        const painCount = (dailyLogs || []).filter(l => Number(l.pain_level) >= 3).length;
        const redCount = (decisions || []).filter(d => ['red', 'override_pain', 'stop_pain'].includes(d.suggested_color)).length;

        const avgH = hrvList.length > 0 ? Math.round(hrvList.reduce((a, b) => a + b, 0) / hrvList.length) : null;
        const avgR = rhrList.length > 0 ? Math.round(rhrList.reduce((a, b) => a + b, 0) / rhrList.length) : null;
        const plannedCount = (plannedSessions || []).length;
        const completedCount = (completedSessions || []).length;
        const adherencePct = plannedCount > 0 ? Math.min(100, Math.round((completedCount / plannedCount) * 100)) : null;

        setPreRaceData({
          avgHrv: avgH,
          hrvTrend: avgH === null ? 'n/d' : (avgH >= 45 ? 'stabile' : 'basso'),
          avgRhr: avgR,
          rhrTrend: avgR === null ? 'n/d' : (avgR <= 52 ? 'normale' : 'elevato'),
          planAdherencePct: adherencePct,
          redDaysCount: redCount,
          painSpikes: painCount,
          sentinelSummary: (hrvList.length === 0 && rhrList.length === 0 && plannedCount === 0)
            ? 'Nessun dato biometrico o pianificato registrato nei 14 giorni pre-gara.'
            : `${redCount} giorni rossi e ${painCount} picchi di dolore rilevati nei 14 giorni pre-gara.`
        });
      } catch (e) {
        console.warn('Avviso recupero dati pre-gara:', e);
      } finally {
        setLoadingPreRace(false);
      }
    }

    fetchPreRaceContext();
  }, [goal]);

  // Calcolo Previsioni ed Errori %
  const pacerTotalS = (Number(pacerTimeMin) || 0) * 60 + (Number(pacerTimeSec) || 0);
  const runalyzeTotalS = (Number(runalyzeTimeMin) || 0) * 60 + (Number(runalyzeTimeSec) || 0);
  const riegelTotalS = (Number(riegelTimeMin) || 0) * 60 + (Number(riegelTimeSec) || 0);
  const test30TotalS = (Number(test30TimeMin) || 0) * 60 + (Number(test30TimeSec) || 0);

  const predictionsMap = {
    target: { label: 'Target Obiettivo', timeS: targetTimeS },
    pacer: { label: 'Kiprun Pacer', timeS: pacerTotalS },
    runalyze: { label: 'Runalyze (Marathon Shape)', timeS: runalyzeTotalS },
    riegel: { label: 'Riegel da Riferimento', timeS: riegelTotalS }
  };
  if (test30TotalS > 0) {
    predictionsMap.test30 = { label: 'Test 30 Minuti', timeS: test30TotalS };
  }

  const errorsMap = {};
  Object.keys(predictionsMap).forEach(key => {
    const pTime = predictionsMap[key].timeS;
    if (pTime > 0 && totalOfficialS > 0) {
      errorsMap[key] = {
        errorPct: calculatePredictionErrorPct(pTime, totalOfficialS),
        hypothesis: classifyPrediction(pTime, totalOfficialS, DEFAULT_PROTOCOL_TEMPLATE_V1.hypothesis_band_pct || 2.0)
      };
    }
  });

  // Ipotesi prevalente rispetto al modello di allenamento (Pacer o Target)
  const primaryKey = predictionsMap.pacer.timeS > 0 ? 'pacer' : 'target';
  const dominantHypothesis = errorsMap[primaryKey]?.hypothesis || 'H2';

  // Chiamata autenticata al proxy AI server-side per analizzare il "Perché?" (Passo 6)
  const handleGenerateWhyAI = async () => {
    setAiGenerating(true);
    setAiError(null);
    setAiNeedsConsent(false);
    try {
      const promptPayload = {
        goalName: goal?.name || 'Gara 10K',
        targetTime: formatDuration(targetTimeS),
        officialTime: formatDuration(totalOfficialS),
        dominantHypothesis,
        errorsMap,
        preRaceData,
        pacing: {
          firstHalf: `${firstHalfMin}:${firstHalfSec}`,
          secondHalf: `${secondHalfMin}:${secondHalfSec}`,
          pacingProfile,
          cardiacDriftNoticed,
          finalKmDrop,
        },
        rpe,
        weather: `${raceWeather}, ${tempCelsius}°C`,
      };

      const analysisText = await generateRaceWhyAI(promptPayload);
      setAiHypothesisDraft(analysisText || 'Analisi completata.');
    } catch (err) {
      console.warn('Errore AI Post-Gara:', err);
      if (err?.code === 'requires_ai_consent' || /consenso/i.test(err?.message || '')) {
        setAiNeedsConsent(true);
        setAiError('Serve il tuo consenso esplicito per elaborare i dati di gara con il Coach AI.');
      } else if (err?.code === 'quota_exceeded' || /quota|limite/i.test(err?.message || '')) {
        setAiError(err.message || 'Quota consultazioni AI esaurita per questo periodo.');
      } else {
        setAiError(err?.message || 'Coach AI temporaneamente non disponibile: generata sintesi deterministica locale.');
        setAiHypothesisDraft(
          `Classificazione ${dominantHypothesis}: ` +
          (dominantHypothesis === 'H1'
            ? 'Il tempo finale è stato superiore alla previsione di oltre il 2%. Punti da esplorare: partenza troppo veloce o scarico pre-gara insufficiente.'
            : dominantHypothesis === 'H3'
            ? "Hai superato la stima di oltre il 2%. L'adattamento aerobico e la supercompensazione hanno reso più del previsto."
            : 'Il risultato è perfettamente centrato nella banda del ±2%. La capacità prestativa era accuratamente calibrata.')
        );
      }
    } finally {
      setAiGenerating(false);
    }
  };

  const handleEnableAiConsent = async () => {
    try {
      setAiNeedsConsent(false);
      setAiError(null);
      await handleGenerateWhyAI();
    } catch (err) {
      setAiError(err?.message || 'Errore nel salvataggio del consenso AI.');
    }
  };

  // Salvataggio Finale Analisi e Conclusione Goal
  const handleFinalSubmit = async () => {
    if (totalOfficialS <= 0) {
      alert('Inserisci un tempo ufficiale valido nel Passo 1.');
      setCurrentStep(1);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      // 1. Salva il risultato in race_results
      const savedResult = await saveRaceResult({
        goal_id: goal?.id,
        date: raceDate,
        distance_m: Number(distanceM),
        official_time_s: totalOfficialS,
        rpe: Number(rpe),
        conditions_json: {
          weather: raceWeather,
          temperature_c: Number(tempCelsius),
          avg_hr: avgHr ? Number(avgHr) : null,
          max_hr: maxHr ? Number(maxHr) : null
        },
        splits_json: [
          { split: 'prima_meta', time: `${firstHalfMin}:${firstHalfSec}` },
          { split: 'seconda_meta', time: `${secondHalfMin}:${secondHalfSec}` }
        ],
        notes: raceNotes
      });

      // 2. Salva l'analisi completa in race_analysis
      await saveRaceAnalysis({
        goal_id: goal?.id,
        race_result_id: savedResult.id,
        predictions_json: predictionsMap,
        errors_json: errorsMap,
        hypothesis: dominantHypothesis,
        pre_race_state_json: preRaceData,
        pacing_json: {
          first_half_s: (Number(firstHalfMin) || 0) * 60 + (Number(firstHalfSec) || 0),
          second_half_s: (Number(secondHalfMin) || 0) * 60 + (Number(secondHalfSec) || 0),
          profile: pacingProfile,
          cardiac_drift: cardiacDriftNoticed,
          final_km_drop: finalKmDrop
        },
        learnings: `${athleteReflection}\n\n[Sintesi Fisiologica]:\n${aiHypothesisDraft}`,
        next_actions_json: {
          next_v0_action: nextV0Action,
          custom_v0_km: nextV0Action === 'custom' ? Number(customV0Km) : null,
          recovery_days: Number(recoveryDaysAssigned),
          next_cycle_focus: nextCycleFocus,
          new_reference_race_id: savedResult.id
        }
      });

      if (onCompleted) onCompleted();
    } catch (err) {
      console.error('Errore durante il salvataggio dell\'analisi:', err);
      setError(err.message || 'Errore nel salvataggio dell\'analisi di gara.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card-theme rounded-2xl p-6 md:p-8 max-w-3xl mx-auto space-y-6 animate-fadeIn">
      {/* Header Wizard */}
      <div className="flex items-center justify-between border-b border-border pb-4">
        <div>
          <div className="flex items-center space-x-2">
            <span className="text-xs font-black uppercase tracking-wider text-primary bg-primary/10 px-2.5 py-0.5 rounded-full border border-primary/20">
              Protocollo Analisi Post-Gara
            </span>
            <span className="text-xs font-bold text-muted">Passo {currentStep} di 7</span>
          </div>
          <h2 className="text-xl font-black text-main tracking-tight mt-1">
            {goal?.name || 'Gara Obiettivo'} — Debriefing Strutturato
          </h2>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="btn-secondary text-xs px-3 py-1.5"
          >
            Annulla
          </button>
        )}
      </div>

      {/* Barra Progresso Fasi */}
      <div className="grid grid-cols-7 gap-1.5">
        {[
          '1. Risultato',
          '2. Previsioni',
          '3. Ipotesi',
          '4. Pre-Gara',
          '5. Pacing',
          '6. Perché?',
          '7. Azioni'
        ].map((title, i) => {
          const stepNum = i + 1;
          const isActive = stepNum === currentStep;
          const isDone = stepNum < currentStep;
          return (
            <div key={i} className="space-y-1">
              <div
                className={`h-1.5 rounded-full transition-all ${
                  isActive ? 'bg-primary' : isDone ? 'bg-emerald-500' : 'card-inner'
                }`}
              />
              <span className={`text-[9px] font-bold block truncate ${isActive ? 'text-primary' : 'text-muted'}`}>
                {title}
              </span>
            </div>
          );
        })}
      </div>

      {error && (
        <div className="p-3 bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-xs font-bold rounded-xl">
          {error}
        </div>
      )}

      {/* ========================================================
          PASSO 1: Dati Ufficiali di Gara
         ======================================================== */}
      {currentStep === 1 && (
        <div className="space-y-4 animate-fadeIn">
          <h3 className="text-sm font-extrabold text-main flex items-center space-x-2">
            <span>🏁</span>
            <span>1. Dati Ufficiali del Risultato di Gara</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-bold text-main block mb-1">
                Tempo Ufficiale Realizzato *
              </label>
              <div className="flex items-center space-x-2">
                <input
                  type="number"
                  placeholder="Minuti"
                  value={officialTimeMin}
                  onChange={(e) => setOfficialTimeMin(e.target.value)}
                  className="w-1/2 p-2.5 input-theme text-xs font-mono font-bold"
                  min="0"
                  required
                />
                <span className="font-bold text-muted">:</span>
                <input
                  type="number"
                  placeholder="Secondi"
                  value={officialTimeSec}
                  onChange={(e) => setOfficialTimeSec(e.target.value)}
                  className="w-1/2 p-2.5 input-theme text-xs font-mono font-bold"
                  min="0"
                  max="59"
                  required
                />
              </div>
              <span className="text-[10px] text-muted mt-1 block">
                {totalOfficialS > 0 ? `Tempo totale: ${formatDuration(totalOfficialS)}` : 'Es. 47 min 45 sec'}
              </span>
            </div>

            <div>
              <label className="text-xs font-bold text-main block mb-1">
                Data della Gara
              </label>
              <input
                type="date"
                value={raceDate}
                onChange={(e) => setRaceDate(e.target.value)}
                className="w-full p-2.5 input-theme text-xs font-medium"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-main block mb-1">
                Distanza Effettiva (metri)
              </label>
              <input
                type="number"
                value={distanceM}
                onChange={(e) => setDistanceM(e.target.value)}
                className="w-full p-2.5 input-theme text-xs font-mono"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-main block mb-1">
                RPE Sforzo Percepito (1 - 10)
              </label>
              <input
                type="number"
                value={rpe}
                onChange={(e) => setRpe(e.target.value)}
                min="1"
                max="10"
                className="w-full p-2.5 input-theme text-xs font-mono font-bold"
              />
              <span className="text-[10px] text-muted">9-10 = Gara a massimale / sprint finale</span>
            </div>

            <div>
              <label className="text-xs font-bold text-main block mb-1">
                Condizioni Meteo & Temperatura
              </label>
              <div className="flex space-x-2">
                <select
                  value={raceWeather}
                  onChange={(e) => setRaceWeather(e.target.value)}
                  className="w-2/3 p-2.5 input-theme text-xs font-medium"
                >
                  <option value="ottimale">Ottimale (asciutto, fresco)</option>
                  <option value="caldo">Caldo / Umido</option>
                  <option value="freddo">Freddo intenso</option>
                  <option value="vento_pioggia">Vento forte / Pioggia</option>
                </select>
                <input
                  type="number"
                  placeholder="°C"
                  value={tempCelsius}
                  onChange={(e) => setTempCelsius(e.target.value)}
                  className="w-1/3 p-2.5 input-theme text-xs font-mono"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-main block mb-1">
                Frequenza Cardiaca Media / Max (opzionale)
              </label>
              <div className="flex items-center space-x-2">
                <input
                  type="number"
                  placeholder="FC Media bpm"
                  value={avgHr}
                  onChange={(e) => setAvgHr(e.target.value)}
                  className="w-1/2 p-2.5 input-theme text-xs font-mono"
                />
                <input
                  type="number"
                  placeholder="FC Max bpm"
                  value={maxHr}
                  onChange={(e) => setMaxHr(e.target.value)}
                  className="w-1/2 p-2.5 input-theme text-xs font-mono"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          PASSO 2: Previsioni a Confronto
         ======================================================== */}
      {currentStep === 2 && (
        <div className="space-y-4 animate-fadeIn">
          <h3 className="text-sm font-extrabold text-main flex items-center space-x-2">
            <span>📊</span>
            <span>2. Previsioni delle Fonti a Confronto</span>
          </h3>
          <p className="text-xs text-muted">
            Confronto tra i modelli previsionali e il tempo ufficiale realizzato (<strong>{formatDuration(totalOfficialS)}</strong>).
          </p>

          <div className="space-y-3">
            {Object.keys(predictionsMap).map((key) => {
              const p = predictionsMap[key];
              const err = errorsMap[key];
              return (
                <div key={key} className="p-3.5 card-inner border flex items-center justify-between" style={{ borderColor: 'var(--border-subtle)' }}>
                  <div>
                    <span className="text-xs font-bold text-main block">{p.label}</span>
                    <span className="text-[11px] font-mono text-muted">
                      Stima: {formatDuration(p.timeS)}
                    </span>
                  </div>

                  <div className="text-right">
                    {err ? (
                      <div>
                        <span className={`text-xs font-extrabold font-mono ${
                          err.errorPct > 0 ? 'text-amber-600' : 'text-emerald-600'
                        }`}>
                          {err.errorPct > 0 ? `+${err.errorPct}%` : `${err.errorPct}%`}
                        </span>
                        <span className={`text-[10px] font-bold block uppercase ${
                          err.hypothesis === 'H1' ? 'text-amber-600' : err.hypothesis === 'H3' ? 'text-blue-600' : 'text-emerald-600'
                        }`}>
                          {err.hypothesis}
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs text-muted">N/D</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================
          PASSO 3: Classificazione Automatica Ipotesi (H1/H2/H3)
         ======================================================== */}
      {currentStep === 3 && (
        <div className="space-y-4 animate-fadeIn">
          <h3 className="text-sm font-extrabold text-main flex items-center space-x-2">
            <span>🔬</span>
            <span>3. Classificazione Automatica del Risultato (Banda ±2.0%)</span>
          </h3>

          <div className={`p-5 rounded-2xl border ${
            dominantHypothesis === 'H1'
              ? 'bg-amber-500/10 border-amber-500/30'
              : dominantHypothesis === 'H3'
              ? 'bg-blue-500/10 border-blue-500/30'
              : 'bg-emerald-500/10 border-emerald-500/30'
          } space-y-2`}>
            <div className="flex items-center space-x-2">
              <span className={`text-xs font-black uppercase px-2.5 py-0.5 rounded-full ${
                dominantHypothesis === 'H1'
                  ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                  : dominantHypothesis === 'H3'
                  ? 'bg-blue-500/20 text-blue-700 dark:text-blue-300'
                  : 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
              }`}>
                Ipotesi {dominantHypothesis}
              </span>
              <span className="text-xs font-extrabold text-main">
                {dominantHypothesis === 'H1' && 'Previsione troppo ottimista (+2%)'}
                {dominantHypothesis === 'H2' && 'Previsione sostanzialmente corretta (entro ±2%)'}
                {dominantHypothesis === 'H3' && 'Previsione conservativa (-2%)'}
              </span>
            </div>

            <p className="text-xs text-muted leading-relaxed font-medium">
              {dominantHypothesis === 'H1' &&
                'Il tempo realizzato è stato più lento del modello di oltre il 2%. Ciò indica una discrepanza tra la cilindrata teorica e la sostenibilità reale del ritmo, oppure fattori esogeni limitanti (tapering, condizioni meteo, pacing aggressivo).'}
              {dominantHypothesis === 'H2' &&
                'Il modello Kiprun Pacer / Athena ha centrato la prestazione entro il margine fisiologico previsto. La base aerobica e la gestione del ritmo sono risultate affidabili.'}
              {dominantHypothesis === 'H3' &&
                'La prestazione è stata significativamente più veloce del previsto. Il potenziale aerobico ha beneficiato di un forte effetto supercompensazione o il modello sottostimava la soglia.'}
            </p>
          </div>
        </div>
      )}

      {/* ========================================================
          PASSO 4: Stato Pre-Gara (Ultimi 14 giorni)
         ======================================================== */}
      {currentStep === 4 && (
        <div className="space-y-4 animate-fadeIn">
          <h3 className="text-sm font-extrabold text-main flex items-center space-x-2">
            <span>📈</span>
            <span>4. Stato Pre-Gara (Finestra Ultime 2 Settimane)</span>
          </h3>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 card-inner border rounded-xl" style={{ borderColor: 'var(--border-subtle)' }}>
              <span className="text-[10px] font-bold text-muted block uppercase">HRV Medio</span>
              <span className="text-base font-extrabold text-primary">
                {preRaceData.avgHrv != null ? `${preRaceData.avgHrv} ms` : '—'}
              </span>
              <span className="text-[10px] text-muted block">Trend {preRaceData.hrvTrend}</span>
            </div>

            <div className="p-3 card-inner border rounded-xl" style={{ borderColor: 'var(--border-subtle)' }}>
              <span className="text-[10px] font-bold text-muted block uppercase">FC a Riposo</span>
              <span className="text-base font-extrabold text-main">
                {preRaceData.avgRhr != null ? `${preRaceData.avgRhr} bpm` : '—'}
              </span>
              <span className="text-[10px] text-muted block">Stato {preRaceData.rhrTrend}</span>
            </div>

            <div className="p-3 card-inner border rounded-xl" style={{ borderColor: 'var(--border-subtle)' }}>
              <span className="text-[10px] font-bold text-muted block uppercase">Aderenza Piano</span>
              <span className="text-base font-extrabold text-emerald-600 dark:text-emerald-400">
                {preRaceData.planAdherencePct != null ? `${preRaceData.planAdherencePct}%` : '—'}
              </span>
              <span className="text-[10px] text-muted block">Sedute chiave svolte</span>
            </div>

            <div className="p-3 card-inner border rounded-xl" style={{ borderColor: 'var(--border-subtle)' }}>
              <span className="text-[10px] font-bold text-muted block uppercase">Semafori Rossi</span>
              <span className="text-base font-extrabold text-main">{preRaceData.redDaysCount}</span>
              <span className="text-[10px] text-muted block">Picchi dolore: {preRaceData.painSpikes}</span>
            </div>
          </div>

          <div className="p-3.5 bg-orange-500/10 border border-orange-500/30 rounded-xl text-xs text-orange-800 dark:text-orange-200">
            <strong>Sentinelle &amp; Sensazioni:</strong> {preRaceData.sentinelSummary}
          </div>
        </div>
      )}

      {/* ========================================================
          PASSO 5: Profilo di Pacing
         ======================================================== */}
      {currentStep === 5 && (
        <div className="space-y-4 animate-fadeIn">
          <h3 className="text-sm font-extrabold text-main flex items-center space-x-2">
            <span>⏱️</span>
            <span>5. Profilo di Pacing e Distribuzione dello Sforzo</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-bold text-main block mb-1">
                Prima Metà Gara (5K o prima parte)
              </label>
              <div className="flex space-x-2">
                <input
                  type="number"
                  placeholder="Min"
                  value={firstHalfMin}
                  onChange={(e) => setFirstHalfMin(e.target.value)}
                  className="w-1/2 p-2.5 input-theme text-xs font-mono font-bold"
                />
                <input
                  type="number"
                  placeholder="Sec"
                  value={firstHalfSec}
                  onChange={(e) => setFirstHalfSec(e.target.value)}
                  className="w-1/2 p-2.5 input-theme text-xs font-mono font-bold"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-main block mb-1">
                Seconda Metà Gara
              </label>
              <div className="flex space-x-2">
                <input
                  type="number"
                  placeholder="Min"
                  value={secondHalfMin}
                  onChange={(e) => setSecondHalfMin(e.target.value)}
                  className="w-1/2 p-2.5 input-theme text-xs font-mono font-bold"
                />
                <input
                  type="number"
                  placeholder="Sec"
                  value={secondHalfSec}
                  onChange={(e) => setSecondHalfSec(e.target.value)}
                  className="w-1/2 p-2.5 input-theme text-xs font-mono font-bold"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-main block mb-1">
                Profilo di Ritmo Generale
              </label>
              <select
                value={pacingProfile}
                onChange={(e) => setPacingProfile(e.target.value)}
                className="w-full p-2.5 input-theme text-xs font-medium"
              >
                <option value="even">Even Split (Ritmo uniforme e regolare)</option>
                <option value="negative_split">Negative Split (Seconda metà più veloce)</option>
                <option value="positive_split">Positive Split (Calo nella seconda metà)</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-main block mb-1">
                Calo negli ultimi 2 km
              </label>
              <select
                value={finalKmDrop}
                onChange={(e) => setFinalKmDrop(e.target.value)}
                className="w-full p-2.5 input-theme text-xs font-medium"
              >
                <option value="nessuno">Nessun calo (Sprint finale solido)</option>
                <option value="lieve">Lieve cedimento (+5-10 sec/km)</option>
                <option value="marcato">Marcato calo / Esaurimento (&gt; 15 sec/km)</option>
              </select>
            </div>
          </div>

          <label className="flex items-center space-x-2 text-xs font-bold text-main cursor-pointer pt-2">
            <input
              type="checkbox"
              checked={cardiacDriftNoticed}
              onChange={(e) => setCardiacDriftNoticed(e.target.checked)}
              className="rounded text-primary focus:ring-primary"
            />
            <span>Hai notato marcata deriva cardiaca a parità di passo?</span>
          </label>
        </div>
      )}

      {/* ========================================================
          PASSO 6: "Perché?" (Riflessione & AI)
         ======================================================== */}
      {currentStep === 6 && (
        <div className="space-y-4 animate-fadeIn">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-main flex items-center space-x-2">
              <span>🧠</span>
              <span>6. "Perché?" — Riflessione Guidata & AI</span>
            </h3>

            <button
              type="button"
              onClick={handleGenerateWhyAI}
              disabled={aiGenerating}
              className="px-3 py-1.5 bg-primary/10 border border-primary/30 text-primary text-xs font-bold rounded-xl hover:bg-primary/20 transition cursor-pointer disabled:opacity-50"
            >
              {aiGenerating ? 'Analisi in corso...' : 'Genera Analisi con AI ✨'}
            </button>
          </div>

          <p className="text-xs text-muted">
            Collega i fatti senza formulare giudizi morali. Cosa ha determinato la convergenza o la divergenza dalla stima?
          </p>

          <textarea
            value={athleteReflection}
            onChange={(e) => setAthleteReflection(e.target.value)}
            placeholder="Le mie sensazioni e osservazioni sulla gestione dello sforzo, della tensione e della gara..."
            className="w-full p-3 input-theme text-xs font-medium h-24 focus:outline-none focus:border-primary"
          />

          {aiError && (
            <div
              role="alert"
              className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-main space-y-2"
            >
              <p className="font-semibold">⚠️ {aiError}</p>
              {aiNeedsConsent && (
                <button
                  type="button"
                  onClick={handleEnableAiConsent}
                  className="px-3 py-1.5 rounded-lg bg-primary text-white text-[11px] font-bold cursor-pointer active:scale-95"
                >
                  Attiva consenso AI e genera analisi
                </button>
              )}
            </div>
          )}

          {aiHypothesisDraft && (
            <div className="p-4 bg-orange-500/10 border border-orange-500/30 rounded-xl space-y-2">
              <span className="text-[10px] font-black uppercase text-primary block">
                Interpretazione Fisiologica (AI Assistant)
              </span>
              <p className="text-xs text-main whitespace-pre-line leading-relaxed font-medium">
                {aiHypothesisDraft}
              </p>
              <p className="text-[10px] text-muted pt-1 border-t border-orange-500/20">
                {AI_DISCLAIMER_SHORT}
              </p>
            </div>
          )}
        </div>
      )}

      {/* ========================================================
          PASSO 7: Decisioni per il Blocco Successivo
         ======================================================== */}
      {currentStep === 7 && (
        <div className="space-y-4 animate-fadeIn">
          <h3 className="text-sm font-extrabold text-main flex items-center space-x-2">
            <span>🎯</span>
            <span>7. Decisioni per il Blocco Successivo</span>
          </h3>

          <div className="space-y-3">
            <div>
              <label className="text-xs font-bold text-main block mb-1">
                Aggiornamento Baseline di Volume (V₀)
              </label>
              <select
                value={nextV0Action}
                onChange={(e) => setNextV0Action(e.target.value)}
                className="w-full p-2.5 input-theme text-xs font-medium"
              >
                <option value="update_with_race">Calcola nuovo V₀ incorporando il picco di gara</option>
                <option value="keep_current">Mantieni il V₀ pre-gara</option>
                <option value="custom">Imposta valore V₀ manuale</option>
              </select>
            </div>

            {nextV0Action === 'custom' && (
              <div>
                <label className="text-xs font-bold text-main block mb-1">
                  Valore V₀ Manuale (km)
                </label>
                <input
                  type="number"
                  value={customV0Km}
                  onChange={(e) => setCustomV0Km(e.target.value)}
                  className="w-full p-2.5 input-theme text-xs font-mono"
                />
              </div>
            )}

            <div>
              <label className="text-xs font-bold text-main block mb-1">
                Giorni di Recupero Post-Gara Assegnati
              </label>
              <input
                type="number"
                value={recoveryDaysAssigned}
                onChange={(e) => setRecoveryDaysAssigned(e.target.value)}
                className="w-full p-2.5 input-theme text-xs font-mono"
                min="1"
              />
              <span className="text-[10px] text-muted">
                Regola di recupero: per 10 km sono raccomandati almeno 7 giorni di recupero/corsa blanda.
              </span>
            </div>

            <div>
              <label className="text-xs font-bold text-main block mb-1">
                Focus Ciclo Successivo
              </label>
              <input
                type="text"
                value={nextCycleFocus}
                onChange={(e) => setNextCycleFocus(e.target.value)}
                className="w-full p-2.5 input-theme text-xs font-medium"
              />
            </div>
          </div>
        </div>
      )}

      {/* Navigazione Bottoni Wizard */}
      <div className="flex items-center justify-between pt-4 border-t border-border">
        <button
          type="button"
          onClick={() => setCurrentStep(prev => Math.max(prev - 1, 1))}
          disabled={currentStep === 1 || saving}
          className="btn-secondary px-4 py-2 text-xs disabled:opacity-40"
        >
          &larr; Indietro
        </button>

        {currentStep < 7 ? (
          <button
            type="button"
            onClick={() => {
              if (currentStep === 1 && totalOfficialS <= 0) {
                alert('Inserisci minuti e secondi del tempo ufficiale.');
                return;
              }
              setCurrentStep(prev => Math.min(prev + 1, 7));
            }}
            className="btn-primary px-5 py-2.5 text-xs"
          >
            Avanti &rarr;
          </button>
        ) : (
          <button
            type="button"
            onClick={handleFinalSubmit}
            disabled={saving}
            className="px-6 py-2.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-md transition cursor-pointer flex items-center space-x-2 disabled:opacity-60"
          >
            {saving ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>Salvataggio in corso...</span>
              </>
            ) : (
              <>
                <span>✓</span>
                <span>Completa Analisi & Archivia Goal</span>
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
