import React, { useState, useEffect } from 'react';
import { 
  X, 
  Layers, 
  Calendar, 
  ShieldCheck, 
  Zap, 
  Plus, 
  Trash2, 
  Edit3, 
  Check, 
  AlertCircle,
  Clock,
  Sparkles
} from 'lucide-react';
import { 
  getPhasesList, 
  createPhase, 
  updatePhase, 
  deletePhase, 
  getActivePhase, 
  formatPhaseRulesMode, 
  validatePhaseDates 
} from '../../lib/phasesService';
import { getLocalDateStr, formatDateItalian, addDays } from '../../lib/dateUtils';

/**
 * PhasesManagerModal - Gestione Linea Temporale Fasi di Periodizzazione
 * Design Bolt Athletic v2: Mobile-First (390px - 430px), tema dinamico CSS
 */
export default function PhasesManagerModal({ onClose, onPhaseChanged }) {
  const [phases, setPhases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingPhaseId, setEditingPhaseId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  // Form state
  const [formData, setFormData] = useState({
    name: '',
    start_date: getLocalDateStr(new Date()),
    end_date: addDays(getLocalDateStr(new Date()), 28),
    rules_mode: 'full',
    notes: ''
  });

  const todayStr = getLocalDateStr(new Date());

  const fetchPhases = async () => {
    setLoading(true);
    try {
      const data = await getPhasesList();
      setPhases(data || []);
    } catch (err) {
      console.error('Errore caricamento fasi:', err);
      setErrorMsg('Impossibile caricare le fasi di periodizzazione.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPhases();
  }, []);

  const resetForm = () => {
    setFormData({
      name: '',
      start_date: todayStr,
      end_date: addDays(todayStr, 28),
      rules_mode: 'full',
      notes: ''
    });
    setEditingPhaseId(null);
    setShowAddForm(false);
    setErrorMsg(null);
  };

  const handleEditClick = (phase) => {
    setFormData({
      name: phase.name || '',
      start_date: phase.start_date || todayStr,
      end_date: phase.end_date || addDays(todayStr, 28),
      rules_mode: phase.rules_mode || 'full',
      notes: phase.notes || ''
    });
    setEditingPhaseId(phase.id);
    setShowAddForm(true);
    setErrorMsg(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg(null);

    const check = validatePhaseDates(formData.start_date, formData.end_date);
    if (!check.valid) {
      setErrorMsg(check.error);
      return;
    }

    setSaving(true);
    try {
      if (editingPhaseId) {
        await updatePhase(editingPhaseId, formData);
      } else {
        await createPhase(formData);
      }
      await fetchPhases();
      resetForm();
      if (onPhaseChanged) onPhaseChanged();
    } catch (err) {
      console.error('Errore salvataggio fase:', err);
      setErrorMsg(err.message || 'Errore durante il salvataggio della fase.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (phaseId) => {
    const ok = window.confirm('Sei sicuro di voler eliminare questa fase? L\'operazione non è reversibile.');
    if (!ok) return;

    try {
      await deletePhase(phaseId);
      await fetchPhases();
      if (onPhaseChanged) onPhaseChanged();
    } catch (err) {
      alert(`Errore eliminazione: ${err.message}`);
    }
  };

  const activePhase = getActivePhase(phases, todayStr);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-fadeIn">
      <div 
        className="w-full max-w-[430px] max-h-[90vh] flex flex-col rounded-[24px] shadow-2xl overflow-hidden border"
        style={{ 
          background: 'var(--bg-app)', 
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-primary)'
        }}
      >
        {/* HEADER MODALE */}
        <div 
          className="flex items-center justify-between px-5 py-4 border-b shrink-0"
          style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-card)' }}
        >
          <div className="flex items-center gap-2.5">
            <div 
              className="flex h-9 w-9 items-center justify-center rounded-xl"
              style={{ background: 'var(--brand-primary-subtle)', color: 'var(--brand-primary)' }}
            >
              <Layers size={18} />
            </div>
            <div>
              <h2 className="font-condensed text-[20px] font-bold leading-tight">
                Fasi di Periodizzazione
              </h2>
              <p className="text-[10px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>
                Regole motore S1-S5 e calendario macrociclo
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 rounded-lg text-muted hover:text-main transition active:scale-95 cursor-pointer"
            aria-label="Chiudi"
          >
            <X size={19} />
          </button>
        </div>

        {/* CONTENUTO SCORREVOLE */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          
          {/* STATO FASE ATTIVA OGGI */}
          <div 
            className="rounded-[18px] p-3.5 border relative overflow-hidden"
            style={{ 
              background: activePhase ? 'var(--bg-card)' : 'var(--bg-card-elevated)',
              borderColor: activePhase ? 'var(--border-soft)' : 'var(--border-subtle)'
            }}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--text-tertiary)' }}>
                <Clock size={12} /> Fase Attuale (Oggi)
              </span>
              {activePhase ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  In Corso
                </span>
              ) : (
                <span className="text-[10px] font-semibold text-amber-400">
                  Nessuna fase definita
                </span>
              )}
            </div>

            {activePhase ? (
              <div className="mt-2">
                <h3 className="font-condensed text-[18px] font-bold" style={{ color: 'var(--text-primary)' }}>
                  {activePhase.name}
                </h3>
                <div className="flex items-center gap-2 mt-1 flex-wrap">
                  <span className="text-[11px] font-mono" style={{ color: 'var(--text-secondary)' }}>
                    {formatDateItalian(activePhase.start_date)} → {formatDateItalian(activePhase.end_date)}
                  </span>
                  <span 
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                      activePhase.rules_mode === 'only_reductions' 
                        ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30' 
                        : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                    }`}
                  >
                    {activePhase.rules_mode === 'only_reductions' ? (
                      <><ShieldCheck size={11} /> Solo Riduzioni</>
                    ) : (
                      <><Zap size={11} /> Regole Complete</>
                    )}
                  </span>
                </div>
                {activePhase.notes && (
                  <p className="text-[11px] mt-2 italic" style={{ color: 'var(--text-tertiary)' }}>
                    "{activePhase.notes}"
                  </p>
                )}
              </div>
            ) : (
              <p className="text-[11px] mt-1.5" style={{ color: 'var(--text-secondary)' }}>
                Nessuna fase copre la data di oggi ({formatDateItalian(todayStr)}). Viene applicata la modalità standard con regole complete.
              </p>
            )}
          </div>

          {/* PULSANTE AGGIUNGI FASE */}
          {!showAddForm && (
            <button
              onClick={() => {
                resetForm();
                setShowAddForm(true);
              }}
              className="w-full h-11 rounded-[16px] font-bold text-[12px] flex items-center justify-center gap-2 transition active:scale-[0.98] cursor-pointer"
              style={{ 
                background: 'var(--bg-card)', 
                border: '1px dashed var(--border-soft)',
                color: 'var(--brand-primary)' 
              }}
            >
              <Plus size={15} /> Nuova Fase di Periodizzazione
            </button>
          )}

          {/* FORM AGGIUNTA / MODIFICA FASE */}
          {showAddForm && (
            <form 
              onSubmit={handleSubmit}
              className="rounded-[20px] p-4 border space-y-3 animate-fadeIn"
              style={{ background: 'var(--bg-card)', borderColor: 'var(--border-soft)' }}
            >
              <div className="flex items-center justify-between pb-2 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                <span className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--text-primary)' }}>
                  {editingPhaseId ? 'Modifica Fase' : 'Crea Nuova Fase'}
                </span>
                <button 
                  type="button" 
                  onClick={resetForm}
                  className="text-[11px] font-semibold text-muted hover:text-main cursor-pointer"
                >
                  Annulla
                </button>
              </div>

              {errorMsg && (
                <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-[11px] flex items-center gap-2">
                  <AlertCircle size={14} className="shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Nome Fase */}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Nome Fase
                </label>
                <input
                  type="text"
                  required
                  placeholder="Es. Costruzione Invernale o Taper 10k"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl input-theme"
                />
              </div>

              {/* Date Inizio / Fine */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--text-secondary)' }}>
                    Data Inizio
                  </label>
                  <input
                    type="date"
                    required
                    value={formData.start_date}
                    onChange={(e) => setFormData({ ...formData, start_date: e.target.value })}
                    className="w-full px-2.5 py-2 text-xs rounded-xl input-theme font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--text-secondary)' }}>
                    Data Fine
                  </label>
                  <input
                    type="date"
                    required
                    value={formData.end_date}
                    onChange={(e) => setFormData({ ...formData, end_date: e.target.value })}
                    className="w-full px-2.5 py-2 text-xs rounded-xl input-theme font-mono"
                  />
                </div>
              </div>

              {/* Modalità Regole (Segmented Control) */}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                  Modalità Protocollo
                </label>
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl" style={{ background: 'var(--bg-elevated)' }}>
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, rules_mode: 'full' })}
                    className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-[11px] font-bold transition active:scale-95 cursor-pointer ${
                      formData.rules_mode === 'full' 
                        ? 'bg-emerald-500 text-white shadow-xs' 
                        : 'text-muted hover:text-main'
                    }`}
                  >
                    <Zap size={13} /> Regole Complete
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, rules_mode: 'only_reductions' })}
                    className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-[11px] font-bold transition active:scale-95 cursor-pointer ${
                      formData.rules_mode === 'only_reductions' 
                        ? 'bg-amber-500 text-white shadow-xs' 
                        : 'text-muted hover:text-main'
                    }`}
                  >
                    <ShieldCheck size={13} /> Solo Riduzioni
                  </button>
                </div>
                <p className="text-[10px] mt-1" style={{ color: 'var(--text-tertiary)' }}>
                  {formatPhaseRulesMode(formData.rules_mode).shortDesc}
                </p>
              </div>

              {/* Note */}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Note Strategiche (Opzionale)
                </label>
                <input
                  type="text"
                  placeholder="Es. Blocco 3+1 orientato al fondo lento"
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl input-theme"
                />
              </div>

              {/* Pulsante Azione */}
              <button
                type="submit"
                disabled={saving}
                className="w-full h-11 rounded-xl text-xs font-bold text-white transition active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2 shadow-sm"
                style={{ background: 'var(--brand-primary)' }}
              >
                {saving ? 'Salvataggio...' : (editingPhaseId ? 'Aggiorna Fase' : '✓ Salva Fase')}
              </button>
            </form>
          )}

          {/* LISTA TUTTE LE FASI ESISTENTI */}
          <div className="space-y-2">
            <span className="text-[10px] font-bold uppercase tracking-wider block" style={{ color: 'var(--text-tertiary)' }}>
              Cronologia Fasi ({phases.length})
            </span>

            {loading ? (
              <div className="p-4 text-center text-xs text-muted">Caricamento fasi...</div>
            ) : phases.length === 0 ? (
              <div 
                className="rounded-2xl p-4 text-center border text-xs"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
              >
                Nessuna fase presente nel calendario. Clicca su "Nuova Fase" per crearne una.
              </div>
            ) : (
              phases.map((p) => {
                const isCurrent = p.id === activePhase?.id;
                const isPast = p.end_date < todayStr;
                return (
                  <div 
                    key={p.id}
                    className="rounded-[18px] p-3.5 border transition-all"
                    style={{ 
                      background: isCurrent ? 'var(--bg-card)' : 'var(--bg-elevated)',
                      borderColor: isCurrent ? 'var(--brand-primary)' : 'var(--border-subtle)',
                      opacity: isPast ? 0.7 : 1
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h4 className="font-condensed text-[16px] font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                            {p.name}
                          </h4>
                          {isCurrent && (
                            <span className="px-1.5 py-0.5 rounded-full text-[9px] font-extrabold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                              ATTIVA
                            </span>
                          )}
                        </div>

                        <p className="text-[11px] font-mono mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                          {formatDateItalian(p.start_date)} → {formatDateItalian(p.end_date)}
                        </p>

                        <div className="flex items-center gap-2 mt-1.5">
                          <span 
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                              p.rules_mode === 'only_reductions'
                                ? 'bg-amber-500/15 text-amber-400'
                                : 'bg-emerald-500/15 text-emerald-400'
                            }`}
                          >
                            {p.rules_mode === 'only_reductions' ? <ShieldCheck size={11} /> : <Zap size={11} />}
                            {p.rules_mode === 'only_reductions' ? 'Solo Riduzioni' : 'Regole Complete'}
                          </span>
                        </div>

                        {p.notes && (
                          <p className="text-[10px] mt-1 italic text-muted truncate">
                            {p.notes}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => handleEditClick(p)}
                          className="p-1.5 rounded-lg text-muted hover:text-main transition active:scale-95 cursor-pointer"
                          title="Modifica fase"
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          onClick={() => handleDelete(p.id)}
                          className="p-1.5 rounded-lg text-rose-400 hover:text-rose-300 transition active:scale-95 cursor-pointer"
                          title="Elimina fase"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

        </div>

        {/* FOOTER MODALE */}
        <div 
          className="p-3 border-t text-center shrink-0"
          style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-card)' }}
        >
          <button
            onClick={onClose}
            className="w-full py-2.5 rounded-xl text-xs font-bold transition active:scale-[0.98] cursor-pointer"
            style={{ background: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
          >
            Chiudi
          </button>
        </div>
      </div>
    </div>
  );
}
