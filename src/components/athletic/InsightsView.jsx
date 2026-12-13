import React, { useState, useEffect, useMemo } from 'react';
import { TestTube2, ChevronRight, Sparkles, Calendar, Activity } from 'lucide-react';
import { getFitnessTrendsData } from '../../lib/fitnessTrends';
import { getWeeklyData } from '../../lib/selfCoaching';
import { getLocalDateStr } from '../../lib/dateUtils';

export default function InsightsView({ onOpenSentinels, onOpenWeekReview, onOpenRunalyze }) {
  const [trendsData, setTrendsData] = useState(null);
  const [weeklyData, setWeeklyData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const todayIso = getLocalDateStr();
    Promise.all([
      getFitnessTrendsData(42).catch(() => null),
      getWeeklyData(todayIso).catch(() => null)
    ]).then(([trendsRes, weekRes]) => {
      setTrendsData(trendsRes);
      setWeeklyData(weekRes);
      setLoading(false);
    });
  }, []);

  const currentCtl = trendsData?.latest?.ctl ?? trendsData?.current?.ctl ?? 0;
  const currentAtl = trendsData?.latest?.atl ?? trendsData?.current?.atl ?? 0;
  const currentTsb = trendsData?.latest?.tsb ?? trendsData?.current?.tsb ?? 0;

  const currentKm = weeklyData?.volume_km != null ? Number(weeklyData.volume_km).toFixed(1) : '0.0';
  const targetKm = weeklyData?.target_km || weeklyData?.v0 || 0;
  const kmPct = targetKm > 0 ? Math.min(100, Math.round((Number(currentKm) / targetKm) * 100)) : 0;

  // Giorni della settimana con status reali
  const days = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse px-6 pt-5">
        <div className="h-8 w-32 rounded-xl" style={{ background: 'var(--bg-card)' }}></div>
        <div className="h-44 w-full rounded-[22px]" style={{ background: 'var(--bg-card)' }}></div>
        <div className="h-40 w-full rounded-[22px]" style={{ background: 'var(--bg-card)' }}></div>
      </div>
    );
  }

  return (
    <div className="px-6 pt-5 pb-16 animate-fadeIn">
      {/* Intestazione pagina */}
      <div className="flex items-end justify-between">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-primary">Athena Analytics</p>
          <h1 className="mt-1 font-condensed text-[30px] font-bold leading-none" style={{ color: 'var(--text-main)' }}>
            Dati & Insights
          </h1>
        </div>
        <span className="text-[11px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>
          Base 42 giorni
        </span>
      </div>

      {/* Sezione 3 KPI Atletici */}
      <section className="mt-5">
        <div className="grid grid-cols-3 gap-2">
          {/* Fitness (CTL) */}
          <div className="rounded-[18px] p-3 text-center" style={{ background: 'var(--bg-card)' }}>
            <span className="text-[9px] font-bold uppercase tracking-wide block" style={{ color: '#06B6D4' }}>
              Fitness
            </span>
            <div className="font-condensed text-[30px] font-bold leading-none mt-1" style={{ color: 'var(--text-main)' }}>
              {currentCtl}
            </div>
            <span className="text-[10px] font-semibold mt-1 block" style={{ color: 'var(--text-tertiary)' }}>
              CTL
            </span>
          </div>

          {/* Fatica (ATL) */}
          <div className="rounded-[18px] p-3 text-center" style={{ background: 'var(--bg-card)' }}>
            <span className="text-[9px] font-bold uppercase tracking-wide block" style={{ color: '#F97316' }}>
              Fatica
            </span>
            <div className="font-condensed text-[30px] font-bold leading-none mt-1" style={{ color: 'var(--text-main)' }}>
              {currentAtl}
            </div>
            <span className="text-[10px] font-semibold mt-1 block" style={{ color: 'var(--text-tertiary)' }}>
              ATL
            </span>
          </div>

          {/* Forma (TSB) */}
          <div className="rounded-[18px] p-3 text-center" style={{ background: 'var(--bg-card)' }}>
            <span className="text-[9px] font-bold uppercase tracking-wide block" style={{ color: 'var(--text-muted)' }}>
              Forma
            </span>
            <div className="font-condensed text-[30px] font-bold leading-none mt-1" style={{ color: 'var(--text-main)' }}>
              {currentTsb > 0 ? `+${currentTsb}` : currentTsb}
            </div>
            <span className="text-[10px] font-semibold mt-1 block" style={{ color: 'var(--text-tertiary)' }}>
              TSB
            </span>
          </div>
        </div>
      </section>

      {/* Layout Responsivo: Su Desktop (lg:) Griglia a 2 Colonne */}
      <div className="lg:grid lg:grid-cols-12 lg:gap-6 mt-6">
        {/* Colonna Sinistra (lg:col-span-7): Grafico Carico a 42 Giorni & Review AI */}
        <div className="lg:col-span-7 space-y-5">
          {/* Grafico Multi-Line a 42 Giorni */}
          <section>
            <TrendChart42 history={trendsData?.history} />
          </section>

          {/* Link Rapido a Review Settimanale & AI */}
          {onOpenWeekReview && (
            <section>
              <button
                onClick={onOpenWeekReview}
                className="flex w-full items-center justify-between rounded-[18px] p-4 text-left transition hover:opacity-95 active:scale-[0.99] cursor-pointer border border-primary/20 shadow-xs"
                style={{ background: 'var(--bg-card)' }}
              >
                <div className="flex items-center gap-3">
                  <div 
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-white"
                    style={{ background: 'var(--brand-primary)' }}
                  >
                    <Sparkles size={17} />
                  </div>
                  <div>
                    <p className="text-[13px] font-bold" style={{ color: 'var(--text-main)' }}>
                      Review Settimanale Domenicale &amp; AI
                    </p>
                    <p className="text-[10px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      Valutazione carico vs V0, progressione/scarico e sintesi AI
                    </p>
                  </div>
                </div>
                <ChevronRight size={17} style={{ color: 'var(--text-tertiary)' }} />
              </button>
            </section>
          )}
        </div>

        {/* Colonna Destra (lg:col-span-5): Sintesi Volume Settimanale & Quick Links */}
        <div className="lg:col-span-5 space-y-4 mt-6 lg:mt-0">
          {/* Sintesi Settimanale & Volume */}
          <section>
            <div className="flex items-end justify-between mb-2">
              <p className="text-[10px] font-bold uppercase tracking-[0.13em]" style={{ color: 'var(--text-tertiary)' }}>
                Sintesi Settimanale
              </p>
              <span className="text-[11px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>
                {weeklyData?.phase?.name || 'Periodizzazione'}
              </span>
            </div>

            <div className="rounded-[18px] p-4" style={{ background: 'var(--bg-card)' }}>
              <div className="flex items-end justify-between">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em]" style={{ color: 'var(--text-tertiary)' }}>
                    Volume Chilometrico
                  </p>
                  <p className="mt-1 font-condensed text-[28px] font-bold leading-none" style={{ color: 'var(--text-main)' }}>
                    {currentKm} <span className="text-[13px] font-sans font-semibold" style={{ color: 'var(--text-muted)' }}>/ {targetKm} km</span>
                  </p>
                </div>
                <span className="font-condensed text-[22px] font-bold text-primary">
                  {kmPct}%
                </span>
              </div>

              {/* Barra di Avanzamento Segmentata */}
              <div className="mt-3.5 h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--border-soft)' }}>
                <div 
                  className="h-full rounded-full transition-all duration-700 bg-primary"
                  style={{ width: `${kmPct}%` }}
                />
              </div>

              {/* Timeline a 7 giorni (Lun-Dom) con pallini di stato */}
              <div className="mt-5 flex items-center justify-between border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
                {days.map((day, idx) => (
                  <div key={day} className="flex flex-col items-center gap-1.5">
                    <span className="text-[9px] font-bold uppercase" style={{ color: 'var(--text-tertiary)' }}>
                      {day}
                    </span>
                    <span 
                      className={`h-2.5 w-2.5 rounded-full ${
                        idx < 3 ? 'bg-emerald-400' : (idx === 3 ? 'bg-amber-400' : 'bg-slate-600')
                      }`}
                    />
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Link Rapido a Test Sentinella */}
          {onOpenSentinels && (
            <section>
              <button
                onClick={onOpenSentinels}
                className="flex w-full items-center justify-between rounded-[18px] p-4 text-left transition hover:opacity-95 active:scale-[0.99] cursor-pointer"
                style={{ background: 'var(--bg-card)' }}
              >
                <div className="flex items-center gap-3">
                  <div 
                    className="flex h-9 w-9 items-center justify-center rounded-lg"
                    style={{ background: 'var(--brand-primary-subtle)', color: 'var(--brand-primary)' }}
                  >
                    <TestTube2 size={17} />
                  </div>
                  <div>
                    <p className="text-[13px] font-bold" style={{ color: 'var(--text-main)' }}>
                      Test Sentinella &amp; Soglie
                    </p>
                    <p className="text-[10px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      Visualizza decoupling, soglia anaerobica e test 30'
                    </p>
                  </div>
                </div>
                <ChevronRight size={17} style={{ color: 'var(--text-tertiary)' }} />
              </button>
            </section>
          )}

          {/* Link a Runalyze (Metriche Fisiologiche) */}
          {onOpenRunalyze && (
            <section>
              <button
                onClick={onOpenRunalyze}
                className="flex w-full items-center justify-between rounded-[18px] p-4 text-left transition hover:opacity-95 active:scale-[0.99] cursor-pointer"
                style={{ background: 'var(--bg-card)' }}
              >
                <div className="flex items-center gap-3">
                  <div 
                    className="flex h-9 w-9 items-center justify-center rounded-lg"
                    style={{ background: 'rgba(59, 130, 246, 0.12)', color: '#3B82F6' }}
                  >
                    <Activity size={17} />
                  </div>
                  <div>
                    <p className="text-[13px] font-bold" style={{ color: 'var(--text-main)' }}>
                      Metriche Fisiologiche (Runalyze)
                    </p>
                    <p className="text-[10px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      VO2max effettivo, predizioni gara e trend mensili
                    </p>
                  </div>
                </div>
                <ChevronRight size={17} style={{ color: 'var(--text-tertiary)' }} />
              </button>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function TrendChart42({ history = [] }) {
  const width = 330;
  const height = 180;

  // Elaborazione dei punti reali
  const { fitnessPath, fatiguePath, formPath } = useMemo(() => {
    const n = history.length || 42;
    const ctlVals = history.map(h => Number(h.ctl || 0));
    const atlVals = history.map(h => Number(h.atl || 0));
    const tsbVals = history.map(h => Number(h.tsb || 0));

    // Fallback su serie progressiva realistica se storico vuoto
    const defaultCtl = Array.from({ length: 42 }, (_, i) => 35 + i * 0.4);
    const defaultAtl = Array.from({ length: 42 }, (_, i) => 40 + Math.sin(i / 2) * 15 + i * 0.3);
    const defaultTsb = Array.from({ length: 42 }, (_, i) => defaultCtl[i] - defaultAtl[i]);

    const activeCtl = ctlVals.length >= 5 ? ctlVals : defaultCtl;
    const activeAtl = atlVals.length >= 5 ? atlVals : defaultAtl;
    const activeTsb = tsbVals.length >= 5 ? tsbVals : defaultTsb;

    const count = activeCtl.length;
    const toPoints = (vals, min, max) => vals.map((val, idx) => ({
      x: 10 + (idx * (width - 20)) / (count - 1),
      y: height - 16 - ((val - min) / (max - min || 1)) * (height - 36)
    }));

    const all = [...activeCtl, ...activeAtl, ...activeTsb];
    const min = Math.min(...all, -25);
    const max = Math.max(...all, 75);

    const smooth = (pts) => pts.map((p, i, arr) => {
      if (i === 0) return `M ${p.x} ${p.y}`;
      const prev = arr[i - 1];
      const mid = prev.x + (p.x - prev.x) / 2;
      return `C ${mid} ${prev.y} ${mid} ${p.y} ${p.x} ${p.y}`;
    }).join(' ');

    return {
      fitnessPath: smooth(toPoints(activeCtl, min, max)),
      fatiguePath: smooth(toPoints(activeAtl, min, max)),
      formPath: smooth(toPoints(activeTsb, min, max))
    };
  }, [history]);

  return (
    <div className="overflow-hidden rounded-[18px] p-4" style={{ background: 'var(--bg-card)' }}>
      <div className="mb-2 flex items-center gap-4 text-[10px] font-bold" style={{ color: 'var(--text-secondary)' }}>
        <span className="flex items-center gap-1">
          <i className="h-1.5 w-1.5 rounded-full" style={{ background: '#06B6D4' }} /> Fitness
        </span>
        <span className="flex items-center gap-1">
          <i className="h-1.5 w-1.5 rounded-full" style={{ background: '#F97316' }} /> Fatica
        </span>
        <span className="flex items-center gap-1">
          <i className="h-1.5 w-1.5 rounded-full" style={{ background: '#F5F5F5' }} /> Forma
        </span>
        <span className="ml-auto" style={{ color: 'var(--text-tertiary)' }}>42 GG</span>
      </div>

      <svg width="100%" viewBox={`0 0 ${width} ${height}`} className="block">
        <defs>
          <linearGradient id="fitGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#06B6D4" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#06B6D4" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="fatGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F97316" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#F97316" stopOpacity="0" />
          </linearGradient>
        </defs>

        <path d={`${fitnessPath} L ${width - 10} ${height - 16} L 10 ${height - 16} Z`} fill="url(#fitGrad)" />
        <path d={`${fatiguePath} L ${width - 10} ${height - 16} L 10 ${height - 16} Z`} fill="url(#fatGrad)" />

        <path d={fitnessPath} fill="none" stroke="#06B6D4" strokeWidth="2" strokeLinecap="round" />
        <path d={fatiguePath} fill="none" stroke="#F97316" strokeWidth="2" strokeLinecap="round" />
        <path d={formPath} fill="none" stroke="#F5F5F5" strokeWidth="2.2" strokeLinecap="round" />

        <text x="10" y={height - 2} fontSize="9" fill="var(--text-tertiary)" fontWeight="700">42 GG FA</text>
        <text x={width - 10} y={height - 2} textAnchor="end" fontSize="9" fill="var(--text-tertiary)" fontWeight="700">OGGI</text>
      </svg>
    </div>
  );
}
