import React, { useMemo, useState } from 'react';
import { ChevronRight, RefreshCw, Activity } from 'lucide-react';
import { useActivities } from '../../hooks/useActivities';
import { formatSpeedToPace, formatDuration } from '../../lib/ai';

const dotColors = {
  quality: 'var(--brand-primary)',
  easy: 'var(--brand-secondary)',
  tempo: '#F59E0B',
  race: '#E50919'
};

const IT_MONTHS = ['GEN', 'FEB', 'MAR', 'APR', 'MAG', 'GIU', 'LUG', 'AGO', 'SET', 'OTT', 'NOV', 'DIC'];
const IT_DAYS = ['DOM', 'LUN', 'MAR', 'MER', 'GIO', 'VEN', 'SAB'];

function inferRunType(activity) {
  const name = (activity.name || activity.title || '').toLowerCase();
  const rawType = (activity.type || '').toLowerCase();
  
  if (name.includes('race') || name.includes('gara') || name.includes('marathon') || name.includes('mezza') || rawType === 'race') {
    return { type: 'race', typeLabel: 'Gare' };
  }
  if (name.includes('ripetut') || name.includes('fartlek') || name.includes('intervall') || (activity.load && Number(activity.load) > 85)) {
    return { type: 'quality', typeLabel: 'Qualità' };
  }
  if (name.includes('medio') || name.includes('tempo') || name.includes('progressiv')) {
    return { type: 'tempo', typeLabel: 'Qualità' };
  }
  return { type: 'easy', typeLabel: 'Lenti' };
}

function parseActivityToRun(activity) {
  const dateStr = activity.start_ts || activity.start_date || (activity.raw_json && (activity.raw_json.start_date_local || activity.raw_json.start_date));
  const d = dateStr ? new Date(dateStr) : new Date();
  const dayName = IT_DAYS[d.getDay()] || 'LUN';
  const dayNum = String(d.getDate());
  const monthStr = `${IT_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  
  // Distanza
  let distanceKm = '-- km';
  if (activity.distance_km != null) {
    distanceKm = `${Number(activity.distance_km).toFixed(2)} km`;
  } else if (activity.distance != null) {
    distanceKm = `${(Number(activity.distance) / 1000).toFixed(2)} km`;
  } else if (activity.distance_m != null) {
    distanceKm = `${(Number(activity.distance_m) / 1000).toFixed(2)} km`;
  }

  // Durata
  const movingSeconds = activity.moving_time ?? activity.moving_s;
  const durationStr = movingSeconds ? formatDuration(movingSeconds) : (activity.duration || '-- min');
  
  // Passo medio
  let paceStr = '--/km';
  if (activity.avg_pace_s_km && Number(activity.avg_pace_s_km) > 0) {
    const paceSec = Number(activity.avg_pace_s_km);
    const m = Math.floor(paceSec / 60);
    const s = String(Math.round(paceSec % 60)).padStart(2, '0');
    paceStr = `${m}'${s}"/km`;
  } else if (activity.average_speed && Number(activity.average_speed) > 0) {
    const paceSec = 1000 / Number(activity.average_speed);
    const m = Math.floor(paceSec / 60);
    const s = String(Math.round(paceSec % 60)).padStart(2, '0');
    paceStr = `${m}'${s}"/km`;
  }

  // Frequenza cardiaca media
  const hrVal = activity.average_heartrate ?? activity.avg_hr;
  const hrStr = hrVal ? `${Math.round(hrVal)} bpm` : '-- bpm';
  
  const { type, typeLabel } = inferRunType(activity);

  const titleStr = activity.name || activity.title || (activity.raw_json && activity.raw_json.name) || (activity.type === 'Run' || !activity.type ? 'Corsa' : activity.type);

  return {
    id: String(activity.id),
    raw: activity,
    day: dayName,
    date: dayNum,
    month: monthStr,
    title: titleStr,
    distance: distanceKm,
    duration: durationStr,
    pace: paceStr,
    heartRate: hrStr,
    type,
    typeLabel
  };
}

