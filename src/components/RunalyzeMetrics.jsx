import React, { useState, useEffect, useCallback } from 'react';
import {
  saveMonthlyRunalyze,
  getMonthlyRunalyzeHistory,
  formatSecondsToTime,
  parseTimeToSeconds,
  deleteMonthlyRunalyze
} from '../lib/runalyze';

/**
 * Componente per la registrazione e visualizzazione delle metriche fisiologiche Runalyze
 * Conforme alle specifiche del Laboratorio Self-Coaching PWA (Sezione 5.3)
 */
export default function RunalyzeMetrics() {
  // Mese corrente in formato YYYY-MM
  const getCurrentMonthStr = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  };

  // Stato storico metriche
  const [history, setHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [historyError, setHistoryError] = useState(null);

  // Stato form inserimento mensile
  const [formData, setFormData] = useState({
    month: getCurrentMonthStr(),
    effective_vo2max: '',
    pred_10k: '',
    pred_half: '',
    note: ''
  });
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(null);
  const [saveError, setSaveError] = useState(null);

  /**
   * Carica lo storico mensile da Supabase
   */
  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    setHistoryError(null);
    try {
      const records = await getMonthlyRunalyzeHistory(36);
      setHistory(records);
    } catch (err) {
      console.error('Errore nel caricamento storico Runalyze:', err);
      setHistoryError(err.message || 'Errore nel recupero dello storico');
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  /**
   * Gestione input form
   */
  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value
    }));
  };

  /**
   * Invio form mensile
   */
  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);
    setSaveSuccess(null);

    try {
      if (!formData.month) throw new Error('Seleziona il mese di riferimento.');

      // Validazione e parsing tempi
      const pred10kSec = formData.pred_10k ? parseTimeToSeconds(formData.pred_10k) : null;
      const predHalfSec = formData.pred_half ? parseTimeToSeconds(formData.pred_half) : null;

      if (formData.pred_10k && pred10kSec === 0) {
        throw new Error('Formato tempo 10 km non valido (usa MM:SS o HH:MM:SS, es. 52:30)');
      }
      if (formData.pred_half && predHalfSec === 0) {
        throw new Error('Formato tempo Mezza Maratona non valido (usa HH:MM:SS, es. 01:54:00)');
      }

      const payload = {
        month: formData.month,
        effective_vo2max: formData.effective_vo2max ? parseFloat(formData.effective_vo2max) : null,
        pred_10k_s: pred10kSec,
        pred_half_s: predHalfSec,
        note: formData.note?.trim() || null
      };

      await saveMonthlyRunalyze(payload);

      setSaveSuccess(`Metriche di ${formData.month} salvate con successo!`);
      await loadHistory();

      setTimeout(() => setSaveSuccess(null), 4000);
    } catch (err) {
      console.error('Errore salvataggio metriche Runalyze:', err);
      setSaveError(err.message || 'Errore durante il salvataggio');
    } finally {
      setSaving(false);
    }
  };

  /**
   * Eliminazione record mensile
   */
  const handleDelete = async (id, month) => {
    if (!window.confirm(`Vuoi davvero eliminare le metriche per il mese ${month}?`)) {
      return;
    }

    try {
      await deleteMonthlyRunalyze(id);
      await loadHistory();
    } catch (err) {
      alert(`Errore nella cancellazione: ${err.message}`);
    }
  };

  /**
   * Compila il form con un record selezionato dallo storico
   */
  const handleSelectRecord = (rec) => {
    setFormData({
      month: rec.month || getCurrentMonthStr(),
      effective_vo2max: rec.effective_vo2max != null ? String(rec.effective_vo2max) : '',
      pred_10k: rec.pred_10k_s ? formatSecondsToTime(rec.pred_10k_s) : '',
      pred_half: rec.pred_half_s ? formatSecondsToTime(rec.pred_half_s) : '',
      note: rec.note || ''
    });
    setSaveError(null);
    setSaveSuccess(null);
  };

  /**
   * Formatta YYYY-MM in italiano (es. Ottobre 2026)
   */
  const formatMonthName = (monthStr) => {
    if (!monthStr) return '';
    const [y, m] = monthStr.split('-').map(Number);
    const dateObj = new Date(Date.UTC(y, m - 1, 1, 12, 0, 0));
    const label = new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric' }).format(dateObj);
    return label.charAt(0).toUpperCase() + label.slice(1);
  };

  return (
    <div className="space-y-8">
      {/* Header esplicativo */}
      <div className="card-theme p-5 md:p-6 transition-all hover:shadow-md">
        <div className="flex items-center space-x-2">
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-primary"></span>
          <h2 className="text-lg md:text-xl font-bold text-main">
            Runalyze (Metriche Fisiologiche Mensili)
          </h2>
        </div>
        <p className="text-xs md:text-sm text-muted mt-1.5 leading-relaxed max-w-2xl">
          Registra l'Effective VO2max e le proiezioni cronometriche calcolate da Runalyze ogni mese.
          Questi valori permettono al sistema di verificare la progressione longitudinale del potenziale aerobico
          e calibrare i ritmi target delle sedute.
        </p>
      </div>

      {/* Grid: Form inserimento + Card Storico */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Form inserimento mensile (5 colonne su desktop) */}
        <div className="lg:col-span-5 card-theme p-5 md:p-6 transition-all hover:shadow-md">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-main uppercase tracking-wider">
              Registra Mese
            </h3>
            <span className="text-[10px] text-muted font-semibold uppercase">
              Aggiornamento Mensile
            </span>
          </div>

          {saveSuccess && (
            <div className="mb-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs p-3 rounded-xl flex items-center space-x-2">
              <svg className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
              </svg>
              <span>{saveSuccess}</span>
            </div>
          )}

          {saveError && (
            <div className="mb-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 text-xs p-3 rounded-xl flex items-center space-x-2">
              <svg className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
              </svg>
              <span>{saveError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Mese */}
            <div>
              <label className="block text-xs font-semibold text-muted mb-1">
                Mese di Riferimento <span className="text-primary">*</span>
              </label>
              <input
                type="month"
                name="month"
                value={formData.month}
                onChange={handleInputChange}
                required
                className="input-theme text-main w-full"
              />
            </div>

            {/* Effective VO2max */}
            <div>
              <label className="block text-xs font-semibold text-muted mb-1">
                Effective VO2max (Runalyze)
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.1"
                  min="15"
                  max="90"
                  name="effective_vo2max"
                  placeholder="es. 46.5"
                  value={formData.effective_vo2max}
                  onChange={handleInputChange}
                  className="input-theme text-main w-full"
                />
                <span className="absolute right-3 top-2.5 text-xs font-bold text-muted">
                  ml/kg/min
                </span>
              </div>
              <p className="text-[10px] text-muted mt-1">
                Valore effettivo calcolato sull'efficienza cardiaca e passo
              </p>
            </div>

            {/* Previsione 10 km */}
            <div>
              <label className="block text-xs font-semibold text-muted mb-1">
                Previsione 10 km (MM:SS o HH:MM:SS)
              </label>
              <input
                type="text"
                name="pred_10k"
                placeholder="es. 52:30"
                value={formData.pred_10k}
                onChange={handleInputChange}
                className="input-theme text-main w-full"
              />
            </div>

            {/* Previsione Mezza Maratona */}
            <div>
              <label className="block text-xs font-semibold text-muted mb-1">
                Previsione Mezza Maratona (HH:MM:SS)
              </label>
              <input
                type="text"
                name="pred_half"
                placeholder="es. 01:54:00"
                value={formData.pred_half}
                onChange={handleInputChange}
                className="input-theme text-main w-full"
              />
            </div>

            {/* Note */}
            <div>
              <label className="block text-xs font-semibold text-muted mb-1">
                Note del Mese
              </label>
              <textarea
                name="note"
                rows="2"
                placeholder="es. Mese con ottimo carico, sensazione di facilità aerobica in crescita"
                value={formData.note}
                onChange={handleInputChange}
                className="input-theme text-main w-full resize-none"
              ></textarea>
            </div>

            {/* Bottone Salva */}
            <button
              type="submit"
              disabled={saving}
              className="btn-primary w-full py-2.5 text-xs md:text-sm flex items-center justify-center space-x-2"
            >
              {saving ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              ) : (
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" />
                </svg>
              )}
              <span>Salva Metriche Mese</span>
            </button>
          </form>
        </div>

        {/* Tabella Storico Mensile (7 colonne su desktop) */}
        <div className="lg:col-span-7 card-theme p-5 md:p-6 transition-all hover:shadow-md flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-main uppercase tracking-wider">
                Storico Mensile Runalyze
              </h3>
              <span className="text-xs text-muted font-semibold">
                {history.length} {history.length === 1 ? 'rilevazione' : 'rilevazioni'}
              </span>
            </div>

            {historyError && (
              <div className="mb-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 text-xs p-3.5 rounded-xl">
                {historyError}
              </div>
            )}

            {/* Skeleton */}
            {loadingHistory && (
              <div className="space-y-3">
                {[...Array(4)].map((_, i) => (
                  <div key={i} className="h-16 card-inner animate-pulse rounded-xl"></div>
                ))}
              </div>
            )}

            {/* Empty state */}
            {!loadingHistory && history.length === 0 && (
              <div className="text-center py-12 px-4 border border-dashed border-border rounded-2xl space-y-2">
                <p className="text-sm font-semibold text-muted">
                  Nessuna metrica mensile registrata.
                </p>
                <p className="text-xs text-muted max-w-sm mx-auto">
                  Inserisci le stime di Runalyze per il mese in corso per iniziare a tracciare la tua curva di forma.
                </p>
              </div>
            )}

            {/* Tabella Storico */}
            {!loadingHistory && history.length > 0 && (
              <div className="overflow-x-auto border border-border rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-100/90 dark:bg-slate-800/90 border-b border-border text-muted font-bold uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="py-2.5 px-3">Mese</th>
                      <th className="py-2.5 px-3">VO2max</th>
                      <th className="py-2.5 px-3">Prev. 10 km</th>
                      <th className="py-2.5 px-3">Prev. Mezza</th>
                      <th className="py-2.5 px-3">Note</th>
                      <th className="py-2.5 px-2 text-right">Azioni</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-main">
                    {history.map((rec) => (
                      <tr key={rec.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className="font-bold text-main block">
                            {formatMonthName(rec.month)}
                          </span>
                          <span className="text-[10px] text-muted font-mono">
                            {rec.month}
                          </span>
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          {rec.effective_vo2max != null ? (
                            <span className="font-extrabold text-primary bg-primary/10 border border-primary/20 px-2 py-0.5 rounded-lg text-xs">
                              {rec.effective_vo2max}
                            </span>
                          ) : (
                            <span className="text-muted">-</span>
                          )}
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap font-medium text-main">
                          {rec.pred_10k_s ? formatSecondsToTime(rec.pred_10k_s) : '-'}
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap font-medium text-main">
                          {rec.pred_half_s ? formatSecondsToTime(rec.pred_half_s) : '-'}
                        </td>

                        <td className="py-3 px-3 max-w-[140px] truncate text-muted text-[11px]" title={rec.note || ''}>
                          {rec.note || '-'}
                        </td>

                        <td className="py-3 px-2 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end space-x-1">
                            <button
                              onClick={() => handleSelectRecord(rec)}
                              title="Carica nel form"
                              className="p-1 text-muted hover:text-main hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer transition-colors"
                            >
                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                              </svg>
                            </button>
                            <button
                              onClick={() => handleDelete(rec.id, rec.month)}
                              title="Elimina"
                              className="p-1 text-muted hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer transition-colors"
                            >
                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-border text-[11px] text-muted flex items-center justify-between">
            <span>Fonte: Tabella Supabase <code>external_monthly</code></span>
            <span>Unità: VO2max ml/kg/min</span>
          </div>
        </div>
      </div>
    </div>
  );
}
