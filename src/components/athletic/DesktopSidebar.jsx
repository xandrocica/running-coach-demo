import React from 'react';
import ThemeToggle from '../ThemeToggle';

export default function DesktopSidebar({
  activeTab,
  onSwitchTab,
  navTabs = [],
  userProfile = null,
  onOpenUpgrade,
}) {
  return (
    <aside
      className="hidden md:flex flex-col w-64 fixed left-0 top-0 bottom-0 h-screen z-30 border-r select-none transition-colors"
      style={{
        background: 'var(--bg-card)',
        borderColor: 'var(--border-subtle)',
      }}
      aria-label="Navigazione laterale desktop Athena Coach"
    >
      {/* 1. Header con Brand Athena Coach */}
      <div 
        className="px-6 py-5 border-b flex items-center justify-between"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-center gap-3">
          <div
            className="h-8 w-8 rounded-xl flex items-center justify-center text-white text-xs font-black tracking-tighter shadow-sm"
            style={{ background: 'var(--brand-primary)' }}
          >
            AC
          </div>
          <div>
            <span
              className="font-condensed text-lg font-bold tracking-tight block leading-none"
              style={{ color: 'var(--text-main)' }}
            >
              ATHENA COACH
            </span>
            <span
              className="text-[9px] font-bold uppercase tracking-[0.16em] block mt-1"
              style={{ color: 'var(--brand-primary)' }}
            >
              Self-Coaching Pro
            </span>
          </div>
        </div>
      </div>

      {/* 2. Menu di Navigazione Principale */}
      <nav className="flex-1 px-3 py-5 space-y-1.5 overflow-y-auto no-scrollbar">
        <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.14em]" style={{ color: 'var(--text-tertiary)' }}>
          Menu Principale
        </p>

        {navTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;

          return (
            <button
              key={tab.id}
              onClick={() => onSwitchTab(tab.id)}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer text-left active:scale-[0.98] ${
                isActive
                  ? 'shadow-xs border'
                  : 'hover:bg-card-elevated/60'
              }`}
              style={{
                background: isActive ? 'var(--brand-primary-subtle)' : 'transparent',
                borderColor: isActive ? 'var(--brand-primary-ring)' : 'transparent',
                color: isActive ? 'var(--brand-primary)' : 'var(--text-secondary)',
              }}
              aria-current={isActive ? 'page' : undefined}
            >
              <Icon
                size={18}
                strokeWidth={isActive ? 2.5 : 1.8}
                style={{
                  color: isActive ? 'var(--brand-primary)' : 'var(--text-tertiary)',
                }}
              />
              <span className={isActive ? 'font-black' : 'font-semibold'}>
                {tab.label}
              </span>

              {isActive && (
                <span
                  className="ml-auto w-1.5 h-1.5 rounded-full"
                  style={{ background: 'var(--brand-primary)' }}
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* 3. Footer Sidebar: Profilo Atleta, Badge Abbonamento & Theme Toggle */}
      <div
        className="p-4 border-t space-y-3"
        style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-app)' }}
      >
        {/* Card Utente & Abbonamento */}
        <div 
          className="rounded-xl p-3 border flex items-center justify-between gap-2 shadow-2xs"
          style={{ background: 'var(--bg-card-elevated)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold truncate" style={{ color: 'var(--text-main)' }}>
              {userProfile?.full_name || userProfile?.display_name || 'Alex Runner'}
            </p>
            <p className="text-[10px] font-medium text-muted truncate">
              Profilo Demo Locale
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenUpgrade}
            title="Ripristina i dati demo"
            className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border cursor-pointer shrink-0 transition hover:opacity-80"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--brand-primary)' }}
          >
            Reset
          </button>
        </div>

        {/* Riga Controlli Aspetto & Palette */}
        <div className="flex items-center justify-between px-1">
          <span className="text-[11px] font-semibold text-muted">
            Aspetto & Tema
          </span>
          <ThemeToggle showPalettePicker={true} size="sm" />
        </div>
      </div>
    </aside>
  );
}
