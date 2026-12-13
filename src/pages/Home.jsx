import React, { useState, useEffect, Suspense, lazy } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { House, CalendarDays, Activity, BarChart3, CircleUserRound, FlaskConical } from 'lucide-react';
import { getUserProfile, resetDemoDb } from '../lib/supabase';
import Today from './Today';
import DiarioRapido from '../components/DiarioRapido';
import DecisionsLog from './DecisionsLog';
import ThemeToggle from '../components/ThemeToggle';
import DesktopSidebar from '../components/athletic/DesktopSidebar';
import ErrorBoundary from '../components/ErrorBoundary';

// Code-splitting di tutte le viste non-iniziali (mantiene Today + sottomoduli statici per 0 warning bundle)
const InsightsView = lazy(() => import('../components/athletic/InsightsView'));
const TrainingPlanView = lazy(() => import('../components/athletic/TrainingPlanView'));
const RunAnalysisView = lazy(() => import('../components/athletic/RunAnalysisView'));
const ActivityFeedView = lazy(() => import('../components/athletic/ActivityFeedView'));
const ProfileView = lazy(() => import('../components/athletic/ProfileView'));
const BioLabView = lazy(() => import('../components/athletic/BioLabView'));
const Settings = lazy(() => import('./Settings'));
const WeekReview = lazy(() => import('./WeekReview'));
const Goals = lazy(() => import('./Goals'));
const RunalyzeMetrics = lazy(() => import('../components/RunalyzeMetrics'));

