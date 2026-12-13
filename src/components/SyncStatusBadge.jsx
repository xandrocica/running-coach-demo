import React, { useState, useEffect } from 'react';
import { useAutoSync } from '../hooks/useAutoSync';
import { formatExactSyncTime } from '../lib/autoSync';
import { getOfflineQueueCount, OFFLINE_QUEUE_EVENT, flushOfflineQueue } from '../lib/offlineQueue';

/**
 * Badge presentazionale senza hook `useAutoSync` duplicato: mostra stato Intervals.icu
 * + stato Offline / elementi pendenti in coda locale (`OFFLINE_QUEUE_EVENT`).
 */
function SyncStatusBadgeView({
  isSyncing,
  lastSyncTime,
  lastSyncRelativeTime,
  error,
  triggerManualSync,
  className = '',
  compact = false,
}) {
  const [hovered, setHovered] = useState(false);
  const [justSyncedToast, setJustSyncedToast] = useState(false);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [pendingOfflineCount, setPendingOfflineCount] = useState(() => getOfflineQueueCount());

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const onQueueChange = (e) => {
      setPendingOfflineCount(e?.detail?.count ?? getOfflineQueueCount());
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener(OFFLINE_QUEUE_EVENT, onQueueChange);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener(OFFLINE_QUEUE_EVENT, onQueueChange);
    };
  }, []);

  const handleClick = async (e) => {
    e.stopPropagation();
    if (!isOnline) return;
    if (pendingOfflineCount > 0) {
      await flushOfflineQueue().catch(() => {});
    }
    if (isSyncing || typeof triggerManualSync !== 'function') return;

    try {
      const res = await triggerManualSync();
      if (res && res.ok) {
        setJustSyncedToast(true);
        setTimeout(() => setJustSyncedToast(false), 3000);
      }
    } catch (err) {
      console.warn('[SyncStatusBadge] Errore triggerManualSync:', err);
    }
  };

  const tooltipText = !isOnline
    ? pendingOfflineCount > 0
      ? `Modalità offline · ${pendingOfflineCount} salvataggi in coda locale`
      : 'Modalità offline · Le modifiche verranno salvate in coda locale'
    : pendingOfflineCount > 0
      ? `${pendingOfflineCount} modifiche locali pronte per il sync. Clicca per sincronizzare.`
      : isSyncing
        ? 'Sincronizzazione in corso con Intervals.icu...'
        : error
          ? `${error}. Clicca per riprovare.`
          : lastSyncTime
            ? `Ultimo sync: ${formatExactSyncTime(lastSyncTime)}. Clicca per aggiornare ora.`
            : 'Clicca per sincronizzare con Intervals.icu';

  return (
    <div className={`relative inline-flex items-center ${className}`}>
      <button
        type="button"
        onClick={handleClick}
        disabled={isSyncing || !isOnline}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        title={tooltipText}
        className={`group inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-xs font-semibold transition-all duration-200 select-none shadow-2xs cursor-pointer active:scale-95 disabled:cursor-default ${
          !isOnline
            ? 'bg-amber-500/15 border border-amber-500/40 text-amber-500'
            : pendingOfflineCount > 0
              ? 'bg-amber-500/15 border border-amber-500/40 text-amber-500'
              : isSyncing
                ? 'bg-primary/10 border border-primary/30 text-primary animate-pulse'
                : error
                  ? 'bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400'
                  : justSyncedToast
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                    : 'card-inner border border-border/80 hover:border-primary/40 hover:bg-primary/5 text-muted hover:text-main'
        }`}
        aria-label="Stato sincronizzazione e connettività"
      >
        {!isOnline ? (
          <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
        ) : isSyncing ? (
          <svg className="w-3.5 h-3.5 text-primary animate-spin flex-shrink-0" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3.5" />
            <path
              className="opacity-90"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            />
          </svg>
        ) : error ? (
          <svg className="w-3.5 h-3.5 text-rose-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2.2"
              d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
            />
          </svg>
        ) : justSyncedToast ? (
          <svg className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
          </svg>
        ) : (
          <svg className="w-3.5 h-3.5 text-slate-400 group-hover:text-primary transition-colors flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2.2"
              d="M3 15a4 4 0 004 4h9a5 5 0 10-.1-9.999 5.002 5.002 0 00-9.78 2.096A4.001 4.001 0 003 15z"
            />
          </svg>
        )}

        <span className="text-[11px] font-medium tracking-tight whitespace-nowrap">
          {!isOnline ? (
            <span className="font-bold">
              Offline{pendingOfflineCount > 0 ? ` (${pendingOfflineCount})` : ''}
            </span>
          ) : pendingOfflineCount > 0 ? (
            <span className="font-bold">In coda ({pendingOfflineCount})</span>
          ) : isSyncing ? (
            <span className="font-semibold text-primary">{compact ? 'Sync...' : 'Aggiornamento...'}</span>
          ) : error ? (
            <span className="text-rose-600 dark:text-rose-400">Errore sync</span>
          ) : justSyncedToast ? (
            <span className="text-emerald-700 dark:text-emerald-300 font-semibold">Aggiornato!</span>
          ) : (
            <span className="text-muted group-hover:text-main transition-colors">
              {lastSyncRelativeTime ? `Sync: ${lastSyncRelativeTime}` : 'Sincronizza'}
            </span>
          )}
        </span>
      </button>

      {hovered && !isSyncing && (
        <div className="hidden md:block absolute top-full left-0 mt-1.5 z-30 px-2.5 py-1 bg-slate-900/90 dark:bg-slate-800 text-white text-[10px] font-medium rounded-lg shadow-md whitespace-nowrap backdrop-blur-xs pointer-events-none animate-fadeIn">
          {tooltipText}
        </div>
      )}
    </div>
  );
}

function ConnectedSyncStatusBadge(props) {
  const autoSync = useAutoSync({ initialCheck: false });
  return (
    <SyncStatusBadgeView
      {...props}
      isSyncing={autoSync.isSyncing}
      lastSyncTime={autoSync.lastSyncTime}
      lastSyncRelativeTime={autoSync.lastSyncRelativeTime}
      error={autoSync.error}
      triggerManualSync={autoSync.triggerManualSync}
    />
  );
}

/**
 * Evita di istanziare un secondo hook `useAutoSync` (timer + listener duplicati)
 * quando il genitore passa già stato e callback tramite prop.
 */
export default function SyncStatusBadge(props) {
  const isControlled = props.isSyncing !== undefined || typeof props.triggerManualSync === 'function';
  if (isControlled) {
    return <SyncStatusBadgeView {...props} />;
  }
  return <ConnectedSyncStatusBadge {...props} />;
}
