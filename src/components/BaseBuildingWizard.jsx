import React, { useState, useEffect, useMemo } from 'react';
import {
  generateBaseBuildingPreview,
  applyBaseBuildingPlan,
  getDefaultNextMonday,
  getV0Baseline,
  DAY_NAMES,
  DEFAULT_DAYS_BY_FREQUENCY
} from '../lib/baseBuildingGenerator';
import { addDays, formatDate } from '../lib/dateUtils';

/**
 * Componente BaseBuildingWizard
 * Procedura guidata per la pianificazione scientifica del Blocco di Costruzione Base.
 * Conforme al design system Bolt Athletic v2 e al protocollo di self-coaching.
 */
export default function BaseBuildingWizard({ onPlanActivated }) {
  // --- STATO DEL WIZARD ---
  // Step 1: Configurazione Parametri | Step 2: Anteprima Scientifica & Attivazione | Step 3: Successo
  const [currentStep, setCurrentStep] = useState(1);

  // --- PARAMETRI DI CONFIGURAZIONE ---
  const [startDate, setStartDate] = useState(getDefaultNextMonday());
  const [durationWeeks, setDurationWeeks] = useState(4);
  const [initialV0, setInitialV0] = useState(30);
  const [v0Detected, setV0Detected] = useState(null);
  const [loadingV0, setLoadingV0] = useState(true);
  const [frequencyDays, setFrequencyDays] = useState(4);
  const [selectedDays, setSelectedDays] = useState(DEFAULT_DAYS_BY_FREQUENCY[4]);

  // Opzioni avanzate
  const [replaceExisting, setReplaceExisting] = useState(true);

  // Stato anteprima generata
  const [previewPlan, setPreviewPlan] = useState(null);

  // Stato salvataggio
  const [isApplying, setIsApplying] = useState(false);
  const [applyResult, setApplyResult] = useState(null);
  const [applyError, setApplyError] = useState(null);

  // Filtro o settimana espansa nell'anteprima
  const [expandedWeek, setExpandedWeek] = useState(null);

  // --- CARICAMENTO V0 INIZIALE ATLETA ---
  useEffect(() => {
    let isMounted = true;
    async function fetchBaseline() {
      setLoadingV0(true);
      try {
        const v0 = await getV0Baseline();
        if (isMounted && v0 && !isNaN(v0)) {
          const rounded = Math.round(Number(v0) * 10) / 10;
          setInitialV0(rounded);
          setV0Detected(rounded);
        }
      } catch (err) {
        console.warn('Impossibile ottenere baseline V0 automatica, fallback a 30 km:', err);
      } finally {
        if (isMounted) setLoadingV0(false);
      }
    }
    fetchBaseline();
    return () => {
      isMounted = false;
    };
  }, []);

  // --- GESTIONE GIORNI PREFERITI ---
  const handleFrequencyChange = (freq) => {
    const numFreq = Number(freq);
    setFrequencyDays(numFreq);
    setSelectedDays(DEFAULT_DAYS_BY_FREQUENCY[numFreq] || DEFAULT_DAYS_BY_FREQUENCY[4]);
  };

  const handleToggleDay = (dayId) => {
    let nextDays;
    if (selectedDays.includes(dayId)) {
      // Non permettiamo di deselezionare se si scende sotto la frequenza minima necessaria
      if (selectedDays.length <= 3) return;
      nextDays = selectedDays.filter(d => d !== dayId);
    } else {
      // Se abbiamo già raggiunto il limite di frequenza, sostituiamo o aggiungiamo
      if (selectedDays.length >= frequencyDays) {
        // Se si clicca un nuovo giorno e si è già al massimo, rimpiazza il primo o ignora
        nextDays = [...selectedDays.slice(1), dayId];
      } else {
        nextDays = [...selectedDays, dayId];
      }
    }
    nextDays.sort((a, b) => a - b);
    setSelectedDays(nextDays);
    // Se il conteggio è diverso da frequencyDays, aggiorna frequencyDays per coerenza
    if (nextDays.length !== frequencyDays && [3, 4, 5].includes(nextDays.length)) {
      setFrequencyDays(nextDays.length);
    }
  };

  // Shortcut per data di inizio
  const setDateShortcut = (offsetDays) => {
    const nextMon = getDefaultNextMonday();
    const newDate = addDays(nextMon, offsetDays);
    setStartDate(newDate);
  };

  // --- GENERAZIONE ANTEPRIMA ---
  const handleGeneratePreview = () => {
    const plan = generateBaseBuildingPreview({
      startDate,
      durationWeeks,
      initialV0,
      frequencyDays,
      preferredDays: selectedDays
    });
    setPreviewPlan(plan);
    setExpandedWeek(1); // Espande la prima settimana di default
    setCurrentStep(2);
    setApplyError(null);
  };

  // --- ATTIVAZIONE PIANO SU DB ---
  const handleApplyPlan = async () => {
    if (!previewPlan) return;
    setIsApplying(true);
    setApplyError(null);
    try {
      const res = await applyBaseBuildingPlan(previewPlan, {
        replaceExisting,
        phaseName: `Costruzione Base (${previewPlan.durationWeeks} Settimane)`
      });
      setApplyResult(res);
      setCurrentStep(3); // Mostra schermata successo
      if (onPlanActivated && typeof onPlanActivated === 'function') {
        onPlanActivated(res);
      }
    } catch (err) {
      console.error('Errore durante attivazione blocco base:', err);
      setApplyError(err.message || 'Errore imprevisto durante l\'attivazione del blocco');
    } finally {
      setIsApplying(false);
    }
  };

  // Calcolo dati grafico SVG
  const chartData = useMemo(() => {
    if (!previewPlan || !previewPlan.weeks) return null;
    const maxKm = Math.max(...previewPlan.weeks.map(w => w.targetKm), 10);
    const chartHeight = 120;
    const chartWidth = 520;
    const paddingX = 40;
    const barWidth = previewPlan.durationWeeks === 8 ? 32 : previewPlan.durationWeeks === 6 ? 44 : 64;
    const totalBarsWidth = previewPlan.weeks.length * barWidth;
    const gap = (chartWidth - 2 * paddingX - totalBarsWidth) / (previewPlan.weeks.length - 1 || 1);

    const bars = previewPlan.weeks.map((w, i) => {
      const height = Math.max(16, (w.targetKm / maxKm) * (chartHeight - 35));
      const x = paddingX + i * (barWidth + gap);
      const y = chartHeight - height - 20;

      let fillColor = '#DC2626'; // default load: Rosso atletico brand
      if (w.type === 'recovery') fillColor = '#10B981'; // scarico: Emerald verde
      if (w.type === 'peak') fillColor = '#991B1B'; // picco: Rosso scuro / cremisi

      return {
        ...w,
        x,
        y,
        width: barWidth,
        height,
        fillColor
      };
    });

    return { chartWidth, chartHeight, bars, maxKm };
  }, [previewPlan]);

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* HEADER WIZARD */}
      <div className="card-theme rounded-2xl p-5 md:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center space-x-3.5">
            <div className="w-12 h-12 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center text-2xl flex-shrink-0">
              🏗️
            </div>
            <div>
              <h2 className="text-lg md:text-xl font-black text-main tracking-tight">
                Generatore Blocco di Costruzione Base
              </h2>
              <p className="text-xs text-muted font-medium mt-0.5">
                Progressione aerobica scientifica (+5%/+10%), scarichi programmati e sentinelle longitudinali
              </p>
            </div>
          </div>

          {/* Stepper progressivo */}
          <div className="flex items-center space-x-1.5 self-start sm:self-center card-inner px-3 py-1.5 rounded-xl">
            <span
              className={`text-xs font-bold px-2 py-0.5 rounded-md transition-all ${
                currentStep === 1
                  ? 'btn-primary shadow-xs'
                  : currentStep > 1
                  ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10'
                  : 'text-muted'
              }`}
            >
              1. Parametri
            </span>
            <span className="text-muted font-bold">→</span>
            <span
              className={`text-xs font-bold px-2 py-0.5 rounded-md transition-all ${
                currentStep === 2
                  ? 'btn-primary shadow-xs'
                  : currentStep > 2
                  ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10'
                  : 'text-muted'
              }`}
            >
              2. Anteprima
            </span>
            <span className="text-muted font-bold">→</span>
            <span
              className={`text-xs font-bold px-2 py-0.5 rounded-md transition-all ${
                currentStep === 3
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-muted'
              }`}
            >
              3. Attivazione
            </span>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* PASSO 1: PARAMETRI DEL BLOCCO                            */}
      {/* ======================================================== */}
      {currentStep === 1 && (
        <div className="space-y-6">
          <div className="card-theme rounded-2xl p-5 md:p-7 space-y-6">
            
            {/* 1.1 Data di Inizio */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-main uppercase tracking-wider">
                  Data di Inizio Blocco
                </label>
                <span className="text-[11px] font-semibold text-muted">
                  Consigliato: sempre di Lunedì
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="sm:col-span-1 input-theme w-full px-3.5 py-2.5 text-xs md:text-sm font-semibold text-main"
                />

                <div className="sm:col-span-2 flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setDateShortcut(0)}
                    className="px-3 py-2 card-inner border-primary/20 rounded-xl text-xs font-bold text-primary active:scale-95 transition-all cursor-pointer"
                  >
                    📅 Prossimo Lunedì ({formatDate(getDefaultNextMonday())})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDateShortcut(7)}
                    className="btn-secondary px-3 py-2 text-xs"
                  >
                    +1 Settimana ({formatDate(addDays(getDefaultNextMonday(), 7))})
                  </button>
                </div>
              </div>
            </div>

            <hr className="border-border" />

            {/* 1.2 Durata del Blocco */}
            <div className="space-y-2.5">
              <label className="text-xs font-bold text-main uppercase tracking-wider">
                Durata del Blocco
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* 4 Settimane */}
                <button
                  type="button"
                  onClick={() => setDurationWeeks(4)}
                  className={`text-left p-4 rounded-2xl border-2 transition-all cursor-pointer relative ${
                    durationWeeks === 4
                      ? 'border-primary bg-primary/10 ring-2 ring-primary/20 shadow-xs'
                      : 'card-inner hover:border-border'
                  }`}
                >
                  <span className="absolute top-2.5 right-2.5 text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    Consigliato
                  </span>
                  <div className="font-extrabold text-sm text-main">4 Settimane</div>
                  <div className="text-[11px] font-medium text-muted mt-1 leading-relaxed">
                    1 ciclo (3 carico + 1 scarico). Include Test 30' T1 e T2 di verifica. Minimo rischio fisiologico.
                  </div>
                </button>

                {/* 6 Settimane */}
                <button
                  type="button"
                  onClick={() => setDurationWeeks(6)}
                  className={`text-left p-4 rounded-2xl border-2 transition-all cursor-pointer ${
                    durationWeeks === 6
                      ? 'border-primary bg-primary/10 ring-2 ring-primary/20 shadow-xs'
                      : 'card-inner hover:border-border'
                  }`}
                >
                  <div className="font-extrabold text-sm text-main">6 Settimane</div>
                  <div className="text-[11px] font-medium text-muted mt-1 leading-relaxed">
                    Scarico intermedio alla 3ª settimana (-15%) e picco alla 5ª (+15%). Per chi ha già buona abitudine.
                  </div>
                </button>

                {/* 8 Settimane */}
                <button
                  type="button"
                  onClick={() => setDurationWeeks(8)}
                  className={`text-left p-4 rounded-2xl border-2 transition-all cursor-pointer ${
                    durationWeeks === 8
                      ? 'border-primary bg-primary/10 ring-2 ring-primary/20 shadow-xs'
                      : 'card-inner hover:border-border'
                  }`}
                >
                  <div className="font-extrabold text-sm text-main">8 Settimane</div>
                  <div className="text-[11px] font-medium text-muted mt-1 leading-relaxed">
                    Due cicli completi 3+1 (picco +20%). Massima espansione aerobica e densità mitocondriale profonda.
                  </div>
                </button>
              </div>
            </div>

            <hr style={{ borderColor: 'var(--border-subtle)' }} />

            {/* 1.3 Volume di Partenza V0 */}
            <div className="space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-1">
                <label className="text-xs font-bold text-main uppercase tracking-wider">
                  Volume di Partenza V₀ (km/settimana)
                </label>
                {loadingV0 ? (
                  <span className="text-[11px] text-muted animate-pulse">
                    Lettura baseline in corso...
                  </span>
                ) : v0Detected ? (
                  <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-0.5 rounded-lg">
                    ✓ Rilevato dal tuo storico: {v0Detected} km/sett
                  </span>
                ) : (
                  <span className="text-[11px] text-muted">
                    Valore suggerito di default: 30 km
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3">
                <div className="relative flex-1 max-w-xs">
                  <input
                    type="number"
                    min="10"
                    max="180"
                    step="1"
                    value={initialV0}
                    onChange={(e) => setInitialV0(Number(e.target.value))}
                    className="input-theme text-main w-full pl-4 pr-12 py-2.5 text-base font-extrabold"
                  />
                  <span className="absolute right-3.5 top-3 text-xs font-bold text-muted pointer-events-none">
                    km/sett
                  </span>
                </div>

                <div className="text-xs text-muted font-medium leading-relaxed">
                  Rappresenta il tuo volume sostenibile di riferimento. Gli aumenti progressivi (+5%/+10%) partiranno da qui.
                </div>
              </div>
            </div>

            <hr className="border-border" />

            {/* 1.4 Frequenza & Giorni Preferiti */}
            <div className="space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <label className="text-xs font-bold text-main uppercase tracking-wider">
                  Frequenza e Giorni Preferiti
                </label>
                <div className="flex items-center space-x-1.5">
                  <span className="text-[11px] font-semibold text-muted">Selezionati:</span>
                  <span className="text-xs font-black text-primary bg-primary/10 border border-primary/20 px-2 py-0.5 rounded-md">
                    {selectedDays.length} giorni
                  </span>
                </div>
              </div>

              {/* Selettore rapido 3, 4, 5 giorni */}
              <div className="flex items-center gap-2">
                {[3, 4, 5].map((freq) => (
                  <button
                    key={freq}
                    type="button"
                    onClick={() => handleFrequencyChange(freq)}
                    className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      frequencyDays === freq && selectedDays.length === freq
                        ? 'btn-primary shadow-xs'
                        : 'btn-secondary'
                    }`}
                  >
                    {freq} Uscite / Settimana
                  </button>
                ))}
              </div>

              {/* Toggle visivi dei giorni Lun-Dom */}
              <div className="pt-1">
                <div className="text-[11px] font-semibold text-muted mb-2">
                  Tocca i giorni in cui preferisci correre:
                </div>
                <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                  {DAY_NAMES.map((day) => {
                    const isSelected = selectedDays.includes(day.id);
                    return (
                      <button
                        key={day.id}
                        type="button"
                        onClick={() => handleToggleDay(day.id)}
                        className={`flex flex-col items-center justify-center py-2.5 px-1 rounded-xl border text-xs transition-all cursor-pointer active:scale-95 ${
                          isSelected
                            ? 'border-primary bg-primary text-white font-extrabold shadow-xs'
                            : 'card-inner border-border text-muted hover:text-main font-semibold'
                        }`}
                      >
                        <span className="text-[10px] uppercase opacity-90">{day.short}</span>
                        <span className="text-xs mt-0.5">{day.id === 7 ? '☀️' : '🏃'}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* BOTTONE AVANZAMENTO */}
            <div className="pt-4 flex justify-end">
              <button
                type="button"
                onClick={handleGeneratePreview}
                className="btn-primary w-full sm:w-auto py-3.5 px-7 text-sm flex items-center justify-center space-x-2"
              >
                <span>Genera Anteprima del Blocco</span>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M14 5l7 7m0 0l-7 7m7-7H3" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* PASSO 2: ANTEPRIMA SCIENTIFICA DEL BLOCCO                */}
      {/* ======================================================== */}
      {currentStep === 2 && previewPlan && (
        <div className="space-y-6">
          
          {/* RIEPILOGO STATISTICHE CARD */}
          <div className="card-theme rounded-2xl p-5 md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
              <div>
                <span className="text-[10px] font-extrabold tracking-wider uppercase text-muted">
                  Piano Strutturato
                </span>
                <h3 className="text-base md:text-lg font-black text-main">
                  Blocco di Costruzione ({previewPlan.durationWeeks} Settimane)
                </h3>
                <p className="text-xs text-muted font-medium">
                  Dal {formatDate(previewPlan.startDate)} al {formatDate(previewPlan.endDate)}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setCurrentStep(1)}
                className="btn-secondary text-xs px-3 py-1.5 flex items-center space-x-1.5"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                </svg>
                <span>Modifica Parametri</span>
              </button>
            </div>

            {/* Metriche chiave */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4">
              <div className="card-inner rounded-xl p-3">
                <span className="text-[10px] font-bold text-muted uppercase">Volume Totale</span>
                <div className="text-base font-extrabold text-main mt-0.5">
                  {previewPlan.totalPlannedKm} <span className="text-xs font-bold text-muted">km</span>
                </div>
              </div>

              <div className="card-inner rounded-xl p-3">
                <span className="text-[10px] font-bold text-muted uppercase">Media Settimanale</span>
                <div className="text-base font-extrabold text-main mt-0.5">
                  {previewPlan.avgVolume} <span className="text-xs font-bold text-muted">km/sett</span>
                </div>
              </div>

              <div className="card-inner rounded-xl p-3">
                <span className="text-[10px] font-bold text-muted uppercase">Volume di Picco</span>
                <div className="text-base font-extrabold text-primary mt-0.5">
                  {previewPlan.peakVolume} <span className="text-xs font-bold text-muted">km</span>
                </div>
              </div>

              <div className="card-inner rounded-xl p-3">
                <span className="text-[10px] font-bold text-muted uppercase">Sedute Chiave</span>
                <div className="text-base font-extrabold text-purple-600 dark:text-purple-400 mt-0.5">
                  {previewPlan.sessions.filter(s => s.is_key_session).length} <span className="text-xs font-bold text-muted">totali</span>
                </div>
              </div>
            </div>
          </div>

          {/* GRAFICO A BARRE VISIVO DEI KM SETTIMANALI (SVG PURO) */}
          {chartData && (
            <div 
              className="border shadow-sm rounded-2xl p-5 md:p-6 space-y-3"
              style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center space-x-2">
                  <span className="text-sm font-black text-main">Progressione Volumetrica Settimanale</span>
                  <span className="text-[11px] font-semibold text-muted">(km target per settimana)</span>
                </div>
                <div className="flex items-center space-x-3 text-[11px] font-bold">
                  <div className="flex items-center space-x-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-primary"></span>
                    <span className="text-muted">Carico (+5%)</span>
                  </div>
                  <div className="flex items-center space-x-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#991B1B]"></span>
                    <span className="text-muted">Picco</span>
                  </div>
                  <div className="flex items-center space-x-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#10B981]"></span>
                    <span className="text-emerald-600 dark:text-emerald-400">Scarico (-20%)</span>
                  </div>
                </div>
              </div>

              {/* Visualizzazione SVG */}
              <div className="w-full overflow-x-auto pt-2">
                <svg
                  viewBox={`0 0 ${chartData.chartWidth} ${chartData.chartHeight}`}
                  className="w-full h-36 md:h-44 overflow-visible"
                >
                  {/* Linea base */}
                  <line
                    x1="20"
                    y1={chartData.chartHeight - 20}
                    x2={chartData.chartWidth - 20}
                    y2={chartData.chartHeight - 20}
                    stroke="var(--border-subtle)"
                    strokeWidth="1.5"
                  />

                  {/* Barre delle settimane */}
                  {chartData.bars.map((bar, i) => (
                    <g key={i} className="cursor-pointer group" onClick={() => setExpandedWeek(bar.weekNumber)}>
                      {/* Barra rettangolare */}
                      <rect
                        x={bar.x}
                        y={bar.y}
                        width={bar.width}
                        height={bar.height}
                        rx="6"
                        fill={bar.fillColor}
                        className="transition-all duration-200 group-hover:opacity-90"
                      />

                      {/* Valore km sopra la barra */}
                      <text
                        x={bar.x + bar.width / 2}
                        y={bar.y - 6}
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight="800"
                        fill="var(--text-main)"
                      >
                        {bar.targetKm}
                      </text>

                      {/* Etichetta settimana sotto la barra */}
                      <text
                        x={bar.x + bar.width / 2}
                        y={chartData.chartHeight - 6}
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight="700"
                        fill="var(--text-muted)"
                      >
                        S{bar.weekNumber}
                      </text>

                      {/* Delta % all'interno della barra */}
                      {bar.height > 24 && (
                        <text
                          x={bar.x + bar.width / 2}
                          y={bar.y + 14}
                          textAnchor="middle"
                          fontSize="9"
                          fontWeight="700"
                          fill="#FFFFFF"
                        >
                          {bar.deltaPercent === 0 ? 'Base' : bar.deltaPercent > 0 ? `+${bar.deltaPercent}%` : `${bar.deltaPercent}%`}
                        </text>
                      )}
                    </g>
                  ))}
                </svg>
              </div>
            </div>
          )}

          {/* NOTA DEL COACH SCIENTIFICA */}
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 md:p-5 flex items-start space-x-3.5">
            <span className="text-2xl flex-shrink-0">🧠</span>
            <div className="space-y-1">
              <h4 className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                Spiegazione Fisiologica del Coach
              </h4>
              <p className="text-xs text-amber-800 dark:text-amber-200 font-medium leading-relaxed">
                {previewPlan.coachNote}
              </p>
            </div>
          </div>

          {/* SCHEDE SETTIMANALI DETTAGLIATE */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-main uppercase tracking-wider">
                Dettaglio delle Settimane e Sedute Previste
              </h3>
              <span className="text-xs text-muted font-medium">
                Tocca una settimana per espandere le sedute
              </span>
            </div>

            <div className="space-y-3">
              {previewPlan.weeks.map((week) => {
                const isExpanded = expandedWeek === week.weekNumber;
                const isRecovery = week.type === 'recovery';
                const isPeak = week.type === 'peak';

                return (
                  <div
                    key={week.weekNumber}
                    className={`border rounded-2xl transition-all overflow-hidden ${
                      isExpanded
                        ? 'border-primary/50 shadow-md'
                        : 'shadow-xs'
                    }`}
                    style={{
                      background: 'var(--bg-card)',
                      borderColor: isExpanded ? undefined : 'var(--border-subtle)'
                    }}
                  >
                    {/* Header Settimana */}
                    <button
                      type="button"
                      onClick={() => setExpandedWeek(isExpanded ? null : week.weekNumber)}
                      className="w-full flex items-center justify-between p-4 md:p-5 text-left cursor-pointer"
                    >
                      <div className="flex items-center space-x-3">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center font-extrabold text-xs ${
                            isRecovery
                              ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                              : isPeak
                              ? 'bg-orange-500/20 text-orange-600 dark:text-orange-400 border border-orange-500/30'
                              : 'card-inner text-main border border-border/40'
                          }`}
                        >
                          S{week.weekNumber}
                        </div>
                        <div>
                          <div className="flex items-center space-x-2">
                            <span className="font-extrabold text-sm text-main">
                              Settimana {week.weekNumber}
                            </span>
                            <span
                              className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full capitalize ${
                                isRecovery
                                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                                  : isPeak
                                  ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border border-orange-500/30'
                                  : 'card-inner text-muted border border-border/40'
                              }`}
                            >
                              {week.label}
                            </span>
                          </div>
                          <span className="text-[11px] font-medium text-muted">
                            {formatDate(week.startDate)} - {formatDate(week.endDate)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center space-x-4">
                        <div className="text-right">
                          <span className="text-sm font-black text-main">
                            {week.targetKm} km
                          </span>
                          <div className="text-[10px] font-bold text-muted">
                            {week.deltaPercent === 0
                              ? '0% (Base)'
                              : week.deltaPercent > 0
                              ? `+${week.deltaPercent}% vs V₀`
                              : `${week.deltaPercent}% vs V₀`}
                          </div>
                        </div>

                        <svg
                          className={`w-4 h-4 text-muted transform transition-transform ${
                            isExpanded ? 'rotate-180' : ''
                          }`}
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                        </svg>
                      </div>
                    </button>

                    {/* Elenco sedute della settimana */}
                    {isExpanded && (
                      <div 
                        className="px-4 pb-4 md:px-5 md:pb-5 pt-1 border-t space-y-2.5"
                        style={{ background: 'var(--bg-card-elevated)', borderColor: 'var(--border-subtle)' }}
                      >
                        {week.sessions.map((session, sIdx) => {
                          const isKey = session.is_key_session;

                          return (
                            <div
                              key={sIdx}
                              className={`p-3.5 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                                isKey
                                  ? 'border-orange-500/40 shadow-xs'
                                  : ''
                              }`}
                              style={{
                                background: 'var(--bg-card)',
                                borderColor: isKey ? undefined : 'var(--border-subtle)'
                              }}
                            >
                              <div className="space-y-1">
                                <div className="flex items-center space-x-2 flex-wrap gap-1">
                                  <span className="text-xs font-black text-main">
                                    {session.dayName} {formatDate(session.date)}
                                  </span>

                                  {/* Badge speciali sedute chiave */}
                                  {session.sentinel_tag === 'A' && (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30">
                                      🛡️ Sentinella A (Fondo Lento)
                                    </span>
                                  )}
                                  {session.sentinel_tag === 'C' && (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-purple-500/15 text-purple-600 dark:text-purple-400 border border-purple-500/30">
                                      🏃‍♂️ Sentinella C (Lungo)
                                    </span>
                                  )}
                                  {session.sentinel_tag === 'T1' && (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30">
                                      ⏱️ Test 30' (T1 Baseline)
                                    </span>
                                  )}
                                  {session.sentinel_tag === 'T2' && (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30">
                                      ⏱️ Test 30' (T2 Verifica Finale)
                                    </span>
                                  )}
                                </div>

                                <div className="text-xs font-bold text-main">
                                  {session.title}
                                </div>
                                <div className="text-[11px] text-muted font-medium leading-relaxed">
                                  {session.description}
                                </div>
                              </div>

                              <div 
                                className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center border-t sm:border-t-0 pt-2 sm:pt-0 flex-shrink-0"
                                style={{ borderColor: 'var(--border-subtle)' }}
                              >
                                <span className="text-sm font-black text-main">
                                  {session.target_km} km
                                </span>
                                <span className="text-[10px] font-semibold text-muted">
                                  ~{session.target_min} min • RPE {session.expected_rpe}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* ======================================================== */}
          {/* PASSO 3: CONFERMA & ATTIVAZIONE                          */}
          {/* ======================================================== */}
          <div className="card-theme p-5 md:p-6 space-y-4">
            <div className="flex items-center space-x-3">
              <input
                id="replaceCheck"
                type="checkbox"
                checked={replaceExisting}
                onChange={(e) => setReplaceExisting(e.target.checked)}
                className="w-4 h-4 text-primary accent-primary rounded border-border focus:ring-primary cursor-pointer"
              />
              <label htmlFor="replaceCheck" className="text-xs font-semibold text-main cursor-pointer">
                Sostituisci eventuali sedute già pianificate nel calendario tra il{' '}
                <span className="font-bold text-primary">{formatDate(previewPlan.startDate)}</span> e il{' '}
                <span className="font-bold text-primary">{formatDate(previewPlan.endDate)}</span>
              </label>
            </div>

            {applyError && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-xs p-3.5 rounded-xl font-medium">
                Errore: {applyError}
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => setCurrentStep(1)}
                className="btn-secondary w-full sm:w-auto px-5 py-3 text-xs"
              >
                ← Torna ai Parametri
              </button>

              <button
                type="button"
                disabled={isApplying}
                onClick={handleApplyPlan}
                className="btn-primary w-full sm:w-auto py-3.5 px-8 text-sm flex items-center justify-center space-x-2 disabled:opacity-70"
              >
                {isApplying ? (
                  <>
                    <svg className="animate-spin w-4 h-4 text-white" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
                    </svg>
                    <span>Salvataggio e Popolazione Calendario...</span>
                  </>
                ) : (
                  <>
                    <span>🚀 Attiva Blocco e Popola Calendario</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* SCHERMATA DI SUCCESSO (POST-ATTIVAZIONE)                  */}
      {/* ======================================================== */}
      {currentStep === 3 && applyResult && (
        <div className="card-theme border-emerald-500/30 p-8 md:p-10 text-center space-y-5 max-w-lg mx-auto">
          <div className="w-16 h-16 rounded-3xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center text-3xl mx-auto shadow-sm">
            🎉
          </div>

          <div className="space-y-1">
            <h3 className="text-xl font-black text-main">
              Blocco di Costruzione Attivato!
            </h3>
            <p className="text-xs text-muted font-medium">
              Il tuo piano di base building è ora operativo e registrato nel sistema
            </p>
          </div>

          <div className="card-inner rounded-2xl p-4 text-left space-y-2 text-xs">
            <div className="flex justify-between text-muted">
              <span>Sedute inserite nel calendario:</span>
              <span className="font-extrabold text-main">{applyResult.count} allenamenti</span>
            </div>
            <div className="flex justify-between text-muted">
              <span>Fase registrata:</span>
              <span className="font-extrabold text-main">Costruzione Continua (rules_mode: full)</span>
            </div>
            <div className="flex justify-between text-muted">
              <span>Periodo:</span>
              <span className="font-extrabold text-main">
                {previewPlan ? `${formatDate(previewPlan.startDate)} - ${formatDate(previewPlan.endDate)}` : ''}
              </span>
            </div>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                if (onPlanActivated) onPlanActivated(applyResult);
              }}
              className="btn-primary w-full sm:w-auto px-6 py-3 text-xs"
            >
              📅 Visualizza nel Calendario / Piano
            </button>

            <button
              type="button"
              onClick={() => {
                setCurrentStep(1);
                setApplyResult(null);
              }}
              className="btn-secondary w-full sm:w-auto px-5 py-3 text-xs"
            >
              Configura un altro blocco
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
