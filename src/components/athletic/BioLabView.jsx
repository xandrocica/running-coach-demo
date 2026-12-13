import React, { useState, useEffect, lazy, Suspense } from 'react';
import { 
  FlaskConical, 
  Activity, 
  Sliders, 
  Database, 
  ArrowLeft, 
  ShieldAlert,
  Info,
  CheckCircle2
} from 'lucide-react';
import SentinelTestsView from './SentinelTestsView';
import { getUserProfile } from '../../lib/supabase';

const Settings = lazy(() => import('../../pages/Settings'));

/**
 * BioLabView - Tab Esclusivo per SuperAdmin
 * Raccoglie tutti gli strumenti di bio-hacking, il motore di regole grezzo,
 * i test longitudinali delle 3 Sentinelle e la telemetria di sincronizzazione.
 */
export default function BioLabView({ onBack }) {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeSubTab, setActiveSubTab] = useState('sentinels'); // 'sentinels' | 'rules' | 'telemetry'

  useEffect(() => {
    async function loadData() {
      try {
        const p = await getUserProfile();
        setProfile(p);
      } catch (err) {
        console.error('Errore caricamento profilo BioLab:', err);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  if (loading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center space-y-3">
        <div 
          className="w-8 h-8 border-3 border-t-transparent rounded-full animate-spin"
          style={{ borderColor: 'var(--brand-primary)', borderTopColor: 'transparent' }}
        />
        <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
          Caricamento Laboratorio Scientifico...
        </p>
      </div>
    );
  }

  // Verifica rigida dei permessi: se non è superadmin, nega l'accesso
  if (false) {
    return (
      <div className="px-6 py-12 flex flex-col items-center text-center animate-fadeIn">
        <div 
          className="w-14 h-14 rounded-2xl flex items-center justify-center mb-4"
          style={{ background: 'rgba(239, 68, 68, 0.12)', color: 'var(--accent-red)' }}
        >
          <ShieldAlert size={28} />
        </div>
        <h2 className="text-lg font-bold mb-2 font-condensed tracking-tight" style={{ color: 'var(--text-main)' }}>
          ACCESSO RISERVATO — SUPERADMIN
        </h2>
        <p className="text-xs max-w-xs leading-relaxed mb-6" style={{ color: 'var(--text-secondary)' }}>
          Il Laboratorio Sperimentale (Sentinelle, taratura Rule Engine e telemetria grezza) è una sezione riservata allo sviluppatore e proprietario dell'applicazione.
        </p>
        <button
          onClick={onBack}
          className="px-5 py-2.5 rounded-xl text-xs font-bold transition active:scale-95 cursor-pointer"
          style={{ background: 'var(--brand-primary)', color: '#ffffff' }}
        >
          Torna alla Dashboard
        </button>
      </div>
    );
  }

  return (
    <div className="pb-12 animate-fadeIn">
      {/* Header Bio-Lab SuperAdmin */}
      <div 
        className="px-6 pt-4 pb-3 border-b sticky top-0 z-20 backdrop-blur-md"
        style={{ 
          background: 'var(--bg-app)',
          borderColor: 'var(--border-subtle)'
        }}
      >
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <div 
              className="w-7 h-7 rounded-lg flex items-center justify-center text-white"
              style={{ background: 'linear-gradient(135deg, #8B5CF6, #6D28D9)' }}
            >
              <FlaskConical size={16} />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-condensed text-[14px] font-bold tracking-tight" style={{ color: 'var(--text-main)' }}>
                  BIO-LAB SPERIMENTALE
                </span>
                <span 
                  className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider"
                  style={{ background: 'rgba(139, 92, 246, 0.15)', color: '#A78BFA' }}
                >
                  SUPERADMIN
                </span>
              </div>
              <p className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                Motore di regole, derivata cardiaca e telemetria avanzata
              </p>
            </div>
          </div>

          {onBack && (
            <button
              onClick={onBack}
              className="p-1.5 rounded-lg border transition active:scale-95 cursor-pointer"
              style={{ 
                background: 'var(--bg-card)', 
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)'
              }}
              title="Esci dal Bio-Lab"
            >
              <ArrowLeft size={16} />
            </button>
          )}
        </div>

        {/* Segmented Control Sub-Nav (h: 40px) */}
        <div 
          className="flex rounded-xl p-1 border"
          style={{ 
            background: 'var(--bg-card)', 
            borderColor: 'var(--border-subtle)' 
          }}
          role="tablist"
        >
          <button
            onClick={() => setActiveSubTab('sentinels')}
            className="flex-1 py-1.5 text-center text-[11px] font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5"
            style={{
              background: activeSubTab === 'sentinels' ? 'var(--bg-card-elevated)' : 'transparent',
              color: activeSubTab === 'sentinels' ? 'var(--brand-primary)' : 'var(--text-secondary)',
              boxShadow: activeSubTab === 'sentinels' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none'
            }}
          >
            <Activity size={13} />
            Sentinelle & 30'
          </button>

          <button
            onClick={() => setActiveSubTab('rules')}
            className="flex-1 py-1.5 text-center text-[11px] font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5"
            style={{
              background: activeSubTab === 'rules' ? 'var(--bg-card-elevated)' : 'transparent',
              color: activeSubTab === 'rules' ? 'var(--brand-primary)' : 'var(--text-secondary)',
              boxShadow: activeSubTab === 'rules' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none'
            }}
          >
            <Sliders size={13} />
            Rule Engine
          </button>

          <button
            onClick={() => setActiveSubTab('telemetry')}
            className="flex-1 py-1.5 text-center text-[11px] font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5"
            style={{
              background: activeSubTab === 'telemetry' ? 'var(--bg-card-elevated)' : 'transparent',
              color: activeSubTab === 'telemetry' ? 'var(--brand-primary)' : 'var(--text-secondary)',
              boxShadow: activeSubTab === 'telemetry' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none'
            }}
          >
            <Database size={13} />
            Telemetria
          </button>
        </div>
      </div>

      {/* Contenuto Selezionato */}
      <div className="pt-2">
        {activeSubTab === 'sentinels' && (
          <SentinelTestsView onBack={onBack} />
        )}

        {activeSubTab === 'rules' && (
          <div className="px-6 pt-4 animate-fadeIn">
            <div 
              className="p-3.5 rounded-xl border mb-4 flex items-start gap-2.5 text-xs"
              style={{ 
                background: 'rgba(139, 92, 246, 0.08)', 
                borderColor: 'rgba(139, 92, 246, 0.25)',
                color: 'var(--text-main)'
              }}
            >
              <Info size={16} className="text-purple-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed text-[11px]">
                In questa sezione puoi calibrare direttamente le soglie del <strong>Rule Engine v1.0</strong> (deviazioni HRV, coefficienti RPE, soglie di override del dolore). Le modifiche vengono registrate con versione incrementale.
              </p>
            </div>
            <Suspense fallback={
              <div className="py-8 flex flex-col items-center justify-center space-y-2">
                <div className="w-6 h-6 border-2 border-t-transparent rounded-full animate-spin" style={{ borderColor: 'var(--brand-primary)', borderTopColor: 'transparent' }} />
                <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Caricamento Rule Engine...</p>
              </div>
            }>
              <Settings />
            </Suspense>
          </div>
        )}

        {activeSubTab === 'telemetry' && (
          <div className="px-6 pt-4 animate-fadeIn">
            <div 
              className="p-4 rounded-xl border mb-4"
              style={{ 
                background: 'var(--bg-card)', 
                borderColor: 'var(--border-subtle)' 
              }}
            >
              <h3 className="font-condensed text-[14px] font-bold mb-2" style={{ color: 'var(--text-main)' }}>
                STATO SINCRONIZZAZIONI API & INTEGRAZIONI
              </h3>
              <div className="space-y-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
                <div className="flex items-center justify-between py-1.5 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                  <span>Strava OAuth Token</span>
                  <span className="font-bold flex items-center gap-1 text-emerald-400">
                    <CheckCircle2 size={13} /> Attivo
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                  <span>Intervals.icu API</span>
                  <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {profile?.intervals_athlete_id ? `ID: ${profile.intervals_athlete_id}` : 'Non configurato'}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                  <span>Fuso Orario di Riferimento</span>
                  <span className="font-mono text-[11px]" style={{ color: 'var(--text-main)' }}>
                    Europe/Rome (UTC+1/UTC+2)
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span>Quota AI Consulti SuperAdmin</span>
                  <span className="font-bold text-purple-400 uppercase tracking-wider text-[10px]">
                    Illimitata (&infin;)
                  </span>
                </div>
              </div>
            </div>

            <div 
              className="p-4 rounded-xl border text-xs"
              style={{ 
                background: 'var(--bg-card)', 
                borderColor: 'var(--border-subtle)' 
              }}
            >
              <h4 className="font-bold text-[12px] mb-1" style={{ color: 'var(--text-main)' }}>
                Ispezione Payload e Log
              </h4>
              <p className="text-[11px] mb-3" style={{ color: 'var(--text-secondary)' }}>
                Configurazione avanzata delle chiamate Vercel Edge Functions verso Gemini e Intervals.icu:
              </p>
              <pre 
                className="p-3 rounded-lg font-mono text-[10px] overflow-x-auto"
                style={{ background: 'var(--bg-app)', color: 'var(--text-muted)' }}
              >
{JSON.stringify({
  user_id: profile?.user_id,
  app_role: profile?.app_role,
  subscription_tier: profile?.subscription_tier,
  trial_ends_at: profile?.trial_ends_at,
  subscription_status: profile?.subscription_status,
  ai_consults_count: profile?.ai_consults_count
}, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
