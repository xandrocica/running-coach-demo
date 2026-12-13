import React from 'react';

export default function ProgressRings({ weeklyData }) {
  const currentKm = weeklyData?.volume_km != null ? Number(weeklyData.volume_km).toFixed(1) : '0.0';
  const targetKm = weeklyData?.target_km || weeklyData?.v0 || 35;
  const kmPct = targetKm > 0 ? Math.min(100, Math.round((Number(currentKm) / targetKm) * 100)) : 0;

  // Stima tempo (da minuti effettivi registrati o stima a 5.5 min/km)
  const currentMin = weeklyData?.total_min || Math.round(Number(currentKm) * 5.5);
  const targetMin = weeklyData?.target_min || Math.round(targetKm * 5.5);
  const formatHours = (min) => {
    const h = Math.floor(min / 60);
    const m = min % 60;
    return `${h}:${m < 10 ? '0' : ''}${m}`;
  };
  const timePct = targetMin > 0 ? Math.min(100, Math.round((currentMin / targetMin) * 100)) : 0;

  const summaries = [
    {
      label: 'Volume Settimanale',
      current: currentKm,
      target: `${targetKm} km`,
      percent: kmPct
    },
    {
      label: 'Tempo Corsa',
      current: formatHours(currentMin),
      target: `${formatHours(targetMin)} h`,
      percent: timePct
    }
  ];

  return (
    <div className="grid grid-cols-2 gap-6 px-6 mt-6">
      {summaries.map((summary) => (
        <div key={summary.label}>
          <p 
            className="text-[10px] font-bold uppercase tracking-[0.13em]" 
            style={{ color: 'var(--text-tertiary)' }}
          >
            {summary.label}
          </p>
          <div className="flex items-baseline gap-1 mt-2">
            <span 
              className="font-condensed text-[27px] font-bold leading-none" 
              style={{ color: 'var(--text-main)' }}
            >
              {summary.current}
            </span>
            <span 
              className="text-[11px] font-bold" 
              style={{ color: 'var(--text-muted)' }}
            >
              / {summary.target}
            </span>
          </div>
          <div 
            className="mt-3 h-1.5 overflow-hidden rounded-full" 
            style={{ background: 'var(--border-soft)' }}
          >
            <div 
              className="h-full rounded-full transition-all duration-700 ease-out" 
              style={{ 
                width: `${summary.percent}%`,
                background: 'var(--text-main)'
              }} 
            />
          </div>
        </div>
      ))}
    </div>
  );
}
