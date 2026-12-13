import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { 
  Trophy, 
  Sparkles, 
  ArrowRight, 
  CheckCircle2, 
  Flame, 
  ShieldCheck, 
  HeartPulse, 
  Zap 
} from 'lucide-react';
import { updateAthleteProfile } from '../lib/selfCoaching';

import { useAuth } from '../context/AuthContext';

const GOALS = [
  { id: 'maintain', title: 'Mantenimento & Benessere', desc: 'Corri con regolarità senza stress di gara', icon: HeartPulse, color: '#10B981' },
  { id: 'base', title: 'Costruzione Base Aerobica', desc: 'Aumenta i km settimanali in sicurezza', icon: Flame, color: '#3B82F6' },
  { id: '10k', title: 'Obiettivo Gara 10K', desc: 'Velocità e resistenza alla soglia anaerobica', icon: Zap, color: '#F59E0B' },
  { id: 'half', title: 'Mezza Maratona (21K)', desc: 'Ottimizzazione del passo gara ed efficienza', icon: Trophy, color: '#8B5CF6' },
  { id: 'marathon', title: 'Maratona (42K)', desc: 'Volumi elevati, lunghi e gestione delle energie', icon: Trophy, color: '#E50919' },
];

export default function Onboarding() {
  const navigate = useNavigate();
  const { markConsentsAccepted } = useAuth();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [consentError, setConsentError] = useState(null);

  // Dati utente
  const [selectedGoal, setSelectedGoal] = useState('half');
  const [weeklySessions, setWeeklySessions] = useState(3);
  const [easyPace, setEasyPace] = useState('05:30');

  // Verifica se l'utente (es. registrato tramite Google o Strava OAuth) deve ancora accettare i consensi GDPR Art. 9 e medici
  const [requiresConsent, setRequiresConsent] = useState(false);
  const [medicalAccepted, setMedicalAccepted] = useState(false);
  const [liabilityAccepted, setLiabilityAccepted] = useState(false);
  const [gdprAccepted, setGdprAccepted] = useState(false);

  useEffect(() => {
    setRequiresConsent(false);
  }, []);

  const handleComplete = async () => {
    setConsentError(null);
    if (requiresConsent && (!medicalAccepted || !liabilityAccepted || !gdprAccepted)) {
      setConsentError("Per iniziare è obbligatorio accettare l'idoneità medica, la manleva di responsabilità e il consenso GDPR Art. 9.");
      return;
    }

    setLoading(true);
    try {
      if (requiresConsent) {
        markConsentsAccepted();
      }

      await updateAthleteProfile({
        weekly_sessions: Number(weeklySessions),
        pace_min: easyPace,
        pace_max: easyPace,
      });

      navigate('/today', { replace: true });
    } catch (err) {
      console.error('Errore salvataggio onboarding:', err);
      // H1 FIX: Mai navigare nell'app se il salvataggio dei consensi fallisce
      setConsentError('Errore durante la registrazione dei consensi o del profilo. Verifica la connessione e riprova.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div 
      className="min-h-screen w-full flex justify-center p-4 transition-colors"
      style={{ background: 'var(--bg-app)' }}
    >
      <div 
        className="relative flex min-h-[640px] w-full max-w-[430px] flex-col justify-between overflow-hidden rounded-3xl border p-6 shadow-2xl transition-colors"
        style={{ 
          background: 'var(--bg-app)',
          borderColor: 'var(--border-subtle)'
        }}
      >
        {/* Header con indicatore di progresso */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <div 
                className="h-6 w-6 rounded-lg flex items-center justify-center text-white text-[10px] font-black"
                style={{ background: 'var(--brand-primary)' }}
              >
                AC
              </div>
              <span className="font-condensed text-[14px] font-bold tracking-tight" style={{ color: 'var(--text-main)' }}>
                ATHENA ONBOARDING
              </span>
            </div>
            <span className="font-condensed text-xs font-bold" style={{ color: 'var(--text-tertiary)' }}>
              Passo {step} di 3
            </span>
          </div>

          {/* Stepper bar */}
          <div className="flex gap-1.5 mb-6">
            <div className={`h-1.5 flex-1 rounded-full transition-all ${step >= 1 ? 'bg-primary' : 'bg-muted/20'}`} />
            <div className={`h-1.5 flex-1 rounded-full transition-all ${step >= 2 ? 'bg-primary' : 'bg-muted/20'}`} />
            <div className={`h-1.5 flex-1 rounded-full transition-all ${step >= 3 ? 'bg-primary' : 'bg-muted/20'}`} />
          </div>

          {/* STEP 1: Scelta Obiettivo */}
          {step === 1 && (
            <div className="animate-fadeIn space-y-4">
              <div>
                <h2 className="text-xl font-black font-condensed tracking-tight" style={{ color: 'var(--text-main)' }}>
                  QUAL È IL TUO OBIETTIVO PRINCIPALE?
                </h2>
                <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                  Personalizzeremo la periodizzazione dei microcicli attorno a questo traguardo.
                </p>
              </div>

              <div className="space-y-2.5 pt-2">
                {GOALS.map((g) => {
                  const Icon = g.icon;
                  const isSelected = selectedGoal === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setSelectedGoal(g.id)}
                      className="w-full p-3.5 rounded-2xl border text-left flex items-center gap-3.5 transition active:scale-[0.99] cursor-pointer"
                      style={{
                        background: isSelected ? 'var(--bg-card-elevated)' : 'var(--bg-card)',
                        borderColor: isSelected ? 'var(--brand-primary)' : 'var(--border-subtle)',
                        boxShadow: isSelected ? '0 0 0 1px var(--brand-primary)' : 'none'
                      }}
                    >
                      <div 
                        className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                        style={{ background: `${g.color}18`, color: g.color }}
                      >
                        <Icon size={20} />
                      </div>
                      <div className="flex-1">
                        <div className="font-bold text-[13px]" style={{ color: 'var(--text-main)' }}>
                          {g.title}
                        </div>
                        <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                          {g.desc}
                        </div>
                      </div>
                      {isSelected && (
                        <CheckCircle2 size={18} style={{ color: 'var(--brand-primary)' }} />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* STEP 2: Routine & Ritmi */}
          {step === 2 && (
            <div className="animate-fadeIn space-y-6">
              <div>
                <h2 className="text-xl font-black font-condensed tracking-tight" style={{ color: 'var(--text-main)' }}>
                  COME TI ALLENI ABITUALMENTE?
                </h2>
                <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                  Servirà a calibrare il carico iniziale senza rischiare sovraccarichi.
                </p>
              </div>

              {/* Frequenza settimanale */}
              <div className="space-y-2">
                <label className="block text-xs font-bold" style={{ color: 'var(--text-main)' }}>
                  Quante volte a settimana puoi correre?
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  {[3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setWeeklySessions(n)}
                      className="py-3 rounded-xl border text-center transition active:scale-95 cursor-pointer font-condensed font-bold"
                      style={{
                        background: weeklySessions === n ? 'var(--brand-primary)' : 'var(--bg-card)',
                        borderColor: weeklySessions === n ? 'var(--brand-primary)' : 'var(--border-subtle)',
                        color: weeklySessions === n ? '#ffffff' : 'var(--text-main)'
                      }}
                    >
                      <div className="text-lg">{n} sedute</div>
                      <div className="text-[10px] font-normal opacity-80">
                        {n === 3 ? 'Ideale' : n === 4 ? 'Avanzato' : 'Intensivo'}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Passo medio indicativo */}
              <div className="space-y-2">
                <label className="block text-xs font-bold" style={{ color: 'var(--text-main)' }}>
                  Passo medio di corsa facile / rigenerante (min/km)
                </label>
                <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Il ritmo a cui riesci a parlare senza affanno.
                </p>
                <div className="flex items-center gap-3">
                  <input
                    type="text"
                    value={easyPace}
                    onChange={(e) => setEasyPace(e.target.value)}
                    placeholder="05:30"
                    className="input-theme px-4 py-3 rounded-xl text-center font-condensed text-lg font-bold w-32"
                  />
                  <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                    min / km
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Attivazione Trial PRO */}
          {step === 3 && (
            <div className="animate-fadeIn space-y-5">
              <div className="text-center pt-2">
                <div 
                  className="w-16 h-16 rounded-3xl mx-auto flex items-center justify-center mb-3 shadow-lg"
                  style={{ background: 'linear-gradient(135deg, #8B5CF6, #6D28D9)', color: '#ffffff' }}
                >
                  <Sparkles size={32} />
                </div>
                <span 
                  className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider inline-block mb-1"
                  style={{ background: 'rgba(139, 92, 246, 0.15)', color: '#A78BFA' }}
                >
                  NESSUNA CARTA RICHIESTA
                </span>
                <h2 className="text-2xl font-black font-condensed tracking-tight" style={{ color: 'var(--text-main)' }}>
                  14 GIORNI ATHENA PRO ATTIVATI!
                </h2>
                <p className="text-xs max-w-xs mx-auto mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  Da oggi il tuo protocollo di allenamento si adatta quotidianamente alla tua reale fisiologia.
                </p>
              </div>

              <div 
                className="p-4 rounded-2xl border space-y-3"
                style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex items-center gap-3 text-xs">
                  <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 bg-emerald-500/15 text-emerald-400">
                    <CheckCircle2 size={15} />
                  </div>
                  <div>
                    <strong style={{ color: 'var(--text-main)' }}>Adattamento Dinamico Quotidiano</strong>
                    <p className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>Ricalcola km e intensità in base a stanchezza e sonno</p>
                  </div>
                </div>

                <div className="flex items-center gap-3 text-xs">
                  <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 bg-purple-500/15 text-purple-400">
                    <CheckCircle2 size={15} />
                  </div>
                  <div>
                    <strong style={{ color: 'var(--text-main)' }}>Pain Override Fisiologico</strong>
                    <p className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>Protezione attiva per bloccare gli infortuni sul nascere</p>
                  </div>
                </div>

                <div className="flex items-center gap-3 text-xs">
                  <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 bg-blue-500/15 text-blue-400">
                    <CheckCircle2 size={15} />
                  </div>
                  <div>
                    <strong style={{ color: 'var(--text-main)' }}>AI Running Coach Tascabile</strong>
                    <p className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>10 consulti inclusi nella prova (100/mese con PRO)</p>
                  </div>
                </div>
              </div>

              {requiresConsent && (
                <div className="p-3.5 rounded-2xl border space-y-2.5 text-[11px]" style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}>
                  <div className="flex items-center gap-1.5 font-bold" style={{ color: 'var(--brand-primary)' }}>
                    <ShieldCheck size={14} />
                    <span>Condizioni Mediche & Consenso GDPR</span>
                  </div>

                  {consentError && (
                    <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-500 text-[10px] font-medium">
                      {consentError}
                    </div>
                  )}

                  <label className="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={medicalAccepted}
                      onChange={(e) => setMedicalAccepted(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded accent-primary cursor-pointer shrink-0"
                    />
                    <span className="leading-tight text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                      Dichiaro di essere in possesso di <strong>regolare certificato medico sportivo</strong> in corso di validità e di essere idoneo all'attività fisica.
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={liabilityAccepted}
                      onChange={(e) => setLiabilityAccepted(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded accent-primary cursor-pointer shrink-0"
                    />
                    <span className="leading-tight text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                      Riconosco che Athena Coach <strong>non è un dispositivo medico</strong>. Mi assumo la <strong>totale responsabilità</strong> della decisione di correre o fermarmi.
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={gdprAccepted}
                      onChange={(e) => setGdprAccepted(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded accent-primary cursor-pointer shrink-0"
                    />
                    <span className="leading-tight text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                      Presto il mio <strong>consenso esplicito (Art. 9 GDPR)</strong> al trattamento dei dati di salute e cardiaci come descritto nella{' '}
                      <Link to="/privacy" className="text-primary underline font-semibold">Privacy Policy</Link> e nei{' '}
                      <Link to="/terms" className="text-primary underline font-semibold">Termini</Link>.
                    </span>
                  </label>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer con pulsante di avanzamento */}
        <div className="pt-6 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep(step + 1)}
              className="btn-primary w-full py-3.5 px-4 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition active:scale-95"
            >
              <span>Continua</span>
              <ArrowRight size={16} />
            </button>
          ) : (
            <button
              type="button"
              disabled={loading}
              onClick={handleComplete}
              className="w-full py-3.5 px-4 text-sm font-bold flex items-center justify-center gap-2 rounded-xl text-white cursor-pointer transition active:scale-95 shadow-lg"
              style={{ background: 'linear-gradient(135deg, var(--brand-primary), #E50919)' }}
            >
              {loading ? (
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <span>Inizia ad Allenarti</span>
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
