import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  Plus, 
  AlertTriangle, 
  CheckCircle, 
  Archive, 
  RotateCcw, 
  Trash2, 
  Edit3, 
  Sliders, 
  Sparkles,
  Info,
  ChevronRight,
  X
} from 'lucide-react';
import { 
  WORKOUT_CATEGORIES, 
  getShoesList, 
  saveShoe, 
  retireShoe, 
  reactivateShoe, 
  deleteShoe 
} from '../../lib/shoesService';

export default function ShoeMileageManager({ onShoeUpdated }) {
  const [shoes, setShoes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('active'); // 'active' | 'retired'
  
  // Stato modale form
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingShoe, setEditingShoe] = useState(null);

  // Campi form
  const [formName, setFormName] = useState('');
  const [formBrand, setFormBrand] = useState('');
  const [formInitialKm, setFormInitialKm] = useState(0);
  const [formAlertKm, setFormAlertKm] = useState(750);
  const [formRole, setFormRole] = useState('daily');
  const [formStartDate, setFormStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [formSelectedTypes, setFormSelectedTypes] = useState(['easy_recovery', 'all_others']);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const loadShoesData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getShoesList({ includeRetired: true });
      setShoes(data);
    } catch (err) {
      console.error('Errore nel caricamento delle scarpe:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadShoesData();
  }, [loadShoesData]);

  // Filtro scarpe
  const activeShoes = useMemo(() => shoes.filter(s => s.is_active !== false), [shoes]);
  const retiredShoes = useMemo(() => shoes.filter(s => s.is_active === false), [shoes]);

  // Scarpe che hanno superato la soglia (alert critico)
  const exceededShoes = useMemo(() => activeShoes.filter(s => s.is_exceeded), [activeShoes]);

  // Totale km calcolati su tutte le scarpe
  const totalKmAll = useMemo(() => {
    return shoes.reduce((acc, s) => acc + (s.total_km || 0), 0).toFixed(1);
  }, [shoes]);

  const openAddModal = () => {
    setEditingShoe(null);
    setFormName('');
    setFormBrand('');
    setFormInitialKm(0);
    setFormAlertKm(750);
    setFormRole(activeShoes.length === 0 ? 'daily' : 'dynamic');
    setFormStartDate(new Date().toISOString().slice(0, 10));
    // Se è la prima scarpa, default per tutti gli allenamenti
    if (activeShoes.length === 0) {
      setFormSelectedTypes(['easy_recovery', 'long_run', 'all_others']);
    } else {
      setFormSelectedTypes(['intervals_quality', 'tempo']);
    }
    setFormError('');
    setIsModalOpen(true);
  };

  const openEditModal = (shoe) => {
    setEditingShoe(shoe);
    setFormName(shoe.name || '');
    setFormBrand(shoe.brand || '');
    setFormInitialKm(shoe.initial_km || 0);
    setFormAlertKm(shoe.alert_km || 800);
    setFormRole(shoe.role || 'daily');
    setFormStartDate(shoe.start_date || new Date().toISOString().slice(0, 10));
    setFormSelectedTypes(Array.isArray(shoe.default_for_types) ? shoe.default_for_types : []);
    setFormError('');
    setIsModalOpen(true);
  };

  const handleToggleType = (typeId) => {
    setFormSelectedTypes(prev => {
      if (prev.includes(typeId)) {
        return prev.filter(t => t !== typeId);
      } else {
        return [...prev, typeId];
      }
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!formName.trim()) {
      setFormError('Inserisci il nome del modello di scarpa.');
      return;
    }
    const alertKmNum = Number(formAlertKm);
    if (isNaN(alertKmNum) || alertKmNum <= 0) {
      setFormError('Inserisci una soglia chilometrica valida (es. 600 o 800 km).');
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      await saveShoe({
        id: editingShoe?.id,
        name: formName.trim(),
        brand: formBrand.trim(),
        initial_km: Number(formInitialKm) || 0,
        alert_km: alertKmNum,
        role: formRole,
        start_date: formStartDate,
        default_for_types: formSelectedTypes,
        is_active: editingShoe ? editingShoe.is_active : true
      });

      setIsModalOpen(false);
      await loadShoesData();
      if (onShoeUpdated) onShoeUpdated();
    } catch (err) {
      setFormError(err.message || 'Errore durante il salvataggio della scarpa.');
    } finally {
      setSaving(false);
    }
  };

  const handleRetire = async (shoeId, shoeName) => {
    const confirm = window.confirm(`Vuoi dismettere "${shoeName}"? La scarpa verrà spostata nell'archivio storico e non sarà più assegnata ai nuovi allenamenti.`);
    if (!confirm) return;

    try {
      await retireShoe(shoeId);
      await loadShoesData();
      if (onShoeUpdated) onShoeUpdated();
    } catch (err) {
      alert(`Errore nella dismissione: ${err.message}`);
    }
  };

  const handleReactivate = async (shoeId) => {
    try {
      await reactivateShoe(shoeId);
      await loadShoesData();
      if (onShoeUpdated) onShoeUpdated();
    } catch (err) {
      alert(`Errore nella riattivazione: ${err.message}`);
    }
  };

  const handleDelete = async (shoeId, shoeName) => {
    const confirm = window.confirm(`Sei sicuro di voler eliminare definitivamente "${shoeName}"?`);
    if (!confirm) return;

    try {
      await deleteShoe(shoeId);
      await loadShoesData();
      if (onShoeUpdated) onShoeUpdated();
    } catch (err) {
      alert(`Errore nell'eliminazione: ${err.message}`);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Header con KPI e Pulsante Nuovo */}
      <div className="card-theme p-5 md:p-6 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center space-x-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center text-2xl font-bold shadow-inner">
              👟
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-primary">Attrezzatura & Usura</span>
                {exceededShoes.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-500/20 text-rose-500 border border-rose-500/30">
                    {exceededShoes.length} DA CAMBIARE
                  </span>
                )}
              </div>
              <h1 className="text-xl md:text-2xl font-black text-main leading-tight mt-0.5">
                Chilometraggio Scarpe
              </h1>
              <p className="text-xs text-muted">
                Calcolo automatico da attività, associazione per tipologia e alert per il cambio modello.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openAddModal}
            className="btn-primary py-2.5 px-4 rounded-xl text-xs font-bold flex items-center space-x-2 shadow-md cursor-pointer transition-transform active:scale-[0.98]"
          >
            <Plus className="w-4 h-4" />
            <span>Aggiungi Scarpa</span>
          </button>
        </div>

        {/* 3 Metric Mini Cards */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3 pt-2">
          <div className="p-3 card-inner rounded-xl space-y-1">
            <span className="text-[10px] font-bold text-muted uppercase tracking-wider block">In Rotazione</span>
            <div className="text-xl font-condensed font-black text-main">
              {activeShoes.length}
            </div>
          </div>
          <div className="p-3 card-inner rounded-xl space-y-1">
            <span className="text-[10px] font-bold text-muted uppercase tracking-wider block">Km Tracciati</span>
            <div className="text-xl font-condensed font-black text-primary">
              {totalKmAll} <span className="text-xs font-sans font-bold text-muted">km</span>
            </div>
          </div>
          <div className="p-3 card-inner rounded-xl space-y-1">
            <span className="text-[10px] font-bold text-muted uppercase tracking-wider block">Dismesse</span>
            <div className="text-xl font-condensed font-black text-tertiary">
              {retiredShoes.length}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Banner di Allerta Critico per Scarpe Oltre Soglia */}
      {exceededShoes.length > 0 && (
        <div className="p-4 sm:p-5 rounded-2xl bg-rose-500/10 border border-rose-500/30 space-y-3 animate-fadeIn">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-6 h-6 text-rose-500 shrink-0 mt-0.5" />
            <div className="space-y-1 flex-1">
              <h3 className="text-sm font-black text-rose-500 uppercase tracking-wide">
                Alert Sostituzione Scarpe Attivo
              </h3>
              <p className="text-xs text-main">
                {exceededShoes.length === 1 
                  ? `La scarpa "${exceededShoes[0].name}" ha raggiunto la soglia massima di chilometraggio configurata (${exceededShoes[0].total_km} / ${exceededShoes[0].alert_km} km).`
                  : `${exceededShoes.length} paia di scarpe hanno superato la soglia di sicurezza chilometrica.`
                }
              </p>
              <p className="text-[11px] text-muted leading-relaxed">
                Dopo questa soglia, la schiuma ammortizzante perde le sue proprietà elastiche, aumentando l'impatto sul tendine d'Achille e le ginocchia. Si consiglia vivamente di sostituirle e dismetterle.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1 border-t border-rose-500/20">
            {exceededShoes.map(shoe => (
              <button
                key={shoe.id}
                type="button"
                onClick={() => handleRetire(shoe.id, shoe.name)}
                className="py-1.5 px-3 rounded-lg text-xs font-bold bg-rose-500 text-white hover:bg-rose-600 transition-all flex items-center space-x-1.5 cursor-pointer shadow-sm active:scale-[0.98]"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>Dismetti {shoe.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 3. Riepilogo Associazione Automatica per Tipologia (se ci sono 2 o più scarpe attive) */}
      {activeShoes.length >= 2 && (
        <div className="card-theme p-4 md:p-5 space-y-3">
          <div className="flex items-center space-x-2">
            <Sparkles className="w-4 h-4 text-amber-500" />
            <h2 className="text-xs font-black uppercase tracking-wider text-main">
              Regole di Assegnazione Automatica agli Allenamenti
            </h2>
          </div>
          <p className="text-[11px] text-muted">
            Quando registri o sincronizzi un allenamento, la scarpa viene associata automaticamente in base alla categoria. Puoi sempre modificarla prima o dopo la seduta.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 pt-1">
            {WORKOUT_CATEGORIES.map(cat => {
              const assigned = activeShoes.find(s => {
                const types = Array.isArray(s.default_for_types) ? s.default_for_types : [];
                return types.includes(cat.id);
              });
              const fallbackShoe = activeShoes.find(s => {
                const types = Array.isArray(s.default_for_types) ? s.default_for_types : [];
                return types.includes('all_others');
              }) || activeShoes[0];

              const currentShoe = assigned || fallbackShoe;

              return (
                <div key={cat.id} className="p-2.5 card-inner rounded-xl flex items-center justify-between gap-2">
                  <div className="flex items-center space-x-2 min-w-0">
                    <span className="text-base shrink-0">{cat.icon}</span>
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold text-muted block truncate">{cat.label}</span>
                      <span className="text-xs font-extrabold text-main block truncate">
                        {currentShoe?.name || 'Nessuna'}
                      </span>
                    </div>
                  </div>
                  {assigned && (
                    <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-primary/10 text-primary shrink-0">
                      dedicata
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. Switcher Tab: Attive vs Dismesse */}
      <div className="flex card-inner p-1 rounded-2xl border border-border">
        <button
          type="button"
          onClick={() => setActiveTab('active')}
          className={`flex-1 py-2.5 rounded-xl font-bold text-xs transition-all flex items-center justify-center space-x-1.5 cursor-pointer ${
            activeTab === 'active'
              ? 'bg-primary text-white shadow-sm'
              : 'text-muted hover:text-main'
          }`}
        >
          <span>👟 In Rotazione ({activeShoes.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('retired')}
          className={`flex-1 py-2.5 rounded-xl font-bold text-xs transition-all flex items-center justify-center space-x-1.5 cursor-pointer ${
            activeTab === 'retired'
              ? 'bg-primary text-white shadow-sm'
              : 'text-muted hover:text-main'
          }`}
        >
          <span>📦 Archivio Dismesse ({retiredShoes.length})</span>
        </button>
      </div>

      {/* 5. Elenco Scarpe */}
      {loading ? (
        <div className="py-12 text-center text-muted text-xs animate-pulse">
          Caricamento scarpe e calcolo chilometraggio in corso...
        </div>
      ) : activeTab === 'active' ? (
        activeShoes.length === 0 ? (
          <div className="card-theme p-8 text-center space-y-3">
            <div className="text-4xl">👟</div>
            <h3 className="text-sm font-bold text-main">Nessuna scarpa attiva in rotazione</h3>
            <p className="text-xs text-muted max-w-sm mx-auto">
              Aggiungi le tue scarpe per iniziare a tracciarne il consumo chilometrico e ricevere notifiche automatiche prima dell'usura completa.
            </p>
            <button
              type="button"
              onClick={openAddModal}
              className="btn-primary py-2 px-4 rounded-xl text-xs font-bold inline-flex items-center space-x-2 mt-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Aggiungi la prima scarpa</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeShoes.map(shoe => {
              const isExceeded = shoe.is_exceeded;
              const isWarning = shoe.is_warning;
              const barColor = isExceeded 
                ? 'bg-rose-500' 
                : isWarning 
                  ? 'bg-amber-500' 
                  : 'bg-emerald-500';

              return (
                <div 
                  key={shoe.id} 
                  className={`card-theme p-4 md:p-5 space-y-4 transition-all hover:shadow-md relative overflow-hidden ${
                    isExceeded ? 'border-rose-500/40' : isWarning ? 'border-amber-500/30' : ''
                  }`}
                >
                  {/* Top Bar Card */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {shoe.brand && (
                          <span className="text-[10px] font-black uppercase text-muted tracking-wider">
                            {shoe.brand}
                          </span>
                        )}
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded uppercase" style={{ background: 'var(--bg-card-elevated)', color: 'var(--text-tertiary)' }}>
                          {shoe.role === 'dynamic' ? 'Qualità & Gare' : shoe.role === 'race' ? 'Solo Gara' : 'Daily Trainer'}
                        </span>
                        {isExceeded && (
                          <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-500 border border-rose-500/30">
                            CAMBIO CONSIGLIATO
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-extrabold text-main truncate mt-0.5">
                        {shoe.name}
                      </h3>
                    </div>

                    <div className="flex items-center space-x-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(shoe)}
                        title="Modifica scarpa"
                        className="p-1.5 rounded-lg text-muted hover:text-main hover:bg-neutral-500/10 transition-colors cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRetire(shoe.id, shoe.name)}
                        title="Dismetti scarpa"
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                      >
                        <Archive className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Metriche Km & Barra Progresso */}
                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between">
                      <div className="flex items-baseline gap-1">
                        <span className="font-condensed text-2xl font-black text-main">
                          {shoe.total_km}
                        </span>
                        <span className="text-xs font-bold text-muted">/ {shoe.alert_km} km</span>
                      </div>
                      <div className="text-right">
                        <span className={`font-condensed text-base font-bold ${
                          isExceeded ? 'text-rose-500' : isWarning ? 'text-amber-500' : 'text-emerald-500'
                        }`}>
                          {shoe.percent_used}%
                        </span>
                        <span className="text-[10px] text-muted block">
                          {shoe.remaining_km > 0 ? `${shoe.remaining_km} km restanti` : 'Soglia superata'}
                        </span>
                      </div>
                    </div>

                    {/* Progress Bar */}
                    <div className="w-full h-2 rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                      <div 
                        className={`h-full transition-all duration-500 rounded-full ${barColor}`}
                        style={{ width: `${Math.min(100, shoe.percent_used)}%` }}
                      />
                    </div>
                  </div>

                  {/* Tipologie collegate */}
                  {Array.isArray(shoe.default_for_types) && shoe.default_for_types.length > 0 && (
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold text-muted uppercase tracking-wider block">
                        Assegnata in automatico a:
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {shoe.default_for_types.map(tid => {
                          const cat = WORKOUT_CATEGORIES.find(c => c.id === tid);
                          return (
                            <span 
                              key={tid} 
                              className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-neutral-500/10 text-main flex items-center space-x-1"
                            >
                              <span>{cat?.icon || '👟'}</span>
                              <span>{cat?.label || tid}</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Footer Info */}
                  <div className="pt-2 border-t border-border flex items-center justify-between text-[11px] text-muted">
                    <span>{shoe.session_count || 0} sedute registrate</span>
                    <span>Ultimo uso: {shoe.last_used || shoe.start_date || 'n/d'}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* Tab Scarpe Dismesse / Archivio */
        retiredShoes.length === 0 ? (
          <div className="card-theme p-8 text-center text-muted text-xs">
            Nessuna scarpa dismessa nell'archivio storico.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {retiredShoes.map(shoe => (
              <div key={shoe.id} className="card-theme p-4 md:p-5 space-y-3 opacity-80 hover:opacity-100 transition-opacity">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-neutral-500/20 text-muted uppercase">
                        Dismessa
                      </span>
                    </div>
                    <h3 className="text-base font-extrabold text-main truncate mt-1">
                      {shoe.name}
                    </h3>
                  </div>

                  <div className="flex items-center space-x-1">
                    <button
                      type="button"
                      onClick={() => handleReactivate(shoe.id)}
                      title="Riattiva in rotazione"
                      className="p-1.5 rounded-lg text-emerald-500 hover:bg-emerald-500/10 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(shoe.id, shoe.name)}
                      title="Elimina definitivamente"
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex items-baseline justify-between text-xs text-muted">
                  <span>Km totali percorsi:</span>
                  <span className="font-condensed text-lg font-bold text-main">{shoe.total_km} km</span>
                </div>

                <div className="pt-2 border-t border-border flex items-center justify-between text-[11px] text-muted">
                  <span>{shoe.session_count || 0} sedute storiche</span>
                  <button
                    type="button"
                    onClick={() => handleReactivate(shoe.id)}
                    className="text-primary font-bold hover:underline cursor-pointer"
                  >
                    Riporta in rotazione
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {/* 6. Modale Aggiungi / Modifica Scarpa */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
          <div className="card-theme max-w-lg w-full p-5 md:p-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl rounded-2xl border border-border">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <span className="text-xl">👟</span>
                <h3 className="text-base md:text-lg font-black text-main">
                  {editingShoe ? 'Modifica Scarpa' : 'Aggiungi Nuova Scarpa'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-full text-muted hover:text-main hover:bg-neutral-500/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs font-semibold">
                {formError}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              {/* Nome & Brand */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase text-muted tracking-wider block">
                    Modello Scarpa *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="es. Nike Pegasus 40"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    className="w-full input-theme py-2 px-3 text-xs rounded-xl"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase text-muted tracking-wider block">
                    Brand / Produttore
                  </label>
                  <input
                    type="text"
                    placeholder="es. Nike, Asics, Saucony..."
                    value={formBrand}
                    onChange={(e) => setFormBrand(e.target.value)}
                    className="w-full input-theme py-2 px-3 text-xs rounded-xl"
                  />
                </div>
              </div>

              {/* Km Iniziali & Soglia Alert Km */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase text-muted tracking-wider block">
                    Km Iniziali Già Percorsi
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={formInitialKm}
                    onChange={(e) => setFormInitialKm(Number(e.target.value))}
                    className="w-full input-theme py-2 px-3 text-xs rounded-xl font-condensed font-bold"
                  />
                  <p className="text-[10px] text-muted">Imposta &gt; 0 se la scarpa è già stata usata in precedenza.</p>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase text-muted tracking-wider block">
                    Soglia Alert Cambio (Km) *
                  </label>
                  <input
                    type="number"
                    min="100"
                    max="2000"
                    step="50"
                    required
                    value={formAlertKm}
                    onChange={(e) => setFormAlertKm(Number(e.target.value))}
                    className="w-full input-theme py-2 px-3 text-xs rounded-xl font-condensed font-bold text-primary"
                  />
                  <div className="flex gap-1.5 pt-1">
                    {[600, 700, 800].map(val => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setFormAlertKm(val)}
                        className={`text-[10px] font-bold px-2 py-0.5 rounded cursor-pointer ${
                          formAlertKm === val ? 'bg-primary text-white' : 'bg-neutral-500/10 text-muted'
                        }`}
                      >
                        {val} km
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Ruolo Principale */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase text-muted tracking-wider block">
                  Ruolo Principale
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'daily', label: 'Daily Trainer', icon: '👟' },
                    { id: 'dynamic', label: 'Qualità & Tempo', icon: '⚡' },
                    { id: 'race', label: 'Gara & Crono', icon: '🏆' }
                  ].map(r => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setFormRole(r.id)}
                      className={`p-2 rounded-xl text-xs font-bold border transition-all text-center cursor-pointer ${
                        formRole === r.id
                          ? 'border-primary bg-primary/10 text-primary shadow-sm'
                          : 'border-border text-muted hover:text-main'
                      }`}
                    >
                      <div className="text-sm">{r.icon}</div>
                      <div className="text-[11px] mt-0.5">{r.label}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Assegnazione Automatica alle Tipologie di Allenamento */}
              <div className="space-y-2 pt-2 border-t border-border">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase text-main tracking-wider block">
                    Assegnazione Automatica per Allenamento
                  </label>
                  <span className="text-[10px] text-muted">Multi-selezione</span>
                </div>
                <p className="text-[11px] text-muted">
                  Seleziona le tipologie di sessione per le quali vuoi che questa scarpa venga scelta di default:
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {WORKOUT_CATEGORIES.map(cat => {
                    const isSelected = formSelectedTypes.includes(cat.id);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => handleToggleType(cat.id)}
                        className={`p-2.5 rounded-xl border text-left transition-all flex items-start space-x-2.5 cursor-pointer ${
                          isSelected
                            ? 'border-primary bg-primary/10 text-primary shadow-sm'
                            : 'border-border text-muted hover:text-main'
                        }`}
                      >
                        <span className="text-base shrink-0 mt-0.5">{cat.icon}</span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold leading-tight">{cat.label}</div>
                          <div className="text-[10px] opacity-75 truncate">{cat.description}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Data Inizio */}
              <div className="space-y-1 pt-1">
                <label className="text-[11px] font-bold uppercase text-muted tracking-wider block">
                  Data Primo Utilizzo
                </label>
                <input
                  type="date"
                  value={formStartDate}
                  onChange={(e) => setFormStartDate(e.target.value)}
                  className="w-full input-theme py-2 px-3 text-xs rounded-xl"
                />
              </div>

              {/* Bottoni Azione */}
              <div className="pt-3 border-t border-border flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="py-2.5 px-4 rounded-xl text-xs font-bold text-muted hover:text-main cursor-pointer"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-primary py-2.5 px-5 rounded-xl text-xs font-bold flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
                >
                  {saving ? (
                    <span>Salvataggio...</span>
                  ) : (
                    <>
                      <CheckCircle className="w-4 h-4" />
                      <span>{editingShoe ? 'Salva Modifiche' : 'Aggiungi Scarpa'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