export default function ActivityFeedView({ onOpenRun }) {
  const [filter, setFilter] = useState('Tutte');
  const { activities, loading, error, refetch, isSyncing } = useActivities({ limit: 100 });
  const [syncFeedback, setSyncFeedback] = useState('');

  const handleManualSync = async () => {
    try {
      setSyncFeedback('Sincronizzazione in corso...');
      const res = await refetch();
      if (res && res.length >= 0) {
        setSyncFeedback(`Sincronizzazione completata (${res.length} corse)`);
        setTimeout(() => setSyncFeedback(''), 3000);
      }
    } catch (err) {
      setSyncFeedback('Errore sincronizzazione');
      setTimeout(() => setSyncFeedback(''), 4000);
    }
  };

  const runs = useMemo(() => {
    return (activities || []).map(parseActivityToRun);
  }, [activities]);

  const filteredRuns = useMemo(() => {
    if (filter === 'Tutte') return runs;
    return runs.filter(
      (run) => run.typeLabel === filter || (filter === 'Gare' && run.type === 'race')
    );
  }, [filter, runs]);

  const groupedRuns = useMemo(() => {
    return filteredRuns.reduce((groups, run) => {
      groups[run.month] = [...(groups[run.month] ?? []), run];
      return groups;
    }, {});
  }, [filteredRuns]);

  return (
    <div className="px-6 pt-5">
      {/* Header */}
      <header className="flex items-end justify-between">
        <div>
          <h1 className="font-condensed text-[30px] font-bold leading-none" style={{ color: 'var(--text-primary)' }}>
            Attività
          </h1>
          <p className="mt-2 text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
            Sincronizzate da Intervals.icu &amp; Strava
          </p>
        </div>
        <div className="flex items-center gap-2">
          {syncFeedback && (
            <span className="text-[10px] font-bold text-muted transition animate-fadeIn">
              {syncFeedback}
            </span>
          )}
          <button 
            onClick={handleManualSync}
            disabled={isSyncing || loading}
            className="flex h-9 w-9 items-center justify-center rounded-full transition active:scale-90 cursor-pointer disabled:opacity-50"
            style={{ background: 'var(--bg-card)' }}
            aria-label="Sincronizza attività"
            title="Sincronizza da Intervals.icu"
          >
            <RefreshCw 
              size={15} 
              className={isSyncing ? 'animate-spin' : ''} 
              style={{ color: 'var(--brand-primary)' }} 
            />
          </button>
        </div>
      </header>

      {/* Messaggio di Errore opzionale */}
      {error && (
        <div className="mt-3 p-3 rounded-xl text-xs bg-red-500/10 border border-red-500/20 text-red-500 font-medium">
          {error}
        </div>
      )}

      {/* Filtri pillola */}
      <div className="no-scrollbar mt-5 flex gap-2 overflow-x-auto pb-1">
        {['Tutte', 'Qualità', 'Lenti', 'Gare'].map((item) => {
          const isActive = filter === item;
          return (
            <button
              key={item}
              onClick={() => setFilter(item)}
              className="shrink-0 rounded-full px-4 py-2 text-[11px] font-bold transition active:scale-95 cursor-pointer"
              style={{
                background: isActive ? 'var(--text-primary)' : 'var(--bg-card)',
                color: isActive ? 'var(--bg-base)' : 'var(--text-secondary)'
              }}
            >
              {item}
            </button>
          );
        })}
      </div>

      {/* Lista Attività Raggruppate per Mese */}
      {loading && runs.length === 0 ? (
        <div className="mt-7 space-y-4">
          <div className="h-6 w-24 rounded-lg animate-pulse" style={{ background: 'var(--bg-card)' }} />
          <div className="h-20 w-full rounded-[17px] animate-pulse" style={{ background: 'var(--bg-card)' }} />
          <div className="h-20 w-full rounded-[17px] animate-pulse" style={{ background: 'var(--bg-card)' }} />
        </div>
      ) : runs.length === 0 ? (
        /* Empty State */
        <div className="mt-12 flex flex-col items-center justify-center text-center p-6 rounded-[22px] border border-border" style={{ background: 'var(--bg-card)' }}>
          <div className="w-12 h-12 rounded-full flex items-center justify-center mb-3" style={{ background: 'var(--bg-elevated)' }}>
            <Activity size={24} style={{ color: 'var(--brand-primary)' }} />
          </div>
          <h3 className="font-condensed text-lg font-bold text-main">Nessuna attività registrata</h3>
          <p className="mt-1 text-xs text-muted max-w-xs">
            Non risultano corse sincronizzate sul database. Tocca il pulsante qui sotto per recuperarle subito da Intervals.icu.
          </p>
          <button
            onClick={handleManualSync}
            disabled={isSyncing}
            className="mt-4 px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 cursor-pointer transition active:scale-95 text-white"
            style={{ background: 'var(--brand-primary)' }}
          >
            <RefreshCw size={14} className={isSyncing ? 'animate-spin' : ''} />
            <span>{isSyncing ? 'Sincronizzazione...' : 'Sincronizza ora da Intervals.icu'}</span>
          </button>
        </div>
      ) : (
        <div className="mt-7 space-y-6">
          {Object.entries(groupedRuns).map(([month, monthRuns]) => (
            <section key={month}>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-condensed text-[19px] font-bold" style={{ color: 'var(--text-primary)' }}>
                  {month}
                </h2>
                <span className="text-[10px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>
                  {monthRuns.length} {monthRuns.length === 1 ? 'corsa' : 'corse'}
                </span>
              </div>
              <div className="space-y-2 md:grid md:grid-cols-2 md:gap-3 md:space-y-0">
                {monthRuns.map((run) => (
                  <RunRow key={run.id} run={run} onOpen={() => onOpenRun && onOpenRun(run.raw || run)} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {runs.length > 0 && filteredRuns.length === 0 && !loading && (
        <div className="mt-12 text-center text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
          Nessuna attività trovata per il filtro "{filter}".
        </div>
      )}

      <div className="h-5" />
    </div>
  );
}

function RunRow({ run, onOpen }) {
  return (
    <button
      onClick={onOpen}
      className="flex w-full items-center gap-3 rounded-[17px] p-3 text-left transition hover:opacity-90 active:scale-[0.99] cursor-pointer"
      style={{ background: 'var(--bg-card)' }}
    >
      {/* Badge data */}
      <div 
        className="flex w-[42px] shrink-0 flex-col items-center justify-center rounded-xl py-2"
        style={{ background: 'var(--bg-elevated)' }}
      >
        <span className="text-[8px] font-bold" style={{ color: 'var(--text-tertiary)' }}>
          {run.day}
        </span>
        <span className="font-condensed text-[20px] font-bold leading-none" style={{ color: 'var(--text-primary)' }}>
          {run.date}
        </span>
        <span className="mt-0.5 text-[8px] font-bold" style={{ color: 'var(--text-tertiary)' }}>
          {run.month.slice(0, 3)}
        </span>
      </div>

      {/* Dot tipo attività */}
      <span
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ background: dotColors[run.type] || 'var(--brand-primary)' }}
      />

      {/* Info titolo, distanza, durata */}
      <div className="min-w-0 flex-1">
        <h3 className="truncate text-[12px] font-bold" style={{ color: 'var(--text-primary)' }}>
          {run.title}
        </h3>
        <div className="mt-1 flex items-baseline gap-2">
          <strong className="font-condensed text-[16px]" style={{ color: 'var(--text-primary)' }}>
            {run.distance}
          </strong>
          <span className="text-[10px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
            {run.duration}
          </span>
        </div>
      </div>

      {/* Passo e FC */}
      <div className="w-[68px] shrink-0 text-right">
        <p className="font-condensed text-[15px] font-bold" style={{ color: 'var(--brand-primary)' }}>
          {run.pace}
        </p>
        <p className="mt-1 text-[9px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>
          {run.heartRate}
        </p>
      </div>

      <ChevronRight size={16} className="shrink-0" style={{ color: 'var(--text-tertiary)' }} />
    </button>
  );
}
