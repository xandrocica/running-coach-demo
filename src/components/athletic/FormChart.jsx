import React, { useMemo } from 'react';
import { getLocalDateStr, addDays } from '../../lib/dateUtils';

const W = 320;
const H = 126;
const PAD = 12;

export default function FormChart({ fitnessTrends }) {
  // Prepariamo i 7 giorni reali dalla cronologia fitnessTrends (Europe/Rome)
  const chartData = useMemo(() => {
    const dayNames = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];
    const todayStr = getLocalDateStr();
    const result = [];
    const history = fitnessTrends?.series || fitnessTrends?.history || [];

    for (let i = 6; i >= 0; i--) {
      const dateStr = addDays(todayStr, -i);
      const d = new Date(`${dateStr}T12:00:00Z`);
      const dayName = dayNames[d.getUTCDay()];

      const match = history.find((h) => h.date === dateStr);
      const tsbVal =
        match?.tsb != null
          ? Number(match.tsb)
          : (fitnessTrends?.latest?.tsb ?? fitnessTrends?.current?.tsb ?? 0);

      result.push({
        day: dayName,
        value: tsbVal,
        highlight: i === 0
      });
    }

    return result;
  }, [fitnessTrends]);

  const currentTsb = fitnessTrends?.current?.tsb ?? (chartData[chartData.length - 1]?.value ?? 0);

  // Normalizziamo il punteggio di recupero su base 100 per renderlo immediato
  // Se TSB >= 0 siamo in ottima forma (75-95), se leggermente negativo (60-74), se molto affaticato (<60)
  const readinessScore = useMemo(() => {
    const clamped = Math.max(-25, Math.min(15, currentTsb));
    // Mappa [-25, 15] su [45, 95]
    return Math.round(45 + ((clamped + 25) / 40) * 50);
  }, [currentTsb]);

  // Calcolo scala min-max per le coordinate SVG
  const values = chartData.map(d => d.value);
  const minV = Math.min(...values, -5);
  const maxV = Math.max(...values, 8);
  const range = (maxV - minV) || 1;

  const points = chartData.map((d, i) => ({
    x: PAD + (i * (W - PAD * 2)) / (chartData.length - 1),
    y: H - 24 - ((d.value - minV) / range) * (H - 42),
    ...d
  }));

  // Generazione spline cubica
  const path = points.map((p, i, arr) => {
    if (i === 0) return `M ${p.x} ${p.y}`;
    const prev = arr[i - 1];
    const midpoint = prev.x + (p.x - prev.x) / 2;
    return `C ${midpoint} ${prev.y} ${midpoint} ${p.y} ${p.x} ${p.y}`;
  }).join(' ');

  const areaPath = points.length > 0
    ? `${path} L ${points[points.length - 1].x} ${H - 24} L ${points[0].x} ${H - 24} Z`
    : '';

  // Label di stato prontezza atletica
  const getReadinessLabel = (tsb) => {
    if (tsb >= -8 && tsb <= 5) return { label: 'Pronto per la qualità', color: 'text-primary' };
    if (tsb >= -20 && tsb < -8) return { label: 'Carico produttivo', color: 'text-primary' };
    if (tsb > 5) return { label: 'Massima freschezza', color: 'text-primary' };
    return { label: 'Fatica accumulata', color: 'text-amber-500' };
  };

  const status = getReadinessLabel(currentTsb);

  return (
    <div className="px-6 mt-7">
      <div className="flex items-end justify-between">
        <div>
          <p 
            className="text-[10px] font-bold uppercase tracking-[0.13em]" 
            style={{ color: 'var(--text-tertiary)' }}
          >
            Forma Atletica · Ultimi 7 Giorni
          </p>
          <div className="flex items-baseline gap-2 mt-1">
            <span 
              className="font-condensed text-[38px] font-bold leading-none" 
              style={{ color: 'var(--text-main)' }}
            >
              {readinessScore}
            </span>
            <span 
              className="text-[12px] font-bold" 
              style={{ color: 'var(--text-muted)' }}
            >
              /100 · TSB {currentTsb > 0 ? `+${currentTsb}` : currentTsb}
            </span>
          </div>
        </div>
        <span className={`mb-1 text-[12px] font-bold ${status.color}`}>
          {status.label}
        </span>
      </div>

      <div className="mt-4">
        <svg width="100%" viewBox={`0 0 ${W} ${H}`} className="block">
          <path d={areaPath} fill="var(--bg-card)" />
          <path 
            d={path} 
            fill="none" 
            stroke="var(--text-main)" 
            strokeWidth="2" 
            strokeLinecap="round" 
          />
          {points.map((point) => (
            <circle 
              key={point.day} 
              cx={point.x} 
              cy={point.y} 
              r={point.highlight ? 4 : 0} 
              fill="var(--brand-primary)" 
            />
          ))}
          {points.map((point) => (
            <text 
              key={`day-${point.day}`} 
              x={point.x} 
              y={H - 5} 
              textAnchor="middle" 
              fontSize="9" 
              fontWeight="700" 
              fill={point.highlight ? 'var(--text-main)' : 'var(--text-tertiary)'}
            >
              {point.day.toUpperCase()}
            </text>
          ))}
        </svg>
      </div>
    </div>
  );
}
