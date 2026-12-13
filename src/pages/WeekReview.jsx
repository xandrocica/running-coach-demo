import React, { useState, useEffect, useCallback } from 'react';
import {
  getWeeklyData,
  saveWeeklyReview,
  formatWeekLabel
} from '../lib/selfCoaching';
import { generateWeeklyAIReview } from '../lib/ai';

import FeedbackPanel from '../components/FeedbackPanel';

export default function WeekReview() {
  const [currentDateStr, setCurrentDateStr] = useState(() => {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date());
  });

  const [weeklyData, setWeeklyData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [_error, setError] = useState(null);

  // Modale per spiegazione scientifica (tetto V0, motivazioni, triangolazione)
  const [showScienceModal, setShowScienceModal] = useState(false);
  const [showQuestionsAccordion, setShowQuestionsAccordion] = useState(false);

  // Form decisione atleta
  const [userChoice, setUserChoice] = useState('maintain'); // 'increase' | 'maintain' | 'reduce' | 'other'
  const [customChoiceText, setCustomChoiceText] = useState('');
  const [oneChange, setOneChange] = useState('');
  const [selectedWeekKind, setSelectedWeekKind] = useState('load');
  const [protocolAnswers, setProtocolAnswers] = useState({
    body_response: '',
    what_worked: '',
    dominant_factor: ''
  });
  const [savingDecision, setSavingDecision] = useState(false);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState(null);

  // Stato Analisi AI
  const [aiSummary, setAiSummary] = useState(null);
  const [generatingAI, setGeneratingAI] = useState(false);
  const [aiError, setAiError] = useState(null);

  const shiftDate = (days) => {
    const [y, m, d] = currentDateStr.split('-').map(Number);
    const dateObj = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    dateObj.setUTCDate(dateObj.getUTCDate() + days);
    const newY = dateObj.getUTCFullYear();
    const newM = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
    const newD = String(dateObj.getUTCDate()).padStart(2, '0');
    setCurrentDateStr(`${newY}-${newM}-${newD}`);
  };

  const goToCurrentWeek = () => {
    const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date());
    setCurrentDateStr(todayStr);
  };

  const loadWeekData = useCallback(async () => {
    setLoading(true);
    setError(null);
    setSaveSuccessMessage(null);
    setAiError(null);

    try {
      const data = await getWeeklyData(currentDateStr);
      setWeeklyData(data);

      if (data) {
        if (data.existingReview) {
          const rev = data.existingReview;
          const knownChoices = ['increase', 'maintain', 'reduce'];
          if (knownChoices.includes(rev.user_decision)) {
            setUserChoice(rev.user_decision);
            setCustomChoiceText('');
          } else {
            setUserChoice('other');
            setCustomChoiceText(rev.user_decision || '');
          }
          setOneChange(rev.one_change || '');
          setSelectedWeekKind(rev.week_kind || data.week_kind || 'load');
          setAiSummary(rev.ai_summary || null);
          if (rev.answers_json) {
            setProtocolAnswers({
              body_response: rev.answers_json.body_response || '',
              what_worked: rev.answers_json.what_worked || '',
              dominant_factor: rev.answers_json.dominant_factor || ''
            });
          }
        } else {
          const ruleSuggestion = data.evaluation?.suggestion;
          if (ruleSuggestion === 'increase') setUserChoice('increase');
          else if (ruleSuggestion === 'reduce') setUserChoice('reduce');
          else setUserChoice('maintain');

          setCustomChoiceText('');
          setOneChange('');
          setSelectedWeekKind(data.week_kind || 'load');
          setAiSummary(null);
          setProtocolAnswers({
            body_response: '',
            what_worked: '',
            dominant_factor: ''
          });
        }
      }
    } catch (err) {
      console.error('Errore nel recupero dati settimanali:', err);
      setError('Impossibile caricare i dati della settimana.');
    } finally {
      setLoading(false);
    }
  }, [currentDateStr]);

  useEffect(() => {
    loadWeekData();
  }, [loadWeekData]);

  const handleSaveWeeklyDecision = async (e) => {
    if (e) e.preventDefault();
    setSavingDecision(true);
    setSaveSuccessMessage(null);

    try {
      const finalDecision = userChoice === 'other' ? customChoiceText.trim() : userChoice;
      if (!finalDecision) {
        alert('Seleziona o inserisci la tua decisione per la prossima settimana.');
        setSavingDecision(false);
        return;
      }

      await saveWeeklyReview({
        week_start: weeklyData.week_start,
        user_decision: finalDecision,
        one_change: oneChange.trim(),
        week_kind: selectedWeekKind,
        answers: protocolAnswers,
        ai_summary: aiSummary
      });

      setSaveSuccessMessage('Decisione settimanale salvata con successo!');
      await loadWeekData();
      setTimeout(() => setSaveSuccessMessage(null), 5000);
    } catch (err) {
      console.error('Errore nel salvataggio della review settimanale:', err);
      alert(`Errore nel salvataggio: ${err.message}`);
    } finally {
      setSavingDecision(false);
    }
  };

  const [requiresAIConsent, setRequiresAIConsent] = useState(false);

  const handleGenerateAI = async () => {
    if (!weeklyData) return;
    setGeneratingAI(true);
    setAiError(null);
    setRequiresAIConsent(false);

    try {
      const result = await generateWeeklyAIReview(weeklyData);
      setAiSummary(result);
      // Persistenza immediata su DB per non perdere il consulto AI in caso di refresh
      try {
        await saveWeeklyReview({
          week_start: weeklyData.week_start,
          user_decision: userChoice || weeklyData.evaluation?.suggestion || 'maintain',
          one_change: (oneChange || '').trim(),
          week_kind: selectedWeekKind || weeklyData.week_kind || 'load',
          answers: protocolAnswers,
          ai_summary: result,
        });
      } catch (persistErr) {
        console.warn('Avviso persistenza automatica ai_summary:', persistErr);
      }
    } catch (err) {
      console.error('Errore generazione review AI:', err);
      if (err.requires_ai_consent) {
        setRequiresAIConsent(true);
      }
      setAiError(err.message || "Errore durante la generazione dell'analisi AI.");
    } finally {
      setGeneratingAI(false);
    }
  };

  const handleGrantAIConsentAndGenerate = async () => {
    try {
      setRequiresAIConsent(false);
      await handleGenerateAI();
    } catch (err) {
      setAiError(err.message || 'Impossibile salvare il consenso AI.');
    }
  };

  if (loading && !weeklyData) {
    return (
      <div className="space-y-4 animate-pulse max-w-3xl mx-auto">
        <div className="h-8 w-48 skeleton rounded-xl"></div>
        <div className="h-44 w-full skeleton rounded-3xl"></div>
        <div className="h-40 w-full skeleton rounded-3xl"></div>
      </div>
    );
  }

  const {
    week_start,
    week_end,
    volume_km = 0,
    target_km,
    v0,
    isCurrentWeek = true,
    evaluation = {},
    daysGreenCount = 0,
    daysYellowCount = 0,
    daysRedCount = 0,
    hadPainLevel3Plus = false,
    keySessionsCompletionPct = 1.0,
    averages = {}
  } = weeklyData || {};

  const displayTargetKm = target_km && target_km > 0 ? target_km : (v0 || 30.0);
  const remainingKm = Math.max(0, displayTargetKm - volume_km);
  const progressPct = displayTargetKm > 0
    ? Math.min(100, Math.round((volume_km / displayTargetKm) * 100))
    : 0;

  const suggestion = evaluation?.suggestion || 'maintain';
  const getCoachAdvice = () => {
    switch (suggestion) {
      case 'increase':
        return {
          badge: 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200',
          title: 'Aumento Graduale (+5%)',
          oneLiner: 'Il tuo corpo ha assorbito bene il carico. Puoi incrementare leggermente il volume la prossima settimana.'
        };
      case 'reduce':
        return {
          badge: 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-200',
          title: 'Settimana di Scarico (-20%)',
          oneLiner: 'Rilevato affaticamento o allarmi attivi. Riduci i km per rigenerare muscoli e tendini.'
        };
      case 'maintain':
      default:
        return {
          badge: 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200',
          title: 'Mantenimento Volume (0%)',
          oneLiner: 'Consolida il volume attuale prima di aumentare. Ottimo per stabilizzare la base aerobica.'
        };
    }
  };
  const coachAdvice = getCoachAdvice();

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      
      {/* 1. HEADER: A COSA SERVE LA SEZIONE & NAVIGATORE */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h1 className="text-xl md:text-2xl font-black text-main tracking-tight">
              Bilancio Settimanale
            </h1>
            <p className="text-xs text-muted font-medium">
              Monitora i km percorsi e decidi come impostare la prossima settimana di allenamento.
            </p>
          </div>

          <div className="inline-flex items-center space-x-2 card-inner border border-border rounded-xl px-3 py-1.5 shadow-xs self-start sm:self-auto text-xs font-bold text-main">
            <span>📅 {formatWeekLabel(week_start, week_end)}</span>
            {isCurrentWeek && (
              <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded-md bg-primary/10 text-primary">
                In Corso
              </span>
            )}
          </div>
        </div>

        {/* Navigatore Settimana Compatto */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <button
            onClick={() => shiftDate(-7)}
            className="btn-secondary py-1.5 px-3 text-xs"
          >
            ← Settimana Prec.
          </button>

          {!isCurrentWeek ? (
            <button
              onClick={goToCurrentWeek}
              className="btn-subtle py-1.5 px-3 text-xs"
            >
              Torna a Settimana Corrente
            </button>
          ) : (
            <span className="text-[11px] font-medium text-muted">Settimana attiva</span>
          )}

          <button
            onClick={() => shiftDate(7)}
            className="btn-secondary py-1.5 px-3 text-xs"
          >
            Settimana Succ. →
          </button>
        </div>
      </div>

      {/* FEEDBACK SALVATAGGIO */}
      {saveSuccessMessage && (
        <div className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-bold p-3 rounded-2xl animate-fadeIn">
          ✓ {saveSuccessMessage}
        </div>
      )}

      {/* 2. CARD VOLUME SETTIMANALE: ESSENZIALE & IMMEDIATA */}
      <div className="card-theme p-5 md:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-black text-muted uppercase tracking-wider">
            Progresso Chilometrico
          </span>
          {/* Selettore tipologia settimana */}
          <div className="flex space-x-1 card-inner border border-border p-1 rounded-xl text-[10px] font-bold">
            {[
              { id: 'load', label: 'Carico' },
              { id: 'deload', label: 'Scarico' },
              { id: 'taper', label: 'Tapering' },
              { id: 'race', label: 'Gara' }
            ].map(t => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedWeekKind(t.id)}
                className={`px-2 py-0.5 rounded-lg cursor-pointer transition-all ${
                  selectedWeekKind === t.id
                    ? 'btn-primary font-black shadow-xs py-0.5 px-2'
                    : 'text-muted hover:text-main'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Numeri Chiave */}
        <div className="flex items-baseline justify-between pt-1">
          <div>
            <div className="text-3xl md:text-4xl font-black text-main tracking-tight">
              {volume_km.toFixed(1)} <span className="text-sm font-semibold text-muted">km corsi</span>
            </div>
            <p className="text-xs text-muted font-medium mt-0.5">
              Obiettivo pianificato: <strong className="text-main">{displayTargetKm.toFixed(1)} km</strong>
              {remainingKm > 0 ? ` (mancano ${remainingKm.toFixed(1)} km)` : ' (obiettivo completato!)'}
            </p>
          </div>

          <div className="text-right">
            <span className="text-2xl font-black text-primary">{progressPct}%</span>
          </div>
        </div>

        {/* Barra di avanzamento fluida */}
        <div className="h-3 w-full card-inner border border-border rounded-full overflow-hidden p-0.5">
          <div
            className="h-full bg-primary rounded-full transition-all duration-500"
            style={{ width: `${progressPct}%` }}
          ></div>
        </div>
      </div>

      {/* 3. IL CONSIGLIO DEL COACH PER LA PROSSIMA SETTIMANA */}
      <div className="card-theme border-primary/30 p-5 md:p-6 space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center space-x-2">
              <span className="text-xs font-black uppercase text-muted">
                Consiglio del Coach
              </span>
              <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border ${coachAdvice.badge}`}>
                {coachAdvice.title}
              </span>
            </div>
            <p className="text-xs text-muted font-medium leading-relaxed pt-1">
              {coachAdvice.oneLiner}
            </p>
          </div>

          {/* Link discreto per aprire i dettagli scientifici */}
          <button
            type="button"
            onClick={() => setShowScienceModal(true)}
            className="flex-shrink-0 text-[11px] font-bold text-primary hover:underline cursor-pointer p-1"
          >
            Scopri perché ℹ️
          </button>
        </div>
      </div>

      {/* 4. LA TUA SCELTA PER LA PROSSIMA SETTIMANA (ESSENZIALE) */}
      <div className="card-theme p-5 md:p-6 space-y-4">
        <div>
          <h2 className="text-base font-black text-main">
            La Tua Decisione per la Prossima Settimana
          </h2>
          <p className="text-xs text-muted mt-0.5">
            L'app suggerisce, l'atleta decide e imposta il proprio percorso.
          </p>
        </div>

        <form onSubmit={handleSaveWeeklyDecision} className="space-y-4">
          {/* 3 Bottoni Scelta Rapida */}
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'reduce', label: 'Riduci (-20%)', icon: '📉' },
              { id: 'maintain', label: 'Mantieni (0%)', icon: '⚖️' },
              { id: 'increase', label: 'Aumenta (+5%)', icon: '📈' }
            ].map((opt) => {
              const isSelected = userChoice === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setUserChoice(opt.id)}
                  className={`p-3.5 rounded-2xl border text-center transition-all cursor-pointer ${
                    isSelected
                      ? 'border-primary bg-primary/10 text-primary font-black shadow-xs ring-2 ring-primary/40'
                      : 'border-border card-inner text-muted hover:text-main hover:border-slate-400/50'
                  }`}
                >
                  <span className="text-xl block mb-1">{opt.icon}</span>
                  <span className="text-xs font-bold block">{opt.label}</span>
                </button>
              );
            })}
          </div>

          {/* Campo: Una sola modifica / Nota (Consigliata) */}
          <div>
            <label className="block text-xs font-bold text-main mb-1.5">
              Una sola modifica o nota per la prossima settimana (Opzionale):
            </label>
            <input
              type="text"
              value={oneChange}
              onChange={(e) => setOneChange(e.target.value)}
              placeholder="Es. +10 min al lungo / Meno velocità e più recupero"
              className="input-theme text-xs py-2.5 px-3"
            />
          </div>

          {/* Accordion Opzionale Questionario Approfondito (Chiuso di default) */}
          <div className="border-t border-border pt-3">
            <button
              type="button"
              onClick={() => setShowQuestionsAccordion(!showQuestionsAccordion)}
              className="text-[11px] font-bold text-muted hover:text-main flex items-center space-x-1 cursor-pointer"
            >
              <span>{showQuestionsAccordion ? '▲ Nascondi riflessioni sul corpo' : '▼ Aggiungi riflessioni sul corpo (Opzionale)'}</span>
            </button>

            {showQuestionsAccordion && (
              <div className="space-y-3 pt-3 animate-fadeIn">
                <div>
                  <label className="block text-[11px] font-bold text-muted mb-1">
                    Come ha risposto il corpo al volume?
                  </label>
                  <input
                    type="text"
                    value={protocolAnswers.body_response}
                    onChange={(e) => setProtocolAnswers(p => ({ ...p, body_response: e.target.value }))}
                    placeholder="Es. Gambe fresche, nessuna rigidità"
                    className="input-theme text-xs py-2 px-3"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-muted mb-1">
                    Cosa ha funzionato meglio questa settimana?
                  </label>
                  <input
                    type="text"
                    value={protocolAnswers.what_worked}
                    onChange={(e) => setProtocolAnswers(p => ({ ...p, what_worked: e.target.value }))}
                    placeholder="Es. Corsa mattutina anticipata, ritmo blando"
                    className="input-theme text-xs py-2 px-3"
                  />
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={savingDecision}
            className="btn-primary w-full py-3.5 text-xs md:text-sm font-black"
          >
            {savingDecision ? 'Salvataggio...' : '✓ Salva Decisione Settimanale'}
          </button>
        </form>
      </div>

      {/* 5. ANALISI AI DEL COACH (OPZIONALE / ON DEMAND) */}
      <div className="card-theme p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <span className="text-sm">🤖</span>
            <h3 className="text-xs font-black text-main uppercase tracking-wider">
              Feedback Approfondito AI
            </h3>
          </div>
          <button
            type="button"
            onClick={handleGenerateAI}
            disabled={generatingAI}
            className="text-xs text-primary font-bold hover:underline cursor-pointer min-h-[36px] px-2"
          >
            {generatingAI ? 'Analisi in corso...' : (aiSummary ? 'Rigenera Analisi' : 'Genera Analisi AI Coach')}
          </button>
        </div>

        {requiresAIConsent && (
          <div className="p-4 rounded-2xl bg-primary/10 border border-primary/30 space-y-2.5">
            <p className="text-xs text-main leading-relaxed">
              Per generare la review settimanale con il Coach AI, i dati anonimizzati del microciclo (volume, HRV, RHR, RPE) vengono elaborati tramite Google Gemini (senza nome né email).
            </p>
            <button
              type="button"
              onClick={handleGrantAIConsentAndGenerate}
              className="btn-primary px-4 py-2 text-xs min-h-[44px]"
            >
              Acconsenti e genera analisi AI
            </button>
          </div>
        )}

        {(aiSummary || generatingAI || (aiError && !requiresAIConsent)) && (
          <div className="animate-fadeIn">
            <FeedbackPanel
              content={aiSummary}
              loading={generatingAI}
              error={aiError}
              onRetry={handleGenerateAI}
            />
          </div>
        )}
      </div>

      {/* MODALE DI APPROFONDIMENTO: TUTTI I DATI SCIENTIFICI RACCHIUSI QUI (ZERO CLUTTER) */}
      {showScienceModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn">
          <div className="card-theme p-6 max-w-lg w-full shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center space-x-2">
                <span className="text-xl">🔬</span>
                <h3 className="text-base font-black text-main">
                  Dettagli Scientifici del Bilancio
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowScienceModal(false)}
                className="text-muted hover:text-main text-sm p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Indicatori della settimana */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-3 card-inner rounded-xl border border-border">
                <span className="text-muted block text-[10px] uppercase font-bold">Semafori Giornalieri</span>
                <span className="font-bold text-main">
                  🟢 {daysGreenCount} • 🟡 {daysYellowCount} • 🔴 {daysRedCount}
                </span>
              </div>
              <div className="p-3 card-inner rounded-xl border border-border">
                <span className="text-muted block text-[10px] uppercase font-bold">Sedute Chiave</span>
                <span className="font-bold text-main">
                  {Math.round(keySessionsCompletionPct * 100)}% completate
                </span>
              </div>
              <div className="p-3 card-inner rounded-xl border border-border">
                <span className="text-muted block text-[10px] uppercase font-bold">HRV Notturna / RHR</span>
                <span className="font-bold text-main">
                  {averages?.hrv ? `${averages.hrv} ms` : 'N/D'} • {averages?.rhr ? `${averages.rhr} bpm` : 'N/D'}
                </span>
              </div>
              <div className="p-3 card-inner rounded-xl border border-border">
                <span className="text-muted block text-[10px] uppercase font-bold">Dolore / Fastidi</span>
                <span className={`font-bold ${hadPainLevel3Plus ? 'text-rose-500' : 'text-emerald-500'}`}>
                  {hadPainLevel3Plus ? '⚠️ Dolore ≥3/10' : '✓ Nessun dolore'}
                </span>
              </div>
            </div>

            {/* Tetto V0 x 1.15 */}
            {evaluation?.cap_km && (
              <div className="p-3.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-2xl text-xs text-amber-900 dark:text-amber-300">
                <span className="font-extrabold block mb-0.5">
                  🛡️ Limite di Sicurezza: max {evaluation.cap_km} km (V₀ × 1.15)
                </span>
                Il volume settimanale è limitato a 1.15 volte la tua baseline ({v0} km) per prevenire picchi lesivi da sovraccarico.
              </div>
            )}

            {/* Motivazioni dettagliate */}
            {evaluation?.reasons && evaluation.reasons.length > 0 && (
              <div className="space-y-1.5 text-xs text-muted">
                <span className="font-bold text-main block">Fattori analizzati dal motore:</span>
                <ul className="space-y-1">
                  {evaluation.reasons.map((r, i) => (
                    <li key={i} className="flex items-start space-x-1.5">
                      <span className="text-primary font-bold">•</span>
                      <span>{r}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowScienceModal(false)}
              className="btn-secondary w-full py-2.5 text-xs font-bold"
            >
              Chiudi dettagli
            </button>
          </div>
        </div>
      )}

    </div>
  );
}
