import React, { useState, useEffect } from 'react';

/**
 * Modale compatto e veloce per il Check-in del Risveglio (30 sec)
 * Conforme al design system Bolt Athletic v2:
 * - Mobile-first (tap target >= 44-48px)
 * - Light/Dark OLED ready
 * - Salvataggio istantaneo
 */
export default function MorningCheckinModal({ isOpen, onClose, initialData, onSave }) {
  const [sleepQ, setSleepQ] = useState(4);
  const [legs, setLegs] = useState(4);
  const [energy, setEnergy] = useState(4);
  const [painLevel, setPainLevel] = useState(0);
  const [painZone, setPainZone] = useState('');
  const [painAltersGait, setPainAltersGait] = useState(false);
  const [note, setNote] = useState('');
  const [hrv, setHrv] = useState('');
  const [rhr, setRhr] = useState('');
  const [showBiometrics, setShowBiometrics] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  useEffect(() => {
    setSaveError(null);
    if (initialData) {
      if (initialData.sleep_q != null) setSleepQ(initialData.sleep_q);
      if (initialData.legs != null) setLegs(initialData.legs);
      if (initialData.energy != null) setEnergy(initialData.energy);
      if (initialData.pain_level != null) setPainLevel(initialData.pain_level);
      if (initialData.pain_zone != null) setPainZone(initialData.pain_zone);
      if (initialData.pain_alters_gait != null) setPainAltersGait(initialData.pain_alters_gait);
      if (initialData.note != null) setNote(initialData.note);
      if (initialData.hrv != null) setHrv(String(initialData.hrv));
      if (initialData.rhr != null) setRhr(String(initialData.rhr));
    } else {
      // Default freschi
      setSleepQ(4);
      setLegs(4);
      setEnergy(4);
      setPainLevel(0);
      setPainZone('');
      setPainAltersGait(false);
      setNote('');
      setHrv('');
      setRhr('');
    }
  }, [initialData, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    setSaving(true);
    setSaveError(null);
    try {
      await onSave({
        sleep_q: Number(sleepQ),
        legs: Number(legs),
        energy: Number(energy),
        pain_level: Number(painLevel),
        pain_zone: painLevel > 0 ? painZone : null,
        pain_alters_gait: painLevel > 0 ? Boolean(painAltersGait) : false,
        note: note.trim() || null,
        hrv: hrv.trim() ? Number(hrv) : null,
        rhr: rhr.trim() ? Number(rhr) : null
      });
      onClose();
    } catch (err) {
      console.error('Errore salvataggio check-in:', err);
      setSaveError(err?.message || 'Impossibile salvare il check-in. Controlla i valori inseriti.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickSubmit = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      await onSave({
        sleep_q: 4,
        legs: 4,
        energy: 4,
        pain_level: 0,
        pain_zone: null,
        pain_alters_gait: false,
        note: 'Check-in rapido: sensazioni ottimali (1-tap)',
        hrv: null,
        rhr: null
      });
      onClose();
    } catch (err) {
      console.error('Errore salvataggio check-in rapido:', err);
      setSaveError(err?.message || 'Impossibile salvare il check-in rapido.');
    } finally {
      setSaving(false);
    }
  };

  const PAIN_ZONES = [
    'Polpaccio',
    "Tendine d'Achille",
    'Ginocchio',
    'Bandelletta',
    'Fascia plantare',
    'Tibia',
    'Schiena',
    'Altro'
  ];

  const ratingOptions = [
    { val: 1, label: '1' },
    { val: 2, label: '2' },
    { val: 3, label: '3' },
    { val: 4, label: '4' },
    { val: 5, label: '5' }
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="morning-checkin-title"
      className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 z-50 animate-fadeIn"
    >
      <div className="card-theme rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 max-w-md w-full shadow-2xl max-h-[92vh] overflow-y-auto space-y-4">
        
        {/* Header Modale */}
        <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center space-x-2">
            <span className="text-2xl leading-none">🌅</span>
            <div>
              <h3 id="morning-checkin-title" className="text-base font-black text-main">
                Check-in del Risveglio
              </h3>
              <p className="text-[11px] text-muted font-medium">
                Bastano 30 secondi per calibrare i consigli del coach
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-muted hover:text-main card-inner cursor-pointer active:scale-95"
            aria-label="Chiudi finestra"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          
          {/* Scorciatoia 1-Tap: Sto bene */}
          <div 
            className="p-3 rounded-2xl border flex items-center justify-between gap-3"
            style={{ 
              background: 'rgba(16, 185, 129, 0.08)', 
              borderColor: 'rgba(16, 185, 129, 0.25)' 
            }}
          >
            <div>
              <span className="text-xs font-black block text-emerald-600 dark:text-emerald-400">
                ⚡ Check-in Lampo (1-Tap)
              </span>
              <span className="text-[10px] text-muted font-medium">
                Sonno buono, gambe fresche, zero dolore
              </span>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={handleQuickSubmit}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition active:scale-95 cursor-pointer shadow-xs shrink-0 disabled:opacity-50"
            >
              {saving ? '...' : 'Sto Bene ✓'}
            </button>
          </div>

          <div className="relative flex items-center justify-center my-1">
            <div className="border-t w-full" style={{ borderColor: 'var(--border-subtle)' }} />
            <span className="bg-card px-2 text-[10px] uppercase font-bold text-muted absolute">
              Oppure personalizza
            </span>
          </div>
          
          {/* 1. Qualità del Sonno */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <label className="text-xs font-bold text-main flex items-center space-x-1.5">
                <span>😴</span>
                <span>Qualità del Sonno</span>
              </label>
              <span className="text-[11px] font-extrabold text-primary">
                {sleepQ === 1 && 'Scarso / Insonne'}
                {sleepQ === 2 && 'Irrequieto'}
                {sleepQ === 3 && 'Discreto / Medio'}
                {sleepQ === 4 && 'Buono / Riposato'}
                {sleepQ === 5 && 'Eccellente / Profondo'}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {ratingOptions.map(({ val }) => (
                <button
                  key={`sleep-${val}`}
                  type="button"
                  onClick={() => setSleepQ(val)}
                  className={`min-h-[48px] rounded-xl font-black text-sm transition-all cursor-pointer active:scale-95 flex items-center justify-center ${
                    sleepQ === val
                      ? 'btn-primary'
                      : 'btn-secondary'
                  }`}
                >
                  {val}
                </button>
              ))}
            </div>
          </div>

          {/* 2. Sensazione Gambe */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <label className="text-xs font-bold text-main flex items-center space-x-1.5">
                <span>🦵</span>
                <span>Sensazione Gambe</span>
              </label>
              <span className="text-[11px] font-extrabold text-primary">
                {legs === 1 && 'Pesantissime / Doloranti'}
                {legs === 2 && 'Appesantite'}
                {legs === 3 && 'Normali'}
                {legs === 4 && 'Reattive'}
                {legs === 5 && 'Freschissime'}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {ratingOptions.map(({ val }) => (
                <button
                  key={`legs-${val}`}
                  type="button"
                  onClick={() => setLegs(val)}
                  className={`min-h-[48px] rounded-xl font-black text-sm transition-all cursor-pointer active:scale-95 flex items-center justify-center ${
                    legs === val
                      ? 'btn-primary'
                      : 'btn-secondary'
                  }`}
                >
                  {val}
                </button>
              ))}
            </div>
          </div>

          {/* 3. Livello di Energia */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <label className="text-xs font-bold text-main flex items-center space-x-1.5">
                <span>⚡</span>
                <span>Livello di Energia Generale</span>
              </label>
              <span className="text-[11px] font-extrabold text-primary">
                {energy === 1 && 'Svuotato / Esausto'}
                {energy === 2 && 'Bassa'}
                {energy === 3 && 'Discreta / Normale'}
                {energy === 4 && 'Buona / Pronto'}
                {energy === 5 && 'Piena / Al Top'}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {ratingOptions.map(({ val }) => (
                <button
                  key={`energy-${val}`}
                  type="button"
                  onClick={() => setEnergy(val)}
                  className={`min-h-[48px] rounded-xl font-black text-sm transition-all cursor-pointer active:scale-95 flex items-center justify-center ${
                    energy === val
                      ? 'btn-primary'
                      : 'btn-secondary'
                  }`}
                >
                  {val}
                </button>
              ))}
            </div>
          </div>

          {/* 4. Dolore / Fastidio Muscolo-Scheletrico (0-10) */}
          <div className="card-inner p-3.5 space-y-3">
            <div className="flex justify-between items-center">
              <label className="text-xs font-bold text-main flex items-center space-x-1.5">
                <span>🩹</span>
                <span>Dolore o Fastidio</span>
              </label>
              <span className={`text-xs font-black px-2 py-0.5 rounded-lg border ${
                painLevel === 0
                  ? 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : painLevel < 3
                  ? 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300'
                  : 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 animate-pulse'
              }`}>
                {painLevel === 0 ? 'Nessun dolore (0/10)' : `${painLevel}/10`}
              </span>
            </div>

            {/* Griglia rapida 0-10 */}
            <div className="grid grid-cols-6 gap-1 sm:grid-cols-11">
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                <button
                  key={`pain-${num}`}
                  type="button"
                  onClick={() => setPainLevel(num)}
                  className={`min-h-[44px] rounded-lg font-bold text-xs transition-all cursor-pointer active:scale-95 flex items-center justify-center ${
                    painLevel === num
                      ? num === 0
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : num < 3
                        ? 'bg-amber-500 text-white shadow-sm'
                        : 'bg-rose-600 text-white shadow-sm'
                      : 'btn-secondary'
                  }`}
                >
                  {num}
                </button>
              ))}
            </div>

            {/* Dettagli dolore se > 0 */}
            {painLevel > 0 && (
              <div className="space-y-2.5 pt-2 border-t border-border animate-fadeIn">
                <span className="text-[11px] font-bold text-muted block">
                  Zona del fastidio:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {PAIN_ZONES.map((zone) => (
                    <button
                      key={zone}
                      type="button"
                      onClick={() => setPainZone(zone)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer active:scale-95 transition-all ${
                        painZone === zone
                          ? 'btn-primary'
                          : 'btn-secondary'
                      }`}
                    >
                      {zone}
                    </button>
                  ))}
                </div>

                <label className="flex items-center space-x-2 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={painAltersGait}
                    onChange={(e) => setPainAltersGait(e.target.checked)}
                    className="w-4 h-4 rounded text-rose-600 focus:ring-rose-500"
                  />
                  <span className="text-xs text-rose-700 dark:text-rose-300 font-bold">
                    Il dolore altera il passo o la camminata (override immediato)
                  </span>
                </label>
              </div>
            )}
          </div>

          {/* 5. Biomarcatori Orologio Opzionali (HRV e FC a Riposo) */}
          <div className="card-inner p-3 rounded-xl space-y-2">
            <button
              type="button"
              onClick={() => setShowBiometrics(!showBiometrics)}
              className="w-full text-left flex items-center justify-between text-xs font-bold text-main cursor-pointer"
            >
              <div className="flex items-center gap-1.5">
                <span>⌚</span>
                <span>Dati Orologio: HRV & FC Riposo</span>
                <span className="text-[10px] font-normal text-muted">(Opzionale)</span>
              </div>
              <span className="text-[10px] text-primary font-bold">
                {showBiometrics ? 'Nascondi ▲' : 'Inserisci ▼'}
              </span>
            </button>

            {showBiometrics && (
              <div className="space-y-2.5 pt-2 border-t border-border animate-fadeIn">
                <p className="text-[10px] text-muted leading-tight">
                  Se indossi Apple Watch, Garmin o fascia cardio durante la notte, puoi annotare qui i valori. Se non li hai, lascia pure vuoto: il coach adatta la seduta basandosi sulle tue sensazioni e sul dolore.
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold text-muted mb-1">
                      HRV Notturna (ms)
                    </label>
                    <input
                      type="number"
                      min="10"
                      max="250"
                      value={hrv}
                      onChange={(e) => setHrv(e.target.value)}
                      placeholder="es. 52 (10-250)"
                      className="input-theme w-full p-2 text-xs font-condensed font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-muted mb-1">
                      FC a Riposo (bpm)
                    </label>
                    <input
                      type="number"
                      min="28"
                      max="140"
                      value={rhr}
                      onChange={(e) => setRhr(e.target.value)}
                      placeholder="es. 46 (28-140)"
                      className="input-theme w-full p-2 text-xs font-condensed font-bold"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 6. Note Opzionali */}
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted block">
              Note o sensazioni al risveglio (opzionale):
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Es. Dormito poco per caldo, gambe leggere..."
              className="input-theme w-full p-2.5 text-xs placeholder:text-muted"
            />
          </div>

          {saveError && (
            <div
              role="alert"
              className="p-3 rounded-xl text-xs font-semibold bg-red-500/10 border border-red-500/30 text-red-500"
            >
              ⚠️ {saveError}
            </div>
          )}

          {/* Azioni */}
          <div className="pt-2 flex space-x-2">
            <button
              type="submit"
              disabled={saving}
              className="btn-primary flex-1 min-h-[48px] py-3 px-4 text-xs md:text-sm space-x-2"
            >
              <span>{saving ? 'Salvataggio...' : '✓ Salva Check-in (Istantaneo)'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary min-h-[48px] px-4 text-xs font-bold"
            >
              Annulla
            </button>
          </div>

        </form>

      </div>
    </div>
  );
}
