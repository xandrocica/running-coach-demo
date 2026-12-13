import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { 
  ChevronRight, HeartPulse, Link2, LogOut, Moon, Sun, 
  TestTube2, Zap, Settings as SettingsIcon, Check, Edit3, X,
  Target, Flag, BookOpen, HelpCircle, Layers, Bell, Download, Sparkles, ShieldCheck
} from 'lucide-react';
import { supabase, getUserProfile, updateUserProfile, resetDemoDb } from '../../lib/supabase';
import { useTheme } from '../../context/ThemeContext';
import AthleteFAQModal from './AthleteFAQModal';
import PhasesManagerModal from './PhasesManagerModal';
import NotificationsModal from './NotificationsModal';
import PwaInstallGuideModal from './PwaInstallGuideModal';

export default function ProfileView({ onOpenSentinels, onOpenAdvancedSettings, onOpenGoals, onOpenUpgrade }) {
  const { isDark, toggleDarkMode, palette, palettes, setPalette } = useTheme();
  const [profile, setProfile] = useState(null);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [faqModalOpen, setFaqModalOpen] = useState(false);
  const [phasesModalOpen, setPhasesModalOpen] = useState(false);
  const [notificationsModalOpen, setNotificationsModalOpen] = useState(false);
  const [pwaInstallModalOpen, setPwaInstallModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [paymentSuccessBanner, setPaymentSuccessBanner] = useState(false);
  const [saving, setSaving] = useState(false);
  const [openingPortal, setOpeningPortal] = useState(false);

  const handleOpenPortal = async () => {
    setOpeningPortal(true);
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/create-portal-session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Errore apertura portale');
      if (data.url) window.location.href = data.url;
    } catch (err) {
      console.warn('Errore portale Stripe:', err);
      if (onOpenUpgrade) onOpenUpgrade();
    } finally {
      setOpeningPortal(false);
    }
  };

  // Form stato per modifica baselli (nessun dato personale hardcoded di fallback)
  const [formValues, setFormValues] = useState({
    resting_hr: '',
    max_hr: '',
    threshold_pace: '',
    v0_volume: '',
  });
  const [baselineError, setBaselineError] = useState(null);
  const [aiConsentActive, setAiConsentActive] = useState(false);
  const [updatingConsent, setUpdatingConsent] = useState(false);

  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    if (searchParams.get('payment') === 'success') {
      setPaymentSuccessBanner(true);
      window.history.replaceState({}, '', window.location.pathname);
      // Ricarica differita per sincronizzare i dati del webhook Stripe
      setTimeout(async () => {
        try {
          const freshProf = await getUserProfile();
          if (freshProf) setProfile(freshProf);
        } catch (e) {
          console.warn('Errore refresh post-checkout:', e);
        }
      }, 1500);
    }

    async function loadAthleteData() {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const currentUser = session?.user || null;
        setUser(currentUser);

        const prof = await getUserProfile();
        if (prof) {
          setProfile(prof);
          setAiConsentActive(true);
          setFormValues({
            resting_hr: prof.resting_hr != null ? String(prof.resting_hr) : '',
            max_hr: prof.max_hr != null ? String(prof.max_hr) : '',
            threshold_pace: prof.pace_min || '',
            v0_volume: prof.manual_baseline_km != null ? String(prof.manual_baseline_km) : '',
          });
        }
      } catch (err) {
        console.warn('Errore caricamento profilo atleta:', err);
      } finally {
        setLoading(false);
      }
    }
    loadAthleteData();
  }, []);

  const handleToggleAIConsent = async () => {
    setUpdatingConsent(true);
    try {
      setAiConsentActive((prev) => !prev);
    } finally {
      setUpdatingConsent(false);
    }
  };

  const handleSaveBaselines = async (e) => {
    e.preventDefault();
    setBaselineError(null);

    const rhr = Number(formValues.resting_hr);
    const mhr = Number(formValues.max_hr);
    const v0 = Number(formValues.v0_volume);
    const paceStr = String(formValues.threshold_pace || '').trim();

    if (!Number.isFinite(rhr) || rhr < 30 || rhr > 110) {
      setBaselineError('FC a riposo deve essere compresa tra 30 e 110 bpm.');
      return;
    }
    if (!Number.isFinite(mhr) || mhr < 110 || mhr > 230) {
      setBaselineError('FC massima deve essere compresa tra 110 e 230 bpm.');
      return;
    }
    if (rhr >= mhr) {
      setBaselineError('La FC a riposo deve essere inferiore alla FC massima.');
      return;
    }
    if (!Number.isFinite(v0) || v0 < 0 || v0 > 250) {
      setBaselineError('Il volume base V0 deve essere compreso tra 0 e 250 km/sett.');
      return;
    }
    if (paceStr && !/^\d{1,2}[:'.]\d{2}/.test(paceStr)) {
      setBaselineError('Formato passo soglia non valido (es. 4:30 oppure 4\'30").');
      return;
    }

    setSaving(true);
    try {
      await updateUserProfile({
        resting_hr: Math.round(rhr),
        max_hr: Math.round(mhr),
        pace_min: paceStr || null,
        manual_baseline_km: v0,
      });
      setProfile((prev) => ({
        ...prev,
        resting_hr: Math.round(rhr),
        max_hr: Math.round(mhr),
        pace_min: paceStr || null,
        manual_baseline_km: v0,
      }));
      setEditModalOpen(false);
    } catch (err) {
      console.warn('Errore salvataggio baselli:', err);
      setBaselineError('Errore durante il salvataggio dei parametri.');
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await secureSignOut();
    window.location.href = '/';
  };

  // Nome e Iniziali (nessun nome personale hardcoded)
  const emailName = user?.email ? user.email.split('@')[0] : '';
  const fullName = user?.user_metadata?.full_name || emailName || 'Atleta Athena';
  const initials = fullName
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('') || 'AT';

  const baselines = [
    { 
      icon: <HeartPulse size={14} />, 
      label: 'FC Riposo', 
      value: profile?.resting_hr != null ? String(profile.resting_hr) : '—', 
      unit: 'bpm' 
    },
    { 
      icon: <Zap size={14} />, 
      label: 'FC Max', 
      value: profile?.max_hr != null ? String(profile.max_hr) : '—', 
      unit: 'bpm' 
    },
    { 
      icon: <Zap size={14} />, 
      label: 'Passo Soglia', 
      value: profile?.pace_min ? profile.pace_min.replace('/km', '') : '—', 
      unit: '/km' 
    },
    { 
      icon: <HeartPulse size={14} />, 
      label: 'Volume Base V0', 
      value: profile?.manual_baseline_km != null ? String(profile.manual_baseline_km) : '—', 
      unit: 'km/sett' 
    },
  ];

  const services = [
    { 
      name: 'Strava', 
      status: (profile?.strava_athlete_id || user?.user_metadata?.strava_athlete_id) ? 'connected' : 'disconnected',
      detail: profile?.strava_athlete_id ? `ID: ${profile.strava_athlete_id}` : null,
    },
    { 
      name: 'Intervals.icu', 
      status: (profile?.intervals_connected || (profile?.intervals_athlete_id && profile?.intervals_api_key))
        ? 'connected'
        : (profile?.intervals_athlete_id ? 'warning' : 'disconnected'),
      detail: profile?.intervals_athlete_id ? `ID: ${profile.intervals_athlete_id}` : 'Non configurato',
      action: onOpenAdvancedSettings,
    },
    { 
      name: 'Runalyze', 
      status: 'disconnected',
      detail: 'In arrivo',
    },
  ];

  return (
    <div className="px-6 pt-5 pb-16 animate-fadeIn">
      {/* Banner Notifica Successo Pagamento Stripe */}
      {paymentSuccessBanner && (
        <div 
          className="p-3.5 rounded-2xl border flex items-center gap-3 animate-fadeIn mb-4 shadow-sm"
          style={{ 
            background: 'rgba(16, 185, 129, 0.12)', 
            borderColor: 'rgba(16, 185, 129, 0.3)',
            color: '#10B981'
          }}
        >
          <Sparkles size={20} className="shrink-0 text-emerald-400" />
          <div className="flex-1 text-xs">
            <strong className="font-bold text-[13px] block text-emerald-400">Abbonamento Attivato con Successo!</strong>
            <span className="opacity-90 text-[11px]" style={{ color: 'var(--text-main)' }}>
              Il tuo laboratorio è ora completamente sbloccato.
            </span>
          </div>
          <button 
            type="button"
            onClick={() => setPaymentSuccessBanner(false)}
            className="p-1 rounded-lg opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Header Atleta */}
      <header className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div 
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full font-condensed text-[26px] font-bold text-white shadow-md"
            style={{ 
              background: 'linear-gradient(135deg, var(--brand-primary), var(--brand-primary-hover))' 
            }}
          >
            {initials}
          </div>
          <div className="min-w-0">
            <h1 className="truncate font-condensed text-[27px] font-bold leading-none" style={{ color: 'var(--text-primary)' }}>
              {fullName}
            </h1>
            <span 
              className="mt-2 inline-block rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-wide"
              style={{ background: 'var(--bg-card)', color: 'var(--text-secondary)' }}
            >
              Self-Coaching Runner
            </span>
          </div>
        </div>
        {onOpenAdvancedSettings && (
          <button
            type="button"
            onClick={onOpenAdvancedSettings}
            className="p-2.5 rounded-2xl border flex items-center justify-center transition-all cursor-pointer active:scale-95 hover:border-primary/50 shadow-2xs"
            style={{ 
              background: 'var(--bg-card)', 
              borderColor: 'var(--border-subtle)', 
              color: 'var(--text-main)' 
            }}
            title="Impostazioni & Connessioni"
            aria-label="Impostazioni"
          >
            <SettingsIcon size={20} />
          </button>
        )}
      </header>

      {/* 0. Card Stato Abbonamento & Licenza */}
      <section 
        className="mt-6 p-4 rounded-[18px] border flex items-center justify-between" 
        style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-center gap-3">
          <div 
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" 
            style={{ background: 'rgba(139, 92, 246, 0.15)', color: '#8B5CF6' }}
          >
            <Zap size={20} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-condensed font-bold text-sm tracking-tight" style={{ color: 'var(--text-primary)' }}>
                MODALITÀ DEMO
              </span>
            </div>
            <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-tertiary)' }}>
              Accesso completo con dataset simulato in locale
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              resetDemoDb();
              window.location.reload();
            }}
            className="px-3.5 py-1.5 rounded-xl text-xs font-bold transition active:scale-95 cursor-pointer text-white shadow-xs"
            style={{ background: 'var(--brand-primary)' }}
          >
            Reset Demo
          </button>
        </div>
      </section>

      {/* 1. Baselli Fisiologici */}
      <section className="mt-7">
        <div className="flex items-center justify-between mb-3">
          <SectionTitle title="Baselli Fisiologici" />
          <button
            onClick={() => setEditModalOpen(true)}
            className="flex items-center gap-1 text-[11px] font-bold transition active:opacity-70 cursor-pointer"
            style={{ color: 'var(--brand-primary)' }}
          >
            <Edit3 size={12} /> Modifica
          </button>
        </div>
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[18px]" style={{ background: 'var(--border-soft)' }}>
          {baselines.map((metric) => (
            <div key={metric.label} className="p-4" style={{ background: 'var(--bg-card)' }}>
              <div className="flex items-center gap-1.5" style={{ color: 'var(--text-tertiary)' }}>
                {metric.icon}
                <span className="text-[9px] font-bold uppercase tracking-wide">{metric.label}</span>
              </div>
              <div className="mt-2 flex items-baseline gap-1">
                <span className="font-condensed text-[26px] font-bold leading-none" style={{ color: 'var(--text-primary)' }}>
                  {metric.value}
                </span>
                <span className="text-[10px] font-bold" style={{ color: 'var(--text-secondary)' }}>
                  {metric.unit}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 2. Servizi Collegati */}
      <section className="mt-7">
        <div className="flex items-center justify-between mb-2">
          <SectionTitle title="Servizi Collegati" />
          {onOpenAdvancedSettings && (
            <button
              type="button"
              onClick={onOpenAdvancedSettings}
              className="text-[11px] font-bold cursor-pointer transition hover:opacity-80"
              style={{ color: 'var(--brand-primary)' }}
            >
              Gestisci &rarr;
            </button>
          )}
        </div>
        <div className="overflow-hidden rounded-[18px]" style={{ background: 'var(--bg-card)' }}>
          {services.map((service, index) => (
            <div 
              key={service.name} 
              className="flex items-center justify-between px-4 py-3.5"
              style={{ borderBottom: index < services.length - 1 ? '1px solid var(--border-subtle)' : 'none' }}
            >
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ background: 'var(--bg-elevated)' }}>
                  <Link2 size={15} style={{ color: 'var(--text-secondary)' }} />
                </div>
                <div>
                  <span className="text-[13px] font-bold block leading-none" style={{ color: 'var(--text-primary)' }}>
                    {service.name}
                  </span>
                  {service.detail && (
                    <span className="text-[10px] font-mono mt-1 block" style={{ color: 'var(--text-muted)' }}>
                      {service.detail}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {service.status === 'connected' ? (
                  <span className="flex items-center gap-1.5 text-[11px] font-bold" style={{ color: '#22C55E' }}>
                    <span className="h-2 w-2 rounded-full bg-green-500 animate-pulse" /> Collegato
                  </span>
                ) : service.status === 'warning' ? (
                  <span className="flex items-center gap-1.5 text-[11px] font-bold text-amber-500">
                    <span className="h-2 w-2 rounded-full bg-amber-500" /> Incompleto
                  </span>
                ) : (
                  <span className="text-[11px] font-medium" style={{ color: 'var(--text-tertiary)' }}>
                    Non attivo
                  </span>
                )}

                {service.action && (
                  <button 
                    type="button"
                    onClick={service.action}
                    className="ml-2 rounded-lg px-2.5 py-1 text-[10px] font-bold transition active:scale-95 cursor-pointer border"
                    style={{ 
                      background: 'var(--bg-elevated)', 
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)' 
                    }}
                  >
                    Configura
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Aspetto & Preferenze (Tema + Palette) */}
      <section className="mt-7">
        <SectionTitle title="Aspetto & Preferenze" />
        <div className="rounded-[18px] p-4" style={{ background: 'var(--bg-card)' }}>
          {/* Switch Dark / Light */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              {isDark ? (
                <Moon size={16} style={{ color: 'var(--brand-primary)' }} />
              ) : (
                <Sun size={16} style={{ color: 'var(--brand-secondary)' }} />
              )}
              <div>
                <p className="text-[12px] font-bold" style={{ color: 'var(--text-primary)' }}>Tema</p>
                <p className="text-[10px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>
                  {isDark ? 'Dark · Deep Ink' : 'Light · Warm Cement'}
                </p>
              </div>
            </div>
            <button 
              onClick={toggleDarkMode}
              className="relative h-7 w-12 rounded-full transition cursor-pointer"
              style={{ background: isDark ? 'var(--brand-primary)' : 'var(--bg-elevated)' }}
              aria-label="Toggle tema dark/light"
            >
              <span 
                className="absolute top-1 h-5 w-5 rounded-full bg-white transition-all shadow-sm"
                style={{ left: isDark ? '26px' : '4px' }}
              />
            </button>
          </div>

          {/* Scelta Palette Primaria */}
          <div className="mt-4 border-t pt-4" style={{ borderColor: 'var(--border-subtle)' }}>
            <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: 'var(--text-tertiary)' }}>
              Palette Primaria
            </p>
            <div className="mt-3 flex items-center gap-3">
              {Object.values(palettes || {}).map((p) => {
                const isSelected = palette === p.id;
                return (
                  <button
                    key={p.id}
                    onClick={() => setPalette(p.id)}
                    className="flex items-center gap-1.5 rounded-full px-2.5 py-1 transition active:scale-95 cursor-pointer"
                    style={{ 
                      background: isSelected ? 'var(--bg-elevated)' : 'transparent',
                      border: isSelected ? '1px solid var(--border-soft)' : '1px solid transparent'
                    }}
                  >
                    <span 
                      className="h-4 w-4 rounded-full flex items-center justify-center shadow-xs"
                      style={{ background: p.previewColor }}
                    >
                      {isSelected && <Check size={10} className="text-white" />}
                    </span>
                    <span className="text-[10px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      {p.name.replace(' Nike Athletic Red', 'Red').replace(' Electric Cobalt', 'Cobalt').replace(' Sunset Coral', 'Sunset')}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 4. Link a Gare & Obiettivi */}
      {onOpenGoals && (
        <section className="mt-7">
          <button 
            onClick={onOpenGoals}
            className="flex w-full items-center gap-3.5 rounded-[18px] p-4 text-left transition hover:opacity-95 active:scale-[0.99] cursor-pointer shadow-xs"
            style={{ background: 'var(--bg-card)' }}
          >
            <div 
              className="flex h-10 w-10 items-center justify-center rounded-xl"
              style={{ 
                background: 'var(--brand-primary-subtle)', 
                color: 'var(--brand-primary)' 
              }}
            >
              <Target size={18} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-bold" style={{ color: 'var(--text-primary)' }}>
                Gare &amp; Obiettivi
              </p>
              <p className="mt-0.5 text-[10px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>
                Gara target, tempi obiettivo e gare intermedie
              </p>
            </div>
            <ChevronRight size={17} style={{ color: 'var(--text-tertiary)' }} />
          </button>
        </section>
      )}

      {/* 5. Link a Test Sentinella (Visibile solo se abilitato / SuperAdmin) */}
      {onOpenSentinels && (
        <section className="mt-3">
          <button 
            onClick={onOpenSentinels}
            className="flex w-full items-center gap-3 rounded-[18px] p-4 text-left transition hover:opacity-95 active:scale-[0.99] cursor-pointer"
            style={{ background: 'var(--bg-card)' }}
          >
            <div 
              className="flex h-9 w-9 items-center justify-center rounded-lg"
              style={{ 
                background: 'var(--brand-primary-subtle)', 
                color: 'var(--brand-primary)' 
              }}
            >
              <TestTube2 size={17} />
            </div>
            <div className="flex-1">
              <p className="text-[13px] font-bold" style={{ color: 'var(--text-primary)' }}>
                Bio-Lab & Test Sentinella
              </p>
              <p className="mt-0.5 text-[10px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>
                Laboratorio SuperAdmin e metriche di soglia
              </p>
            </div>
            <ChevronRight size={17} style={{ color: 'var(--text-tertiary)' }} />
          </button>
        </section>
      )}

      {/* 6. Fasi di Periodizzazione (Macrociclo & Regole) */}
      <section className="mt-3">
        <button 
          onClick={() => setPhasesModalOpen(true)}
          className="flex w-full items-center gap-3 rounded-[18px] p-4 text-left transition hover:opacity-95 active:scale-[0.99] cursor-pointer"
          style={{ background: 'var(--bg-card)' }}
        >
          <div 
            className="flex h-9 w-9 items-center justify-center rounded-lg"
            style={{ 
              background: 'var(--brand-primary-subtle)', 
              color: 'var(--brand-primary)' 
            }}
          >
            <Layers size={17} />
          </div>
          <div className="flex-1">
            <p className="text-[13px] font-bold" style={{ color: 'var(--text-primary)' }}>
              Fasi di Periodizzazione
            </p>
            <p className="mt-0.5 text-[10px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>
              Timeline macrociclo, date e modalità regole (Solo Riduzioni vs Complete)
            </p>
          </div>
          <ChevronRight size={17} style={{ color: 'var(--text-tertiary)' }} />
        </button>
      </section>

      {/* 7. Guida & FAQ Athena Coach */}
      <section className="mt-3">
        <button 
          onClick={() => setFaqModalOpen(true)}
          className="flex w-full items-center gap-3 rounded-[18px] p-4 text-left transition hover:opacity-95 active:scale-[0.99] cursor-pointer"
          style={{ background: 'var(--bg-card)' }}
        >
          <div 
            className="flex h-9 w-9 items-center justify-center rounded-lg"
            style={{ 
              background: 'rgba(59, 130, 246, 0.15)', 
              color: '#3B82F6' 
            }}
          >
            <BookOpen size={17} />
          </div>
          <div className="flex-1">
            <p className="text-[13px] font-bold" style={{ color: 'var(--text-primary)' }}>
              Guida &amp; FAQ
            </p>
            <p className="mt-0.5 text-[10px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>
              Come usare l'app, semaforo, lettura dati e test
            </p>
          </div>
          <ChevronRight size={17} style={{ color: 'var(--text-tertiary)' }} />
        </button>
      </section>

      {/* 8. Notifiche & Rituali PWA */}
      <section className="mt-3">
        <button 
          onClick={() => setNotificationsModalOpen(true)}
          className="flex w-full items-center gap-3 rounded-[18px] p-4 text-left transition hover:opacity-95 active:scale-[0.99] cursor-pointer"
          style={{ background: 'var(--bg-card)' }}
        >
          <div 
            className="flex h-9 w-9 items-center justify-center rounded-lg"
            style={{ 
              background: 'rgba(245, 158, 11, 0.15)', 
              color: '#F59E0B' 
            }}
          >
            <Bell size={17} />
          </div>
          <div className="flex-1">
            <p className="text-[13px] font-bold" style={{ color: 'var(--text-primary)' }}>
              Notifiche &amp; Rituali PWA
            </p>
            <p className="mt-0.5 text-[10px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>
              Promemoria check-in mattutino (07:30) e review domenicale (19:30)
            </p>
          </div>
          <ChevronRight size={17} style={{ color: 'var(--text-tertiary)' }} />
        </button>

        {/* Guida Installazione PWA a 2 Step */}
        <button 
          onClick={() => setPwaInstallModalOpen(true)}
          className="mt-2.5 flex w-full items-center gap-3 rounded-[18px] p-4 text-left transition hover:opacity-95 active:scale-[0.99] cursor-pointer"
          style={{ background: 'var(--bg-card)' }}
        >
          <div 
            className="flex h-9 w-9 items-center justify-center rounded-lg"
            style={{ 
              background: 'rgba(16, 185, 129, 0.15)', 
              color: '#10B981' 
            }}
          >
            <Download size={17} />
          </div>
          <div className="flex-1">
            <p className="text-[13px] font-bold" style={{ color: 'var(--text-primary)' }}>
              Installa Athena su Schermata Home
            </p>
            <p className="mt-0.5 text-[10px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>
              Guida 2-step per iPhone (iOS) e Android per un'esperienza nativa a tutto schermo
            </p>
          </div>
          <ChevronRight size={17} style={{ color: 'var(--text-tertiary)' }} />
        </button>
      </section>

      {/* 5. Impostazioni Avanzate Regole & Protocollo (opzionale per chi vuole personalizzare i rule sets) */}
      {onOpenAdvancedSettings && (
        <section className="mt-3">
          <button 
            onClick={onOpenAdvancedSettings}
            className="flex w-full items-center gap-3 rounded-[18px] p-4 text-left transition hover:opacity-95 active:scale-[0.99] cursor-pointer"
            style={{ background: 'var(--bg-card)' }}
          >
            <div 
              className="flex h-9 w-9 items-center justify-center rounded-lg"
              style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
            >
              <SettingsIcon size={17} />
            </div>
            <div className="flex-1">
              <p className="text-[13px] font-bold" style={{ color: 'var(--text-primary)' }}>
                Configurazioni Avanzate
              </p>
              <p className="mt-0.5 text-[10px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>
                Regole motore, API token e soglie personalizzate
              </p>
            </div>
            <ChevronRight size={17} style={{ color: 'var(--text-tertiary)' }} />
          </button>
        </section>
      )}

      {/* 5b. Privacy, Consensi GDPR (Art. 7 & 9) e Documenti Legali */}
      <section className="mt-4 rounded-[18px] p-4 space-y-3 border" style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}>
        <div className="flex items-center gap-2">
          <ShieldCheck size={16} className="text-primary" />
          <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
            Privacy &amp; Consensi GDPR
          </h3>
        </div>

        <div className="flex items-center justify-between gap-3 p-3 rounded-xl" style={{ background: 'var(--bg-elevated)' }}>
          <div className="space-y-0.5">
            <p className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
              Consenso Coach AI (Google Gemini)
            </p>
            <p className="text-[10px] leading-snug" style={{ color: 'var(--text-tertiary)' }}>
              Invio pseudonimizzato (senza nome/email) dei dati di allenamento al provider AI solo su tua richiesta. Revocabile in ogni momento.
            </p>
          </div>
          <button
            type="button"
            disabled={updatingConsent}
            onClick={handleToggleAIConsent}
            className={`px-3 min-h-[36px] rounded-xl text-[11px] font-bold shrink-0 cursor-pointer transition active:scale-95 ${
              aiConsentActive
                ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                : 'bg-primary/15 text-primary border border-primary/30'
            }`}
          >
            {updatingConsent ? '...' : aiConsentActive ? 'Attivo (Revoca)' : 'Attiva'}
          </button>
        </div>

        <div className="flex items-center gap-4 text-[11px] font-semibold pt-1">
          <Link to="/privacy" className="text-primary hover:underline">Privacy Policy</Link>
          <span className="text-muted">·</span>
          <Link to="/terms" className="text-primary hover:underline">Termini &amp; Manleva Medica</Link>
        </div>
      </section>

      {/* 6. Pulsante Logout: stile outline che eredita il colore del tema */}
      <section className="mt-7 mb-2 space-y-2.5">
        <button 
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-2 rounded-[16px] py-3.5 text-[12px] font-bold uppercase tracking-wide transition active:scale-[0.98] cursor-pointer btn-outline-primary"
        >
          <LogOut size={15} /> Logout
        </button>

        {/* Pulsante Eliminazione Account GDPR */}
        <button
          onClick={() => setDeleteModalOpen(true)}
          className="flex w-full items-center justify-center gap-2 rounded-[14px] py-2.5 text-[11px] font-semibold transition active:scale-[0.98] cursor-pointer hover:bg-red-500/10 text-red-500/80 hover:text-red-500"
        >
          Elimina Account &amp; Dati Personali (GDPR Art. 17)
        </button>
      </section>

      {/* Modale Modifica Baselli Fisiologici */}
      {editModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div 
            className="w-full max-w-sm rounded-[22px] p-5 shadow-2xl transition-all"
            style={{ background: 'var(--bg-card)', color: 'var(--text-primary)' }}
          >
            <div className="flex items-center justify-between pb-3 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
              <h3 className="font-condensed text-[20px] font-bold">Modifica Baselli</h3>
              <button 
                onClick={() => setEditModalOpen(false)}
                className="text-xs font-bold px-2 py-1 rounded-lg cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveBaselines} className="mt-4 space-y-3">
              {baselineError && (
                <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-[11px] font-medium text-red-500">
                  {baselineError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider block mb-1" style={{ color: 'var(--text-secondary)' }}>
                    FC Riposo (30–110)
                  </label>
                  <input
                    type="number"
                    min={30}
                    max={110}
                    required
                    value={formValues.resting_hr}
                    onChange={(e) => setFormValues({ ...formValues, resting_hr: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl input-theme"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider block mb-1" style={{ color: 'var(--text-secondary)' }}>
                    FC Max (110–230)
                  </label>
                  <input
                    type="number"
                    min={110}
                    max={230}
                    required
                    value={formValues.max_hr}
                    onChange={(e) => setFormValues({ ...formValues, max_hr: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl input-theme"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider block mb-1" style={{ color: 'var(--text-secondary)' }}>
                    Passo Soglia
                  </label>
                  <input
                    type="text"
                    required
                    value={formValues.threshold_pace}
                    onChange={(e) => setFormValues({ ...formValues, threshold_pace: e.target.value })}
                    placeholder="4:30"
                    className="w-full px-3 py-2 text-sm rounded-xl input-theme"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider block mb-1" style={{ color: 'var(--text-secondary)' }}>
                    Volume V0 (0–250 km)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={250}
                    step="0.5"
                    required
                    value={formValues.v0_volume}
                    onChange={(e) => setFormValues({ ...formValues, v0_volume: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl input-theme"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full mt-4 py-3 rounded-xl font-bold uppercase text-xs btn-athletic cursor-pointer"
              >
                {saving ? 'Salvataggio...' : 'Salva Modifiche'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modale Guida & FAQ Athena */}
      {faqModalOpen && (
        <AthleteFAQModal onClose={() => setFaqModalOpen(false)} />
      )}

      {/* Modale Fasi di Periodizzazione */}
      {phasesModalOpen && (
        <PhasesManagerModal onClose={() => setPhasesModalOpen(false)} />
      )}

      {/* Modale Notifiche & Rituali PWA */}
      <NotificationsModal 
        isOpen={notificationsModalOpen} 
        onClose={() => setNotificationsModalOpen(false)} 
      />

      {/* Modale Guida Installazione PWA a 2 Step */}
      <PwaInstallGuideModal
        isOpen={pwaInstallModalOpen}
        onClose={() => setPwaInstallModalOpen(false)}
      />

      <div className="h-5" />
    </div>
  );
}

function SectionTitle({ title }) {
  return (
    <h2 className="font-condensed text-[21px] font-bold" style={{ color: 'var(--text-primary)' }}>
      {title}
    </h2>
  );
}
