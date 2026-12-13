import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

/**
 * ErrorBoundary globale per catturare crash React o fallimenti di caricamento chunk lazy (es. offline)
 * ed evitare schermate bianche totali.
 */
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    const isChunkError =
      error?.name === 'ChunkLoadError' ||
      /Failed to fetch dynamically imported module|Importing a module script failed/i.test(error?.message || '');
    return {
      hasError: true,
      errorMessage: isChunkError
        ? 'Impossibile caricare questo modulo (sei offline o è disponibile una nuova versione dell\'app).'
        : 'Si è verificato un errore imprevisto nell\'interfaccia.',
    };
  }

  componentDidCatch(error, info) {
    console.error('[ErrorBoundary] Errore catturato:', error, info?.componentStack);
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="min-h-screen w-full flex items-center justify-center p-6"
          style={{ background: 'var(--bg-app)', color: 'var(--text-main)' }}
        >
          <div
            className="w-full max-w-sm rounded-3xl border p-6 text-center space-y-4 shadow-xl"
            style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
              <AlertTriangle size={24} />
            </div>
            <div className="space-y-1.5">
              <h1 className="font-condensed text-2xl font-bold">Qualcosa è andato storto</h1>
              <p className="text-xs text-muted leading-relaxed">{this.state.errorMessage}</p>
            </div>
            <button
              type="button"
              onClick={this.handleReload}
              className="btn-primary w-full min-h-[44px] flex items-center justify-center gap-2 text-xs font-bold cursor-pointer"
            >
              <RefreshCw size={15} />
              Ricarica Athena Coach
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
