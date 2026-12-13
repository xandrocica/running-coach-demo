import React from 'react';

/**
 * Componente generico riutilizzabile per visualizzare i feedback del Coach AI
 * con skeleton loader, gestione errori, disclaimer medico-legale e stile Bolt Athletic v2.
 */
export default function FeedbackPanel({
  title = 'Feedback di Athena Coach',
  content,
  summary,
  loading = false,
  loadingMessage = 'Analisi dei dati in corso...',
  error = null,
  onRetry,
  className = '',
}) {
  const displayContent = content ?? summary ?? null;

  return (
    <div className={`space-y-3 ${className}`}>
      {title && (
        <div className="flex items-center space-x-2">
          <div className="w-6 h-6 rounded-md bg-primary flex items-center justify-center text-white shadow-sm">
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2.5"
                d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"
              />
            </svg>
          </div>
          <h3 className="text-xs font-bold text-muted tracking-wider uppercase">{title}</h3>
        </div>
      )}

      {loading ? (
        <div className="card-theme p-5 space-y-3">
          <div className="flex items-center space-x-3 mb-2">
            <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            <span className="text-xs text-primary font-bold animate-pulse">{loadingMessage}</span>
          </div>
          <div className="h-3.5 w-full card-inner rounded" />
          <div className="h-3.5 w-11/12 card-inner rounded" />
          <div className="h-3.5 w-10/12 card-inner rounded" />
          <div className="h-3.5 w-8/12 card-inner rounded" />
        </div>
      ) : error ? (
        <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-5 text-center space-y-3 shadow-sm">
          <p className="text-xs text-red-600 dark:text-red-400 font-medium">{error}</p>
          {onRetry && (
            <button type="button" onClick={onRetry} className="btn-primary px-4 py-2 text-xs min-h-[44px]">
              Riprova
            </button>
          )}
        </div>
      ) : displayContent ? (
        <div className="card-theme p-5 space-y-3">
          <div className="text-xs text-main leading-relaxed whitespace-pre-line font-medium">
            {displayContent}
          </div>
          <p className="pt-2.5 border-t border-border text-[10px] text-muted leading-snug">
            Analisi generata da intelligenza artificiale a solo scopo informativo. Non costituisce parere medico, diagnosi o prescrizione clinica: in caso di dolore o sintomi consulta un medico dello sport.
          </p>
        </div>
      ) : (
        <div className="card-theme p-6 text-center text-muted text-xs">
          Nessun feedback disponibile al momento.
        </div>
      )}
    </div>
  );
}
