import React, { useState, useEffect } from 'react';
import { 
  Activity, 
  Calendar, 
  HeartPulse, 
  TrendingDown, 
  Zap, 
  ArrowLeft, 
  Plus, 
  CheckCircle2, 
  HelpCircle, 
  ChevronDown, 
  ChevronUp,
  Clock,
  Gauge,
  Flame,
  ShieldCheck,
  AlertTriangle
} from 'lucide-react';
import { supabase, getUserProfile } from '../../lib/supabase';
import { getTest30Status, getSentinelsHistory, formatPace } from '../../lib/sentinels';
import { recalibrateFuturePlan } from '../../lib/trainingPlanService';
import { getLocalDateStr } from '../../lib/dateUtils';

/**
 * SentinelTestsView - Sezione Sentinelle e Test 30'
 * Conforme alle linee guida Bolt Athletic v2.
 * 
 * Separazione chiara:
 * 1. Test 30' All-Out (Test acuto massimale per calibrare soglia e ritmi)
 * 2. Le 3 Sentinelle Longitudinali (A: Fondo Lento, B: Qualità, C: Lungo con deriva)
 */
export default function SentinelTestsView({ onBack }) {
  // Segmented control: 'tests' (Test 30') | 'sentinels' (3 Sentinelle)
  const [activeTab, setActiveTab] = useState('tests');

  const [profile, setProfile] = useState(null);
  const [test30, setTest30] = useState(null);
  const [sentinelsHistory, setSentinelsHistory] = useState([]);
  const [loading, setLoading] = useState(true);

  // Accordion per la guida del Test 30'
  const [guideOpen, setGuideOpen] = useState(false);

  // Modale per registrare nuovo test 30'
  const [showModal, setShowModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [recalibratePrompt, setRecalibratePrompt] = useState(null);
  const [isRecalibrating, setIsRecalibrating] = useState(false);
  const [formData, setFormData] = useState({
    distanceKm: '7.05',
    durationMin: '30',
    avgHr: '174',
    maxHr: '179',
    shoes: '',
    rpe: '8'
  });

  const loadData = async () => {
    try {
      const [profData, testStatus, history] = await Promise.all([
        getUserProfile().catch(() => null),
        getTest30Status().catch(() => null),
        getSentinelsHistory().catch(() => [])
      ]);
      setProfile(profData);
      setTest30(testStatus);
      setSentinelsHistory(history || []);
    } catch (err) {
      console.warn('Errore caricamento dati sentinelle:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Calcoli soglia da profilo o test reale (nessun valore fittizio hardcoded)
  const thresholdPaceStr = profile?.pace_min
    ? `${profile.pace_min}`
    : (test30?.t2?.pace_formatted || test30?.t1?.pace_formatted || '—');
  const thresholdHrStr = profile?.threshold_hr
    ? `${profile.threshold_hr}`
    : (test30?.t2?.avg_hr || test30?.t1?.avg_hr || '—');

  // Dati reali dalle 3 Sentinelle (A, B, C)
  const sentinelAList = sentinelsHistory.filter((s) => s.sentinel_code === 'A');
  const sentinelBList = sentinelsHistory.filter((s) => s.sentinel_code === 'B');
  const sentinelCList = sentinelsHistory.filter((s) => s.sentinel_code === 'C');
  const latestA = sentinelAList[sentinelAList.length - 1] || null;
  const latestB = sentinelBList[sentinelBList.length - 1] || null;
  const latestC = sentinelCList[sentinelCList.length - 1] || null;
  const driftPoints = sentinelCList
    .filter((s) => Number.isFinite(Number(s.drift_pct)))
    .map((s) => ({ date: s.date, value: Number(s.drift_pct) }));

  const handleApplyRecalibration = async () => {
    if (!recalibratePrompt) return;
    setIsRecalibrating(true);
    try {
      const todayStr = getLocalDateStr(new Date());
      await recalibrateFuturePlan(recalibratePrompt.oldPaceSec, recalibratePrompt.newPaceSec, todayStr);
      setRecalibratePrompt(null);
    } catch (err) {
      console.warn('Errore ricalibrazione piano:', err);
    } finally {
      setIsRecalibrating(false);
    }
  };

  const handleSaveTest = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const dist = parseFloat(formData.distanceKm);
      const durSec = parseFloat(formData.durationMin) * 60;
      const paceSec = dist > 0 ? durSec / dist : 255;
      const newPaceSec = Math.round(paceSec);
      const prevPaceSec = test30?.lastTest?.avg_pace_s_km || test30?.t2?.pace_s_km || test30?.t1?.pace_s_km || null;
      
      const { data: { session } } = await supabase.auth.getSession();
      const user = session?.user;
      if (user) {
        const nextCode = test30?.suggestedCode || (!test30?.t1 ? 'T1' : !test30?.t2 ? 'T2' : 'T3');
        const avgHrVal = Math.min(230, Math.max(80, parseInt(formData.avgHr, 10) || 165));
        const maxHrVal = Math.min(230, Math.max(avgHrVal, parseInt(formData.maxHr, 10) || avgHrVal));
        const rpeVal = Math.min(10, Math.max(1, parseInt(formData.rpe, 10) || 8));

        await supabase.from('tests').insert({
          user_id: user.id,
          code: nextCode,
          date: new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date()),
          avg_pace_s_km: newPaceSec,
          avg_hr_last20: avgHrVal,
          avg_hr_total: Math.round((avgHrVal + maxHrVal) / 2),
          rpe: rpeVal,
          conditions_json: {
            distance_m: Math.round(dist * 1000),
            duration_s: Math.round(durSec),
            max_hr: maxHrVal,
            shoes: formData.shoes || 'Standard',
          },
        });
      }
      setShowModal(false);
      await loadData();

      if (prevPaceSec && Math.abs(prevPaceSec - newPaceSec) >= 2) {
        setRecalibratePrompt({ oldPaceSec: prevPaceSec, newPaceSec });
      }
    } catch (err) {
      console.warn('Errore salvataggio test:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="px-4 sm:px-6 pt-5 pb-20 animate-fadeIn space-y-5">
      {/* Back button opzionale */}
      {onBack && (
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-[11px] font-bold transition active:opacity-60 cursor-pointer"
          style={{ color: 'var(--brand-primary)' }}
        >
          <ArrowLeft size={14} /> Torna al Profilo
        </button>
      )}

      {/* Intestazione Bolt Athletic */}
      <header>
        <p className="text-[10px] font-bold uppercase tracking-[0.14em]" style={{ color: 'var(--brand-primary)' }}>
          Athena Coach · Fisiologia
        </p>
        <h1 className="mt-1 font-condensed text-[30px] font-bold leading-none" style={{ color: 'var(--text-main)' }}>
          Sentinelle e Test
        </h1>
        <p className="mt-1.5 text-[12px] font-medium leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          Monitora la soglia anaerobica e l'efficienza aerobica nel tempo senza gergo incomprensibile.
        </p>
      </header>

      {/* Banner Proposta Ricalibrazione Piano su Nuovo Test */}
      {recalibratePrompt && (
        <div className="p-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 flex items-center justify-between gap-3 animate-fadeIn">
          <div>
            <span className="font-condensed font-bold text-sm text-amber-300 block">
              Nuovo Ritmo di Soglia: {formatPace(recalibratePrompt.newPaceSec)}
            </span>
            <p className="text-[11px] text-muted leading-tight mt-0.5">
              Vuoi aggiornare a cascata i ritmi delle sedute future del piano d'allenamento?
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={handleApplyRecalibration}
              disabled={isRecalibrating}
              className="px-3 py-1.5 rounded-xl text-xs font-bold text-white transition active:scale-95 cursor-pointer shadow-xs disabled:opacity-50"
              style={{ background: 'var(--brand-primary)' }}
            >
              {isRecalibrating ? 'Aggiornamento...' : 'Aggiorna Piano'}
            </button>
            <button
              onClick={() => setRecalibratePrompt(null)}
              className="text-xs text-muted hover:text-main px-2 py-1 cursor-pointer"
            >
              Ignora
            </button>
          </div>
        </div>
      )}

      {/* Segmented Control a 2 Viste (Altezza: 42px, Touch ergonomico) */}
      <div 
        className="grid grid-cols-2 p-1 rounded-2xl border"
        style={{ 
          background: 'var(--bg-card)', 
          borderColor: 'var(--border-subtle)' 
        }}
      >
        <button
          onClick={() => setActiveTab('tests')}
          className={`py-2 px-3 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            activeTab === 'tests' 
              ? 'shadow-sm active:scale-[0.98]' 
              : 'hover:opacity-80'
          }`}
          style={{
            background: activeTab === 'tests' ? 'var(--bg-card-elevated)' : 'transparent',
            color: activeTab === 'tests' ? 'var(--brand-primary)' : 'var(--text-muted)'
          }}
        >
          <Zap size={13} />
          <span>Test 30' Soglia</span>
        </button>

        <button
          onClick={() => setActiveTab('sentinels')}
          className={`py-2 px-3 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            activeTab === 'sentinels' 
              ? 'shadow-sm active:scale-[0.98]' 
              : 'hover:opacity-80'
          }`}
          style={{
            background: activeTab === 'sentinels' ? 'var(--bg-card-elevated)' : 'transparent',
            color: activeTab === 'sentinels' ? 'var(--brand-primary)' : 'var(--text-muted)'
          }}
        >
          <Activity size={13} />
          <span>3 Sentinelle (A-B-C)</span>
        </button>
      </div>

      {/* ========================================================= */}
      {/* SCHEDA 1: TEST 30' ALL-OUT (SOGLIA ANAEROBICA)           */}
      {/* ========================================================= */}
      {activeTab === 'tests' && (
        <div className="space-y-4 animate-fadeIn">
          {/* Hero Card: Soglia Anaerobica Attuale */}
          <section 
            className="rounded-[22px] p-5 border shadow-xs" 
            style={{ 
              background: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)'
            }}
          >
            <div className="flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full" style={{ background: 'var(--brand-primary)' }} />
                  <span className="text-[10px] font-bold uppercase tracking-[0.14em]" style={{ color: 'var(--brand-primary)' }}>
                    Riferimento Fisiologico
                  </span>
                </div>
                <h2 className="mt-1.5 font-condensed text-[24px] font-bold leading-tight" style={{ color: 'var(--text-main)' }}>
                  Soglia Anaerobica
                </h2>
              </div>

              {/* Badge Stato Validità Test */}
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                <ShieldCheck size={11} />
                <span>Parametri Attivi</span>
              </span>
            </div>

            {/* Spiegazione umana in 2 righe */}
            <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              È il ritmo massimo che riesci a mantenere per circa un'ora prima che la fatica lattica aumenti. Athena usa questi due numeri per calibrare tutti i ritmi dei tuoi allenamenti.
            </p>

            {/* 2 Colonne Metriche Soglia */}
            <div 
              className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-[16px] border" 
              style={{ borderColor: 'var(--border-subtle)', background: 'var(--border-subtle)' }}
            >
              <div className="p-4" style={{ background: 'var(--bg-card-elevated)' }}>
                <div className="flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                  <Gauge size={13} className="text-primary" />
                  <span className="text-[9px] font-bold uppercase tracking-wide">Ritmo Soglia</span>
                </div>
                <p className="mt-2 font-condensed text-[30px] font-bold leading-none text-primary">
                  {thresholdPaceStr.replace('/km', '')}
                  <span className="ml-1 text-[12px] font-sans font-semibold" style={{ color: 'var(--text-muted)' }}>/km</span>
                </p>
                <p className="mt-1.5 text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  Velocità di riferimento
                </p>
              </div>

              <div className="p-4" style={{ background: 'var(--bg-card-elevated)' }}>
                <div className="flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                  <HeartPulse size={13} className="text-rose-500" />
                  <span className="text-[9px] font-bold uppercase tracking-wide">FC di Soglia</span>
                </div>
                <p className="mt-2 font-condensed text-[30px] font-bold leading-none" style={{ color: 'var(--text-main)' }}>
                  {thresholdHrStr}
                  <span className="ml-1 text-[12px] font-sans font-semibold" style={{ color: 'var(--text-muted)' }}>bpm</span>
                </p>
                <p className="mt-1.5 text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  Media ultimi 20 min
                </p>
              </div>
            </div>

            {/* CTA Registra Test */}
            <button
              onClick={() => setShowModal(true)}
              className="btn-primary mt-4 w-full py-3 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer shadow-md transition active:scale-[0.98]"
            >
              <Plus size={15} />
              <span>Registra Nuovo Test 30'</span>
            </button>
          </section>

          {/* Accordion Guida Pratica: Come e Quando Eseguire il Test */}
          <section 
            className="rounded-[20px] border overflow-hidden transition-all"
            style={{ 
              background: 'var(--bg-card)', 
              borderColor: 'var(--border-subtle)' 
            }}
          >
            <button
              onClick={() => setGuideOpen(prev => !prev)}
              className="w-full p-4 flex items-center justify-between text-left cursor-pointer active:opacity-80"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg flex items-center justify-center bg-primary/10 text-primary">
                  <HelpCircle size={15} />
                </div>
                <div>
                  <h3 className="text-xs font-bold" style={{ color: 'var(--text-main)' }}>
                    Come e quando eseguire il Test 30'
                  </h3>
                  <p className="text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>
                    Istruzioni pratiche passo-passo per un risultato affidabile
                  </p>
                </div>
              </div>
              {guideOpen ? <ChevronUp size={16} className="text-muted" /> : <ChevronDown size={16} className="text-muted" />}
            </button>

            {guideOpen && (
              <div 
                className="px-4 pb-4 pt-1 space-y-3 text-xs border-t animate-fadeIn"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
              >
                <div className="p-3 rounded-xl bg-primary/5 border border-primary/20 space-y-1">
                  <p className="text-[11px] font-bold text-primary flex items-center gap-1.5">
                    <Clock size={12} /> Quando farlo:
                  </p>
                  <p className="text-[11px] leading-relaxed">
                    Esegui il test ogni 4-6 settimane o durante la <strong>settimana di scarico</strong> di un blocco. Scegli un percorso pianeggiante, senza incroci o semafori, evitando i giorni successivi a uscite faticose.
                  </p>
                </div>

                <div className="space-y-2 pt-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-main">
                    Protocollo in 4 Passaggi:
                  </p>

                  <div className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 bg-primary/15 text-primary">1</span>
                    <p className="text-[11px] leading-snug">
                      <strong>15 min Riscaldamento lento:</strong> corsa molto blanda per attivare muscoli e respirazione.
                    </p>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 bg-primary/15 text-primary">2</span>
                    <p className="text-[11px] leading-snug">
                      <strong>5 min Andature e Allunghi:</strong> 3-4 allunghi da 60 metri con recupero al passo per preparare la frequenza cardiaca.
                    </p>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 bg-primary/15 text-primary">3</span>
                    <p className="text-[11px] leading-snug">
                      <strong>30 min al Massimo Sforzo Costante:</strong> parti a ritmo sostenibile e costante. <span className="text-primary font-bold">Consiglio Chiave:</span> premi il tasto LAP sul tuo GPS al 10° minuto, per isolare gli ultimi 20 minuti!
                    </p>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 bg-primary/15 text-primary">4</span>
                    <p className="text-[11px] leading-snug">
                      <strong>10 min Defaticamento:</strong> corsa blanda e camminata per favorire il recupero.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ========================================================= */}
      {/* SCHEDA 2: LE 3 SENTINELLE LONGITUDINALI (A - B - C)       */}
      {/* ========================================================= */}
      {activeTab === 'sentinels' && (
        <div className="space-y-4 animate-fadeIn">
          {/* Card Esplicativa Introduttiva */}
          <div 
            className="rounded-[18px] p-4 border"
            style={{ 
              background: 'var(--bg-card)', 
              borderColor: 'var(--border-subtle)' 
            }}
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-primary">
              Cosa sono le Sentinelle?
            </p>
            <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Sono normali uscite del tuo piano in cui verifichi l'evoluzione della forma fisica senza lo stress di un test massimale. Monitorano efficienza, smaltimento del lattato e deriva cardiaca.
            </p>
          </div>

          {/* SENTINELLA A: FONDO LENTO (EFFICIENZA AEROBICA) */}
          <div 
            className="rounded-[20px] p-4.5 border transition-all"
            style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div 
                  className="w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black text-white"
                  style={{ background: 'var(--brand-primary)' }}
                >
                  A
                </div>
                <div>
                  <h3 className="text-xs font-bold" style={{ color: 'var(--text-main)' }}>
                    Sentinella A · Fondo Lento
                  </h3>
                  <p className="text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>
                    Efficienza Aerobica (Corsa Facile)
                  </p>
                </div>
              </div>

              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                {latestA ? `${sentinelAList.length} uscite registrate` : 'In attesa di dati'}
              </span>
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-xl border" style={{ background: 'var(--bg-card-elevated)', borderColor: 'var(--border-subtle)' }}>
                <span className="text-[9px] uppercase font-bold text-muted block">Ritmo Medio</span>
                <span className="font-condensed text-[18px] font-bold text-main mt-0.5 block">
                  {latestA?.pace_str ? `${latestA.pace_str}/km` : '—'}
                </span>
              </div>
              <div className="p-2.5 rounded-xl border" style={{ background: 'var(--bg-card-elevated)', borderColor: 'var(--border-subtle)' }}>
                <span className="text-[9px] uppercase font-bold text-muted block">FC Media</span>
                <span className="font-condensed text-[18px] font-bold text-main mt-0.5 block">
                  {latestA?.avg_hr ? `${latestA.avg_hr} bpm` : '—'}
                </span>
              </div>
            </div>

            <p className="mt-3 text-[11px] leading-relaxed pt-2.5 border-t" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
              <strong>Cosa significa:</strong> Misura il rapporto velocità/battiti a ritmo facile. Se a parità di battiti cardiaci riesci a correre più veloce, la tua cilindrata aerobica di base è aumentata.
            </p>
          </div>

          {/* SENTINELLA B: QUALITÀ & SOGLIA (TOLLERANZA LATTATO) */}
          <div 
            className="rounded-[20px] p-4.5 border transition-all"
            style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div 
                  className="w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black text-white bg-amber-500"
                >
                  B
                </div>
                <div>
                  <h3 className="text-xs font-bold" style={{ color: 'var(--text-main)' }}>
                    Sentinella B · Qualità &amp; Soglia
                  </h3>
                  <p className="text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>
                    Tolleranza &amp; Smaltimento Lattato
                  </p>
                </div>
              </div>

              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                {latestB?.rpe != null ? `RPE ${latestB.rpe}/10` : 'In attesa di dati'}
              </span>
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-xl border" style={{ background: 'var(--bg-card-elevated)', borderColor: 'var(--border-subtle)' }}>
                <span className="text-[9px] uppercase font-bold text-muted block">Passo Rilevato</span>
                <span className="font-condensed text-[18px] font-bold text-main mt-0.5 block">
                  {latestB?.pace_str ? `${latestB.pace_str}/km` : '—'}
                </span>
              </div>
              <div className="p-2.5 rounded-xl border" style={{ background: 'var(--bg-card-elevated)', borderColor: 'var(--border-subtle)' }}>
                <span className="text-[9px] uppercase font-bold text-muted block">FC Media</span>
                <span className="font-condensed text-[18px] font-bold text-main mt-0.5 block">
                  {latestB?.avg_hr ? `${latestB.avg_hr} bpm` : '—'}
                </span>
              </div>
            </div>

            <p className="mt-3 text-[11px] leading-relaxed pt-2.5 border-t" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
              <strong>Cosa significa:</strong> Valuta lo sforzo percepito (RPE) e la velocità con cui i tuoi battiti scendono nei recuperi. Ti dice se il tuo fisico smaltisce rapidamente l'acido lattico.
            </p>
          </div>

          {/* SENTINELLA C: LUNGO AEROBICO (DERIVA CARDIACA / DECOUPLING) */}
          <div 
            className="rounded-[20px] p-4.5 border transition-all"
            style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div 
                  className="w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black text-white bg-purple-600"
                >
                  C
                </div>
                <div>
                  <h3 className="text-xs font-bold" style={{ color: 'var(--text-main)' }}>
                    Sentinella C · Lungo Aerobico
                  </h3>
                  <p className="text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>
                    Tenuta &amp; Deriva Cardiaca (Decoupling)
                  </p>
                </div>
              </div>

              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                {latestC?.drift_pct != null
                  ? `Deriva ${Number(latestC.drift_pct) >= 0 ? '+' : ''}${Number(latestC.drift_pct).toFixed(1)}%`
                  : 'In attesa di dati'}
              </span>
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-xl border" style={{ background: 'var(--bg-card-elevated)', borderColor: 'var(--border-subtle)' }}>
                <span className="text-[9px] uppercase font-bold text-muted block">Distanza Lungo</span>
                <span className="font-condensed text-[18px] font-bold text-main mt-0.5 block">
                  {latestC?.distance_km != null ? `${latestC.distance_km} km` : '—'}
                </span>
              </div>
              <div className="p-2.5 rounded-xl border" style={{ background: 'var(--bg-card-elevated)', borderColor: 'var(--border-subtle)' }}>
                <span className="text-[9px] uppercase font-bold text-muted block">Disaccoppiamento</span>
                <span className="font-condensed text-[18px] font-bold text-main mt-0.5 block">
                  {latestC?.drift_pct != null
                    ? `${Number(latestC.drift_pct) >= 0 ? '+' : ''}${Number(latestC.drift_pct).toFixed(1)}%`
                    : '—'}
                </span>
              </div>
            </div>

            <p className="mt-3 text-[11px] leading-relaxed pt-2.5 border-t" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
              <strong>Cosa significa:</strong> Confronta il rapporto velocità/battiti della prima metà con la seconda metà del lungo. Se la deriva è <strong>sotto il 3.5%</strong>, la tua tenuta è eccellente; sopra il 5% indica fatica cumulativa o idratazione insufficiente.
            </p>
          </div>

          {/* Sparkline Trend Decoupling (solo con dati reali) */}
          <section className="rounded-[20px] p-4.5 border" style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}>
            <div className="flex items-center justify-between mb-2">
              <div>
                <p className="text-[9px] font-bold uppercase tracking-wider text-muted">Evoluzione Storica</p>
                <h3 className="text-xs font-bold text-main">Trend Deriva Cardiaca sul Lungo</h3>
              </div>
              {driftPoints.length >= 2 && (
                <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-500">
                  <TrendingDown size={13} /> {driftPoints.length} uscite
                </span>
              )}
            </div>

            {driftPoints.length >= 2 ? (
              <>
                <Sparkline data={driftPoints.map((p) => p.value)} />
                <div className="mt-3 flex justify-between text-[10px] font-bold border-t pt-2" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                  {driftPoints.slice(-3).map((pt, idx) => (
                    <span key={`${pt.date}-${idx}`}>
                      Uscita {driftPoints.length - Math.min(3, driftPoints.length) + idx + 1}:{' '}
                      <strong className="text-main">{pt.value >= 0 ? '+' : ''}{pt.value.toFixed(1)}%</strong>
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-xs text-muted py-3">
                Nessuna corsa lunga Sentinella C con deriva cardiaca sufficiente per tracciare il trend (servono almeno 2 uscite registrate).
              </p>
            )}
          </section>
        </div>
      )}

      {/* Modale Registrazione Nuovo Test 30' */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div 
            className="w-full max-w-sm rounded-[22px] p-5 shadow-2xl transition-all"
            style={{ background: 'var(--bg-card)', color: 'var(--text-main)' }}
          >
            <div className="flex items-center justify-between pb-3 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
              <div>
                <h3 className="font-condensed text-[20px] font-bold">Registra Test 30'</h3>
                <p className="text-[10px] text-muted">Aggiorna la tua soglia anaerobica</p>
              </div>
              <button 
                onClick={() => setShowModal(false)}
                className="text-xs font-bold px-2 py-1 rounded-lg cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                Annulla
              </button>
            </div>

            <form onSubmit={handleSaveTest} className="mt-4 space-y-3">
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[10px] text-amber-600 dark:text-amber-300 leading-snug">
                <strong>Avviso di prudenza (Test massimale):</strong> esegui il Test 30&apos; solo con idoneità medico-sportiva valida, riposo adeguato e assenza di dolore (S5 = 0) o sintomi cardiovascolari.
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider block mb-1 text-muted">
                  Distanza Percorsa (km)
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={formData.distanceKm}
                  onChange={(e) => setFormData({ ...formData, distanceKm: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl input-theme"
                  placeholder="es. 7.05"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider block mb-1 text-muted">
                    FC Soglia (ultimi 20')
                  </label>
                  <input
                    type="number"
                    required
                    value={formData.avgHr}
                    onChange={(e) => setFormData({ ...formData, avgHr: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl input-theme"
                    placeholder="174"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider block mb-1 text-muted">
                    FC Picco Max (bpm)
                  </label>
                  <input
                    type="number"
                    required
                    value={formData.maxHr}
                    onChange={(e) => setFormData({ ...formData, maxHr: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl input-theme"
                    placeholder="179"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider block mb-1 text-muted">
                  Sforzo Percepito RPE (1-10)
                </label>
                <input
                  type="number"
                  min="1"
                  max="10"
                  value={formData.rpe}
                  onChange={(e) => setFormData({ ...formData, rpe: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl input-theme"
                  placeholder="8"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full mt-4 py-3 rounded-xl font-bold uppercase text-xs btn-primary cursor-pointer active:scale-95 transition"
              >
                {isSubmitting ? 'Salvataggio...' : 'Conferma e Calcola Soglia'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function Sparkline({ data = [] }) {
  const sparklineData = data.length >= 2 ? data : [0, 0];
  const width = 300;
  const height = 75;
  const max = Math.max(6, ...sparklineData);
  const min = Math.min(0, ...sparklineData);
  const span = max - min || 1;
  
  const points = sparklineData.map((value, index) => ({
    x: 4 + (index * (width - 8)) / (sparklineData.length - 1),
    y: height - 8 - ((value - min) / span) * (height - 20),
  }));
  const path = points.map((p, i) => (i === 0 ? `M ${p.x} ${p.y}` : `L ${p.x} ${p.y}`)).join(' ');
  const area = `${path} L ${points[points.length - 1].x} ${height} L ${points[0].x} ${height} Z`;
  const lastPoint = points[points.length - 1];

  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} className="block">
      <defs>
        <linearGradient id="sparkFillAthletic" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--brand-secondary)" stopOpacity="0.25" />
          <stop offset="100%" stopColor="var(--brand-secondary)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#sparkFillAthletic)" />
      <path 
        d={path} 
        fill="none" 
        stroke="var(--brand-secondary)" 
        strokeWidth="2.5" 
        strokeLinecap="round" 
        strokeLinejoin="round" 
      />
      <circle cx={lastPoint.x} cy={lastPoint.y} r="4" fill="var(--brand-secondary)" />
      <circle cx={lastPoint.x} cy={lastPoint.y} r="8" fill="var(--brand-secondary)" fillOpacity="0.2" />
    </svg>
  );
}