export default function Home({ initialTab = 'today' }) {
  const navigate = useNavigate();
  const location = useLocation();

  const [userProfile, setUserProfile] = useState(null);

  useEffect(() => {
    getUserProfile().then(p => setUserProfile(p)).catch(() => {});
  }, []);

  const isSuper = true;

  // Le tab del protocollo: 'today' | 'plan' | 'run' | 'insights' | 'profile' | 'log' | 'decisions' | 'week' | 'sentinels' | 'biolab'
  const normalizeTab = (t) => {
    if (t === 'dashboard') return 'insights';
    if (t === 'activities') return 'run';
    if (t === 'settings') return 'advanced-settings';
    if (t === 'biolab') return 'biolab';
    return t || 'today';
  };

  const [activeTab, setActiveTab] = useState(normalizeTab(initialTab));
  const [selectedActivity, setSelectedActivity] = useState(null);
  const [activityReturnTab, setActivityReturnTab] = useState('run');
  const [goalsReturnTab, setGoalsReturnTab] = useState('plan');

  const handleResetDemo = () => {
    resetDemoDb();
    window.location.reload();
  };

  const openGoals = (fromTab = 'plan') => {
    setGoalsReturnTab(fromTab);
    setActiveTab('goals');
  };

  useEffect(() => {
    if (initialTab) {
      setActiveTab(normalizeTab(initialTab));
    }
  }, [initialTab]);

  const switchTab = (tab) => {
    setActiveTab(tab);
    setSelectedActivity(null);
    navigate(`/${tab}`, { replace: false });
  };

  const navTabs = [
    { id: 'today', label: 'Oggi', icon: House },
    { id: 'plan', label: 'Piano', icon: CalendarDays },
    { id: 'run', label: 'Corsa', icon: Activity },
    { id: 'insights', label: 'Dati', icon: BarChart3 },
    { id: 'profile', label: 'Profilo', icon: CircleUserRound },
    ...(isSuper ? [{ id: 'biolab', label: 'Bio-Lab', icon: FlaskConical }] : []),
  ];

  return (
    <div 
      className="min-h-screen w-full flex justify-center md:justify-start transition-colors"
      style={{ background: 'var(--bg-app)' }}
    >
      {/* Sidebar Laterale Desktop (visibile da md: in su) */}
      <DesktopSidebar
        activeTab={activeTab}
        onSwitchTab={switchTab}
        navTabs={navTabs}
        userProfile={userProfile}
        onOpenUpgrade={handleResetDemo}
      />

      {/* Contenitore Principale
          - Mobile (< md): max-w-[430px] fluido, border-x, shadow-2xl (100% inalterato)
          - Desktop (>= md): md:max-w-none md:pl-64 md:border-x-0 md:shadow-none
      */}
      <div 
        className="relative flex min-h-screen w-full max-w-[430px] md:max-w-none md:pl-64 flex-col overflow-x-hidden border-x md:border-x-0 shadow-2xl md:shadow-none transition-colors"
        style={{ 
          background: 'var(--bg-app)',
          borderColor: 'var(--border-subtle)'
        }}
      >
        {/* Header Superiore Mobile Compatto (visibile solo su mobile: md:hidden) */}
        <header 
          className="flex md:hidden items-center justify-between px-6 pt-3 pb-1 sticky top-0 z-30 backdrop-blur-md"
          style={{ background: 'var(--bg-app)' }}
        >
          <div className="flex items-center gap-2">
            <div 
              className="h-6 w-6 rounded-lg flex items-center justify-center text-white text-[10px] font-black tracking-tighter"
              style={{ background: 'var(--brand-primary)' }}
            >
              AC
            </div>
            <span className="font-condensed text-[16px] font-bold tracking-tight" style={{ color: 'var(--text-main)' }}>
              ATHENA COACH
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetDemo}
              title="Ripristina dati demo iniziali"
              className="px-2 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border cursor-pointer transition hover:opacity-80"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--brand-primary)', background: 'var(--bg-card-elevated)' }}
            >
              Demo · Reset
            </button>
            <ThemeToggle showPalettePicker={false} size="sm" />
          </div>
        </header>

        {/* Header Superiore Desktop (visibile solo su desktop: hidden md:flex) */}
        <header
          className="hidden md:flex items-center justify-between px-8 py-3.5 sticky top-0 z-20 backdrop-blur-md border-b"
          style={{
            background: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center gap-2.5">
            <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-primary">
              Athena Coach
            </span>
            <span className="text-muted text-xs">/</span>
            <span className="font-condensed text-base font-bold capitalize" style={{ color: 'var(--text-main)' }}>
              {navTabs.find(t => t.id === activeTab)?.label || activeTab}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span
              className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--brand-primary)', background: 'var(--bg-card-elevated)' }}
            >
              Modalità Demo (Dati Locali)
            </span>
            <button
              type="button"
              onClick={handleResetDemo}
              className="px-2.5 py-1 rounded-full text-[10px] font-semibold border cursor-pointer transition hover:opacity-80"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
            >
              Reset Demo
            </button>
          </div>
        </header>

        {/* Area Contenuto Scrollabile Principale */}
        <main className="flex-1 overflow-y-auto no-scrollbar pb-24 md:pb-12">
          <div className="w-full max-w-[430px] md:max-w-4xl lg:max-w-6xl mx-auto md:px-6">
            <ErrorBoundary>
            <Suspense fallback={
              <div className="py-24 flex flex-col items-center justify-center space-y-3">
                <div 
                  className="w-8 h-8 border-3 border-t-transparent rounded-full animate-spin"
                  style={{ borderColor: 'var(--brand-primary)', borderTopColor: 'transparent' }}
                />
                <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Caricamento Athena Coach...
                </p>
              </div>
            }>
            {/* 1. OGGI */}
            {activeTab === 'today' && (
              <Today 
                onOpenActivity={(activity) => {
                  setSelectedActivity(activity);
                  setActivityReturnTab('today');
                  setActiveTab('run');
                  navigate('/run', { replace: false });
                }}
              />
            )}

            {/* 2. PIANO & GARE */}
            {activeTab === 'plan' && (
              <TrainingPlanView onOpenGoals={() => openGoals('plan')} />
            )}

            {/* 3. CORSA & FEED ATTIVITÀ -> DETTAGLIO ANALISI */}
            {activeTab === 'run' && (
              selectedActivity ? (
                <RunAnalysisView 
                  selectedActivity={selectedActivity} 
                  backLabel={activityReturnTab === 'today' ? 'Torna a Oggi' : 'Attività'}
                  onBack={() => {
                    setSelectedActivity(null);
                    if (activityReturnTab === 'today') {
                      switchTab('today');
                    }
                  }}
                  onClearActivity={() => {
                    setSelectedActivity(null);
                    if (activityReturnTab === 'today') {
                      switchTab('today');
                    }
                  }} 
                />
              ) : (
                <ActivityFeedView 
                  onOpenRun={(act) => {
                    setSelectedActivity(act);
                    setActivityReturnTab('run');
                  }} 
                />
              )
            )}

            {/* 4. DATI & INSIGHTS (CTL, ATL, TSB, Volume Settimanale) */}
            {activeTab === 'insights' && (
              <InsightsView 
                onOpenSentinels={isSuper ? () => switchTab('biolab') : undefined} 
                onOpenWeekReview={() => switchTab('week')}
                onOpenRunalyze={isSuper ? () => switchTab('runalyze') : undefined}
              />
            )}

            {/* 5. PROFILO ATLETA & ASPETTO */}
            {activeTab === 'profile' && (
              <ProfileView 
                onOpenSentinels={isSuper ? () => switchTab('biolab') : undefined}
                onOpenAdvancedSettings={() => switchTab('advanced-settings')}
                onOpenGoals={() => openGoals('profile')}
                onOpenUpgrade={handleResetDemo}
              />
            )}

            {/* 6. VISTA DIARIO RAPIDO & FEED */}
            {activeTab === 'log' && (
              <div className="px-6 pt-5 animate-fadeIn">
                <button
                  onClick={() => switchTab('today')}
                  className="mb-4 flex items-center gap-1.5 text-[11px] font-bold cursor-pointer"
                  style={{ color: 'var(--brand-primary)' }}
                >
                  &larr; Torna a Oggi
                </button>
                <div 
                  className="rounded-[22px] p-5 border shadow-sm"
                  style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                >
                  <DiarioRapido onSaved={() => switchTab('today')} />
                </div>
              </div>
            )}

            {/* 7. VISTA REGISTRO STORICO DECISIONI */}
            {activeTab === 'decisions' && (
              <div className="px-6 pt-5 animate-fadeIn">
                <button
                  onClick={() => switchTab('today')}
                  className="mb-4 flex items-center gap-1.5 text-[11px] font-bold cursor-pointer"
                  style={{ color: 'var(--brand-primary)' }}
                >
                  &larr; Torna a Oggi
                </button>
                <DecisionsLog />
              </div>
            )}

            {/* 8. VISTA REVISIONE SETTIMANALE (PROTOCOLLO DOMENICALE & AI) */}
            {activeTab === 'week' && (
              <div className="px-6 pt-5 animate-fadeIn">
                <button
                  onClick={() => switchTab('insights')}
                  className="mb-4 flex items-center gap-1.5 text-[11px] font-bold cursor-pointer"
                  style={{ color: 'var(--brand-primary)' }}
                >
                  &larr; Torna a Dati
                </button>
                <WeekReview />
              </div>
            )}

            {/* VISTA ESCLUSIVA SUPERADMIN BIO-LAB & SENTINELLE */}
            {(activeTab === 'biolab' || activeTab === 'sentinels') && (
              <BioLabView onBack={() => switchTab('today')} />
            )}

            {/* VISTA IMPOSTAZIONI AVANZATE */}
            {activeTab === 'advanced-settings' && (
              <div className="px-6 pt-5">
                <button
                  onClick={() => setActiveTab('profile')}
                  className="mb-4 flex items-center gap-1.5 text-[11px] font-bold cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  &larr; Torna al Profilo
                </button>
                <Settings />
              </div>
            )}

            {/* VISTA GARE & OBIETTIVI */}
            {activeTab === 'goals' && (
              <div className="px-6 pt-5 animate-fadeIn">
                <button
                  onClick={() => switchTab(goalsReturnTab || 'plan')}
                  className="mb-4 flex items-center gap-1.5 text-[11px] font-bold cursor-pointer transition active:scale-95"
                  style={{ color: 'var(--brand-primary)' }}
                >
                  &larr; Indietro
                </button>
                <Goals onBack={() => switchTab(goalsReturnTab || 'plan')} />
              </div>
            )}

            {/* VISTA METRICHE FISIOLOGICHE RUNALYZE */}
            {activeTab === 'runalyze' && (
              <div className="px-6 pt-5 animate-fadeIn">
                <button
                  onClick={() => switchTab('insights')}
                  className="mb-4 flex items-center gap-1.5 text-[11px] font-bold cursor-pointer transition active:scale-95"
                  style={{ color: 'var(--brand-primary)' }}
                >
                  &larr; Torna a Dati
                </button>
                <RunalyzeMetrics onBack={() => switchTab('insights')} />
              </div>
            )}
          </Suspense>
          </ErrorBoundary>
          </div>
        </main>

        {/* Barra di Navigazione Inferiore a 5 Tab (Mobile-First: md:hidden) */}
        <nav 
          className="fixed bottom-0 max-w-[430px] w-full border-t px-3 py-2 z-40 safe-area-bottom backdrop-blur-md md:hidden"
          style={{ 
            background: 'var(--bg-card-elevated)', 
            borderColor: 'var(--border-subtle)'
          }}
          role="navigation"
          aria-label="Navigazione principale Athena"
        >
          <div className="flex items-center justify-around">
            {navTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => switchTab(tab.id)}
                  className="flex min-w-[48px] flex-col items-center gap-1 transition active:scale-90 cursor-pointer py-1"
                >
                  <Icon 
                    size={20} 
                    strokeWidth={isActive ? 2.5 : 1.8} 
                    style={{ color: isActive ? 'var(--brand-primary)' : 'var(--text-tertiary)' }} 
                  />
                  <span 
                    className={`text-[9px] ${isActive ? 'font-bold' : 'font-semibold'}`}
                    style={{ color: isActive ? 'var(--brand-primary)' : 'var(--text-tertiary)' }}
                  >
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>

      </div>
    </div>
  );
}
