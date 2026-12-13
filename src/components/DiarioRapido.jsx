import React, { useState, useEffect } from 'react';
import { getDailyLog, saveDailyLog, saveSessionLog } from '../lib/selfCoaching';
import { enqueueOfflineItem, flushOfflineQueue, getOfflineQueue } from '../lib/offlineQueue';
import { useDailyFeed } from '../hooks/useDailyFeed';
import { formatDate } from '../lib/dateUtils';
import { getShoesList, resolveShoeForWorkout } from '../lib/shoesService';

export default function DiarioRapido({ onSaved }) {
  const [activeTab, setActiveTab] = useState('morning'); // 'morning' | 'session'
  const [loading, setLoading] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [offlinePendingCount, setOfflinePendingCount] = useState(0);

  // Feed unificato del diario
  const {
    feed,
    loading: loadingFeed,
    error: feedError,
    filter: feedFilter,
    setFilter: setFeedFilter,
    refetch: refetchFeed
  } = useDailyFeed();

  // Campi Mattino
  const [sleepQ, setSleepQ] = useState(4);
  const [legs, setLegs] = useState(4);
  const [energy, setEnergy] = useState(4);
  const [painLevel, setPainLevel] = useState(0);
  const [painZone, setPainZone] = useState('');
  const [painAltersGait, setPainAltersGait] = useState(false);
  const [morningNote, setMorningNote] = useState('');

  // Campi Post-Seduta
  const [sessionType, setSessionType] = useState('facile');
  const [rpe, setRpe] = useState(5);
  const [vsExpected, setVsExpected] = useState('as_expected');
  const [warmupOk, setWarmupOk] = useState(true);
  const [completed, setCompleted] = useState(true);
  const [fatigueReason, setFatigueReason] = useState(false);
  const [shoeName, setShoeName] = useState('');
  const [shoesList, setShoesList] = useState([]);
  const [selectedShoeId, setSelectedShoeId] = useState('');
  const [isShoeManuallyChanged, setIsShoeManuallyChanged] = useState(false);
  const [timeOfDay, setTimeOfDay] = useState('mattina'); // 'mattina' | 'mezzogiorno' | 'pomeriggio' | 'sera'
  const [weather, setWeather] = useState('ottimale'); // 'ottimale' | 'caldo' | 'freddo' | 'vento_pioggia'
  const [routeType, setRouteType] = useState('pianura'); // 'pianura' | 'ondulato' | 'pista' | 'sterrato'
  const [sentinelCode, setSentinelCode] = useState(null); // null | 'A' | 'B' | 'C'
  const [sessionNote, setSessionNote] = useState('');

  useEffect(() => {
    // Sincronizza il contatore coda tramite evento globale (il flush è già gestito dal mutex in App.jsx)
    setOfflinePendingCount(getOfflineQueue().length);
    const onQueueChanged = (e) => {
      setOfflinePendingCount(e?.detail?.count ?? getOfflineQueue().length);
    };
    window.addEventListener('offline-queue-changed', onQueueChanged);

    // Carica se esiste già un log odierno per il mattino
    getDailyLog()
      .then((log) => {
        if (log) {
          if (log.sleep_q) setSleepQ(log.sleep_q);
          if (log.legs) setLegs(log.legs);
          if (log.energy) setEnergy(log.energy);
          if (typeof log.pain_level === 'number') setPainLevel(log.pain_level);
          if (log.pain_zone) setPainZone(log.pain_zone);
          if (typeof log.pain_alters_gait === 'boolean') setPainAltersGait(log.pain_alters_gait);
          if (log.note) setMorningNote(log.note);
        }
      })
      .catch((err) => console.warn('Errore lettura daily_log in DiarioRapido:', err));

    // Carica scarpe in rotazione per associazione automatica
    getShoesList({ includeRetired: false })
      .then((shoes) => {
        setShoesList(shoes || []);
        if (shoes && shoes.length > 0) {
          const autoShoe = resolveShoeForWorkout(shoes, sessionType);
          if (autoShoe) {
            setSelectedShoeId(autoShoe.id);
          }
        }
      })
      .catch((err) => {
        console.warn('Errore caricamento scarpe in DiarioRapido:', err);
      });

    return () => window.removeEventListener('offline-queue-changed', onQueueChanged);
  }, []);

  // Quando cambia il tipo di sessione o sentinella, aggiorna la scarpa se l'utente non l'ha cambiata a mano
  useEffect(() => {
    if (!isShoeManuallyChanged && shoesList.length > 0) {
      const currentTargetType = sentinelCode ? `Sentinella ${sentinelCode}` : sessionType;
      const autoShoe = resolveShoeForWorkout(shoesList, currentTargetType);
      if (autoShoe) {
        setSelectedShoeId(autoShoe.id);
      }
    }
  }, [sessionType, sentinelCode, shoesList, isShoeManuallyChanged]);

  const handleSaveMorning = async (e) => {
    e.preventDefault();
    setLoading(true);
    setSuccessMessage('');
    const payload = {
      sleep_q: sleepQ,
      legs,
      energy,
      pain_level: painLevel,
      pain_zone: painLevel > 0 ? painZone : null,
      pain_alters_gait: painLevel > 0 ? painAltersGait : false,
      note: morningNote
    };

    try {
      const saved = await saveDailyLog(payload);
      if (saved?.offline_queued) {
        setOfflinePendingCount(getOfflineQueue().length);
        setSuccessMessage('Dispositivo offline: diario salvato localmente nella coda. Verrà sincronizzato al ritorno online.');
      } else {
        setSuccessMessage('Diario del mattino salvato con successo!');
      }
      if (onSaved) onSaved();
      refetchFeed();
    } catch (err) {
      setSuccessMessage(`Errore nel salvataggio: ${err.message || 'controlla i dati inseriti'}`);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveSession = async (e) => {
    e.preventDefault();
    setLoading(true);
    setSuccessMessage('');
    const payload = {
      session_type: sentinelCode ? `Sentinella ${sentinelCode}` : sessionType,
      rpe,
      vs_expected: vsExpected,
      warmup_ok: warmupOk,
      completed,
      fatigue_reason: !completed ? fatigueReason : false,
      sentinel_code: sentinelCode,
      time_of_day: timeOfDay,
      weather,
      route_type: routeType,
      shoe_id: selectedShoeId || null,
      note: sessionNote
    };

    try {
      const saved = await saveSessionLog(payload);
      if (saved?.offline_queued) {
        setOfflinePendingCount(getOfflineQueue().length);
        setSuccessMessage('Dispositivo offline: feedback seduta accodato localmente per il sync.');
      } else {
        setSuccessMessage('Log della seduta salvato con successo!');
      }
      if (onSaved) onSaved();
      refetchFeed();
    } catch (err) {
      setSuccessMessage(`Errore nel salvataggio seduta: ${err.message || 'riprova'}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card-theme p-5 md:p-6 space-y-5">
      {/* Switcher Tab Mattino / Post-Seduta */}
      <div className="flex card-inner p-1 rounded-2xl border border-border">
        <button
          type="button"
          onClick={() => { setActiveTab('morning'); setSuccessMessage(''); }}
          className={`flex-1 py-2.5 rounded-xl font-bold text-xs transition-all flex items-center justify-center space-x-1.5 cursor-pointer ${
            activeTab === 'morning'
              ? 'btn-primary font-black shadow-xs py-2'
              : 'text-muted hover:text-main'
          }`}
        >
          <span>☀️</span>
          <span>Mattino (Risveglio)</span>
        </button>

        <button
          type="button"
          onClick={() => { setActiveTab('session'); setSuccessMessage(''); }}
          className={`flex-1 py-2.5 rounded-xl font-bold text-xs transition-all flex items-center justify-center space-x-1.5 cursor-pointer ${
            activeTab === 'session'
              ? 'btn-primary font-black shadow-xs py-2'
              : 'text-muted hover:text-main'
          }`}
        >
          <span>🏃</span>
          <span>Post-Seduta (Feedback)</span>
        </button>
      </div>

      {successMessage && (
        <div className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs p-3 rounded-xl font-bold text-center animate-fadeIn">
          {successMessage}
        </div>
      )}

      {/* 1. SEZIONE MATTINO */}
      {activeTab === 'morning' && (
        <form onSubmit={handleSaveMorning} className="space-y-4">
          <div className="text-xs text-muted pb-1 border-b border-border flex justify-between items-center">
            <span>Valutazione sensazioni (1 = pessimo, 5 = eccellente)</span>
            <span className="text-[10px] font-bold text-primary uppercase">≤ 30s</span>
          </div>

          {/* Voto Sonno */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center text-xs">
              <span className="font-bold text-main">Qualità del Sonno</span>
              <span className="font-black text-primary">{sleepQ}/5</span>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {[1, 2, 3, 4, 5].map(val => (
                <button
                  type="button"
                  key={val}
                  onClick={() => setSleepQ(val)}
                  className={`py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    sleepQ === val
                      ? 'btn-primary font-black shadow-xs'
                      : 'card-inner border border-border text-muted hover:text-main'
                  }`}
                >
                  {val}
                </button>
              ))}
            </div>
          </div>

          {/* Voto Gambe */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center text-xs">
              <span className="font-bold text-main">Sensazione Gambe / Muscolare</span>
              <span className="font-black text-primary">{legs}/5</span>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {[1, 2, 3, 4, 5].map(val => (
                <button
                  type="button"
                  key={val}
                  onClick={() => setLegs(val)}
                  className={`py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    legs === val
                      ? 'btn-primary font-black shadow-xs'
                      : 'card-inner border border-border text-muted hover:text-main'
                  }`}
                >
                  {val}
                </button>
              ))}
            </div>
          </div>

          {/* Voto Energia */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center text-xs">
              <span className="font-bold text-main">Livello di Energia Generale</span>
              <span className="font-black text-primary">{energy}/5</span>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {[1, 2, 3, 4, 5].map(val => (
                <button
                  type="button"
                  key={val}
                  onClick={() => setEnergy(val)}
                  className={`py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    energy === val
                      ? 'btn-primary font-black shadow-xs'
                      : 'card-inner border border-border text-muted hover:text-main'
                  }`}
                >
                  {val}
                </button>
              ))}
            </div>
          </div>

          {/* Dolore muscolo-scheletrico */}
          <div className="space-y-2 pt-2 border-t border-border">
            <div className="flex justify-between items-center text-xs">
              <span className="font-bold text-main">Livello di Dolore / Fastidio (0 = nessuno, 10 = inabilitante)</span>
              <span className={`font-black px-2 py-0.5 rounded-lg text-xs ${
                painLevel >= 5 ? 'bg-red-100 text-red-600 dark:bg-red-950/60 dark:text-red-300' :
                painLevel >= 3 ? 'bg-orange-100 text-orange-600 dark:bg-orange-950/60 dark:text-orange-300' : 'card-inner border border-border text-muted'
              }`}>
                {painLevel}/10
              </span>
            </div>

            <input
              type="range"
              min="0"
              max="10"
              value={painLevel}
              onChange={(e) => setPainLevel(parseInt(e.target.value))}
              className="w-full accent-primary cursor-pointer"
            />

            {painLevel > 0 && (
              <div className="p-3 bg-red-50/50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-xl space-y-3 animate-fadeIn">
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase mb-1">Zona Anatomica del Dolore</label>
                  <input
                    type="text"
                    value={painZone}
                    onChange={(e) => setPainZone(e.target.value)}
                    placeholder="es: tendine d'Achille dx, fascia plantare, ginocchio..."
                    className="input-theme text-xs p-2"
                  />
                </div>

                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={painAltersGait}
                    onChange={(e) => setPainAltersGait(e.target.checked)}
                    className="w-4 h-4 text-primary rounded accent-primary"
                  />
                  <span className="text-xs text-main font-bold">Il dolore altera il passo o la meccanica di corsa?</span>
                </label>
              </div>
            )}
          </div>

          <div>
            <label className="block text-[10px] font-bold text-muted uppercase mb-1">Note Libere Mattino</label>
            <input
              type="text"
              value={morningNote}
              onChange={(e) => setMorningNote(e.target.value)}
              placeholder="es: svegliato presto per caldo, sensazione pesante..."
              className="input-theme text-xs p-2.5"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-primary w-full py-3.5 text-xs font-black"
          >
            {loading ? 'Salvataggio...' : 'Salva Diario Mattino'}
          </button>
        </form>
      )}

      {/* 2. SEZIONE POST-SEDUTA */}
      {activeTab === 'session' && (
        <form onSubmit={handleSaveSession} className="space-y-4">
          <div className="text-xs text-muted pb-1 border-b border-border flex justify-between items-center">
            <span>Feedback della seduta appena conclusa</span>
            <span className="text-[10px] font-bold text-primary uppercase">Post-Corsa</span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-bold text-muted uppercase mb-1">Tipo Seduta</label>
              <select
                value={sessionType}
                onChange={(e) => setSessionType(e.target.value)}
                className="input-theme text-xs p-2.5"
              >
                <option value="facile">Corsa Facile / Lenta</option>
                <option value="soglia">Soglia / Ripetute</option>
                <option value="lungo">Corsa Lunga</option>
                <option value="test">Test 30' (T1/T2)</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-muted uppercase mb-1">RPE Percepito (1-10)</label>
              <select
                value={rpe}
                onChange={(e) => setRpe(parseInt(e.target.value))}
                className="input-theme text-xs p-2.5"
              >
                <option value={2}>2 - Molto blando</option>
                <option value={4}>4 - Corsa facile rigenerante</option>
                <option value={6}>6 - Medio / Impegno costante</option>
                <option value={7}>7 - Ritmo maratona/mezza</option>
                <option value={8}>8 - Soglia anaerobica dura</option>
                <option value={9}>9 - Ripetute molto pesanti</option>
                <option value={10}>10 - Sforzo massimale/Gara</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-muted uppercase mb-1.5">Rispetto all'atteso</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'easier', label: 'Più Facile' },
                { id: 'as_expected', label: 'Come Previsto' },
                { id: 'harder', label: 'Più Duro' }
              ].map(opt => (
                <button
                  type="button"
                  key={opt.id}
                  onClick={() => setVsExpected(opt.id)}
                  className={`py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    vsExpected === opt.id
                      ? 'btn-primary font-black shadow-xs'
                      : 'card-inner border border-border text-muted hover:text-main'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Controllo nel Riscaldamento (warmup_ok) */}
          <div className="p-3 card-inner border border-border rounded-xl space-y-2">
            <span className="block text-xs font-bold text-main">Controllo nei primi 10-15' (Riscaldamento)</span>
            <p className="text-[10px] text-muted">Rapporto passo/FC e sensazioni nella norma?</p>
            <div className="flex space-x-3">
              <label className="flex items-center space-x-2 text-xs font-semibold cursor-pointer">
                <input
                  type="radio"
                  name="warmup"
                  checked={warmupOk === true}
                  onChange={() => setWarmupOk(true)}
                  className="accent-primary"
                />
                <span className="text-main">Sì, riscaldamento regolare</span>
              </label>

              <label className="flex items-center space-x-2 text-xs font-semibold cursor-pointer">
                <input
                  type="radio"
                  name="warmup"
                  checked={warmupOk === false}
                  onChange={() => setWarmupOk(false)}
                  className="accent-primary"
                />
                <span className="text-main">No, sensazioni anomale</span>
              </label>
            </div>
          </div>

          {/* Completamento e Fatica */}
          <div className="flex items-center justify-between p-3 card-inner border border-border rounded-xl">
            <span className="text-xs font-bold text-main">Seduta completata per intero?</span>
            <div className="flex space-x-2">
              <button
                type="button"
                onClick={() => setCompleted(true)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  completed ? 'bg-emerald-600 text-white shadow-xs' : 'card-inner border border-border text-muted hover:text-main'
                }`}
              >
                Sì
              </button>
              <button
                type="button"
                onClick={() => setCompleted(false)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  !completed ? 'bg-red-600 text-white shadow-xs' : 'card-inner border border-border text-muted hover:text-main'
                }`}
              >
                No
              </button>
            </div>
          </div>

          {!completed && (
            <div className="p-3 bg-red-50/50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-xl space-y-1 animate-fadeIn">
              <label className="flex items-center space-x-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fatigueReason}
                  onChange={(e) => setFatigueReason(e.target.checked)}
                  className="w-4 h-4 text-primary rounded accent-primary"
                />
                <span className="text-xs text-red-700 dark:text-red-300 font-bold">Interrotta per eccessiva fatica o esaurimento?</span>
              </label>
              <span className="text-[10px] text-red-500 block">Attiva la segnalazione S4 di fatica eccessiva.</span>
            </div>
          )}

          {/* Condizioni Ambientali (Meteo, Fascia Oraria, Percorso) per comparabilità Sentinelle */}
          <div className="p-3.5 card-inner border border-border rounded-2xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-main">Condizioni Seduta & Comparabilità</span>
              <span className="text-[10px] font-semibold text-muted">Sentinelle A/B/C & Test 30'</span>
            </div>

            {/* Fascia Oraria */}
            <div>
              <label className="block text-[10px] font-bold text-muted uppercase mb-1">Fascia Oraria</label>
              <div className="grid grid-cols-4 gap-1.5 text-xs">
                {[
                  { id: 'mattina', label: 'Mattina' },
                  { id: 'mezzogiorno', label: 'Pranzo' },
                  { id: 'pomeriggio', label: 'Pomeriggio' },
                  { id: 'sera', label: 'Sera' }
                ].map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    onClick={() => setTimeOfDay(item.id)}
                    className={`py-1.5 px-2 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                      timeOfDay === item.id
                        ? 'btn-primary font-black shadow-xs'
                        : 'card-inner border border-border text-muted hover:text-main'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Meteo */}
            <div>
              <label className="block text-[10px] font-bold text-muted uppercase mb-1">Meteo & Temperatura</label>
              <div className="grid grid-cols-4 gap-1.5 text-xs">
                {[
                  { id: 'ottimale', label: 'Ottimale (10-18°)' },
                  { id: 'caldo', label: 'Caldo (>20°)' },
                  { id: 'freddo', label: 'Freddo (<8°)' },
                  { id: 'vento_pioggia', label: 'Vento / Pioggia' }
                ].map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    onClick={() => setWeather(item.id)}
                    className={`py-1.5 px-2 rounded-xl text-[10px] font-bold transition-all cursor-pointer ${
                      weather === item.id
                        ? 'btn-primary font-black shadow-xs'
                        : 'card-inner border border-border text-muted hover:text-main'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Tipo Percorso */}
            <div>
              <label className="block text-[10px] font-bold text-muted uppercase mb-1">Percorso</label>
              <div className="grid grid-cols-4 gap-1.5 text-xs">
                {[
                  { id: 'pianura', label: 'Pianura Asfalto' },
                  { id: 'ondulato', label: 'Ondulato/Collinare' },
                  { id: 'pista', label: 'Pista Atletica' },
                  { id: 'sterrato', label: 'Sterrato/Parco' }
                ].map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    onClick={() => setRouteType(item.id)}
                    className={`py-1.5 px-2 rounded-xl text-[10px] font-bold transition-all cursor-pointer ${
                      routeType === item.id
                        ? 'btn-primary font-black shadow-xs'
                        : 'card-inner border border-border text-muted hover:text-main'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Tag Sentinella a 1-click */}
          <div className="p-3 card-inner border border-primary/30 rounded-2xl space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-main flex items-center space-x-1.5">
                <span>🛡️</span>
                <span>Tag Sentinella di Riferimento</span>
              </span>
              <span className="text-[10px] font-bold text-primary">Benchmark</span>
            </div>
            <p className="text-[10px] text-muted">
              Collega questa uscita a una seduta benchmark di controllo:
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1">
              {[
                { id: null, label: 'Nessuna' },
                { id: 'A', label: 'Sentinella A (Lento)' },
                { id: 'B', label: 'Sentinella B (Qualità)' },
                { id: 'C', label: 'Sentinella C (Lungo)' }
              ].map(opt => (
                <button
                  type="button"
                  key={String(opt.id)}
                  onClick={() => setSentinelCode(opt.id)}
                  className={`py-2 px-2.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer text-center ${
                    sentinelCode === opt.id
                      ? 'btn-primary font-black shadow-xs ring-2 ring-primary/30'
                      : 'card-inner border border-border text-muted hover:text-main'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Scarpa Utilizzata & Monitoraggio Chilometraggio */}
          <div className="p-3.5 card-inner border border-border rounded-2xl space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-main flex items-center space-x-1.5">
                <span>👟</span>
                <span>Scarpa Utilizzata</span>
              </span>
              {!isShoeManuallyChanged && selectedShoeId && (
                <span className="text-[10px] font-bold text-primary flex items-center space-x-1">
                  <span>⚡</span>
                  <span>Auto per tipologia</span>
                </span>
              )}
              {isShoeManuallyChanged && (
                <span className="text-[10px] font-semibold text-muted">
                  Personalizzata
                </span>
              )}
            </div>

            {shoesList.length > 0 ? (
              <div className="space-y-2">
                <select
                  value={selectedShoeId || ''}
                  onChange={(e) => {
                    setSelectedShoeId(e.target.value);
                    setIsShoeManuallyChanged(true);
                  }}
                  className="input-theme text-xs p-2.5 w-full cursor-pointer"
                >
                  <option value="">-- Nessuna scarpa specifica --</option>
                  {shoesList.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.total_km} / {s.alert_km} km) {s.is_exceeded ? '⚠️ DA CAMBIARE' : ''}
                    </option>
                  ))}
                </select>

                {/* Dettaglio consumo scarpa selezionata */}
                {(() => {
                  const currentShoe = shoesList.find(s => s.id === selectedShoeId);
                  if (!currentShoe) return null;
                  return (
                    <div className="flex items-center justify-between text-[11px] pt-1 border-t border-border/50 text-muted">
                      <span>Consumo: <strong className="text-main font-condensed text-xs">{currentShoe.total_km} km</strong> / {currentShoe.alert_km} km</span>
                      {currentShoe.is_exceeded ? (
                        <span className="text-rose-500 font-bold">⚠️ Soglia alert superata</span>
                      ) : (
                        <span>{currentShoe.remaining_km} km restanti</span>
                      )}
                    </div>
                  );
                })()}
              </div>
            ) : (
              <p className="text-[11px] text-muted">
                Nessuna scarpa attiva trovata. Aggiungine una nella sezione Impostazioni &gt; Scarpe per tracciarne i chilometri.
              </p>
            )}
          </div>

          {/* Feedback Personale / Nota con risalto */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-[11px] font-bold text-main uppercase tracking-wider">
                Feedback personale / Nota sull'uscita
              </label>
              <span className="text-[10px] text-muted">Sensazioni muscolari, percorso, meteo</span>
            </div>
            <textarea
              rows={2}
              value={sessionNote}
              onChange={(e) => setSessionNote(e.target.value)}
              placeholder="Come sono state le sensazioni muscolari, respirazione, tenuta al passo, fondo stradale..."
              className="input-theme text-xs p-3 resize-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-primary w-full py-3.5 text-xs font-black"
          >
            {loading ? 'Salvataggio...' : 'Salva Feedback Seduta'}
          </button>
        </form>
      )}

      {/* ========================================================
          FEED CRONOLOGICO DEL DIARIO E DELLE NOTE
         ======================================================== */}
      <div className="border-t border-border pt-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-main">
              Cronologia & Note del Diario
            </h3>
            <p className="text-[11px] text-muted font-medium">
              Tutte le annotazioni, feedback post-corsa e check-in mattutini ordinati cronologicamente.
            </p>
          </div>

          {/* Filtri Feed */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: 'Tutti' },
              { id: 'notes', label: '📝 Solo Note' },
              { id: 'pain', label: '⚠️ Dolore' },
              { id: 'sessions', label: '🏃 Sedute' }
            ].map(f => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFeedFilter(f.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  feedFilter === f.id
                    ? 'btn-primary py-1 px-3 text-xs font-black shadow-xs'
                    : 'btn-secondary py-1 px-3 text-xs font-bold'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Loading Feed */}
        {loadingFeed ? (
          <div className="py-8 flex items-center justify-center space-x-2 text-muted text-xs">
            <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
            <span>Caricamento feed diario...</span>
          </div>
        ) : feedError ? (
          <p className="text-xs text-red-500">{feedError}</p>
        ) : feed.length === 0 ? (
          <div className="p-8 text-center card-inner rounded-2xl border border-border">
            <span className="text-2xl block mb-1">📖</span>
            <p className="text-xs font-bold text-main">Nessuna voce trovata per il filtro selezionato</p>
            <p className="text-[11px] text-muted mt-0.5">Compila un diario per visualizzarlo nel feed storico.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {feed.map((day) => (
              <div
                key={day.date}
                className="p-4 card-inner hover:border-slate-400/40 border border-border rounded-2xl space-y-2.5 transition-all"
              >
                {/* Header Giorno */}
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center space-x-2">
                    <span className="text-xs font-black text-main capitalize">
                      {formatDate(day.date)}
                    </span>
                    {day.decision?.user_decision && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300">
                        Scelta: {day.decision.user_decision}
                      </span>
                    )}
                  </div>

                  {day.morning?.pain_level != null && day.morning.pain_level > 0 && (
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300">
                      Dolore {day.morning.pain_level}/10 {day.morning.pain_zone ? `(${day.morning.pain_zone})` : ''}
                    </span>
                  )}
                </div>

                {/* Check-in Mattutino */}
                {day.morning && (
                  <div className="card-theme p-3 rounded-xl border border-border text-xs space-y-1">
                    <div className="flex items-center space-x-3 text-[11px] text-muted">
                      <span>Sonno: <strong className="text-main">{day.morning.sleep_q ?? '--'}/5</strong></span>
                      <span>Gambe: <strong className="text-main">{day.morning.legs ?? '--'}/5</strong></span>
                      <span>Energia: <strong className="text-main">{day.morning.energy ?? '--'}/5</strong></span>
                    </div>
                    {day.morning.note && (
                      <p className="text-xs text-muted italic pt-1 border-t border-border font-medium">
                        "{day.morning.note}"
                      </p>
                    )}
                  </div>
                )}

                {/* Sedute Svolte */}
                {day.sessions && day.sessions.length > 0 && (
                  <div className="space-y-1.5">
                    {day.sessions.map((sess, sIdx) => (
                      <div key={sIdx} className="card-theme p-3 rounded-xl border border-border text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-main capitalize">
                            🏃 {sess.session_type || 'Corsa'} {sess.sentinel_code ? `(Sentinella ${sess.sentinel_code})` : ''}
                          </span>
                          <span className="text-[10px] text-muted font-semibold">
                            RPE: <strong className="text-primary">{sess.rpe != null ? `${sess.rpe}/10` : '--'}</strong>
                            {sess.shoe_name ? ` • 👟 ${sess.shoe_name}` : ''}
                          </span>
                        </div>
                        {sess.note && (
                          <p className="text-xs text-muted italic pt-1 border-t border-border font-medium">
                            "{sess.note}"
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
