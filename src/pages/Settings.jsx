import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase, getCachedAuthUser } from '../lib/supabase';
import { useIntervalsSync } from '../hooks/useIntervalsSync';
const EXPORTABLE_TABLES = [
  { key: 'athlete_settings', label: 'Impostazioni Atleta' },
  { key: 'activities', label: 'Attività' },
  { key: 'daily_log', label: 'Diario & Check-in' },
  { key: 'training_plans', label: 'Piani di Allenamento' },
  { key: 'planned_sessions', label: 'Sedute Pianificate' },
  { key: 'goals', label: 'Obiettivi Gara' },
  { key: 'tests', label: 'Test Sentinella' },
];
import {
  getSignalsCalibrationStats,
  getRuleSetsHistory,
  createNewRuleSetVersion,
  getShoeMileageStats,
  exportUserData,
  getAthleteProfile,
  updateAthleteProfile,
  getV0Baseline
} from '../lib/selfCoaching';
import { 
  getAthleteShoes, 
  createShoe, 
  deleteShoe, 
  formatShoeRole, 
  SHOE_WEAR_THRESHOLD_KM 
} from '../lib/shoesService';
import { DEFAULT_RULE_CONFIG } from '../lib/ruleEngine';
import { useAutoSync } from '../hooks/useAutoSync';
import {
  SYNC_INTERVAL_OPTIONS,
  formatExactSyncTime,
  STORAGE_KEYS,
  safeSetItem,
} from '../lib/autoSync';
import SyncStatusBadge from '../components/SyncStatusBadge';
import { useTheme, PALETTES } from '../context/ThemeContext';
import { getLocalDateStr } from '../lib/dateUtils';
import ShoeMileageManager from '../components/athletic/ShoeMileageManager';

export default function Settings() {
  const { themeMode, setThemeMode, palette, setPalette, isDark } = useTheme();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTabParam = searchParams.get('tab') || 'profile';
  const [activeTab, setActiveTab] = useState(initialTabParam); // 'profile' | 'connections' | 'rules' | 'shoes' | 'export'

  useEffect(() => {
    const tabFromUrl = searchParams.get('tab');
    if (tabFromUrl && tabFromUrl !== activeTab) {
      setActiveTab(tabFromUrl);
    }
  }, [searchParams]);

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  const {
    loading: syncLoading,
    error: syncError,
    result: syncResult,
    saveCredentials,
    disconnect,
    testConnection,
    syncNow,
  } = useIntervalsSync();
  const [loadedProfile, setLoadedProfile] = useState(null);
  const [intervalsConnected, setIntervalsConnected] = useState(false);

  // Stato sincronizzazione automatica in background
  const {
    isSyncing: autoIsSyncing,
    lastSyncTime: autoLastSyncTime,
    lastSyncRelativeTime: autoLastSyncRelativeTime,
    lastSyncResult: autoLastSyncResult,
    error: autoSyncError,
    triggerManualSync,
    autoSyncEnabled,
    setAutoSyncEnabled,
    intervalMinutes: autoSyncInterval,
    setIntervalMinutes: setAutoSyncInterval,
  } = useAutoSync({ initialCheck: false });

  // Stato Profilo Atleta e Parametri Fisiologici
  const [profileLoading, setProfileLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSuccessMsg, setProfileSuccessMsg] = useState('');
  const [profileErrorMsg, setProfileErrorMsg] = useState('');

  const [pbHalf, setPbHalf] = useState('01:45:00');
  const [paceMin, setPaceMin] = useState('05:00');
  const [paceMax, setPaceMax] = useState('05:30');
  const [sessions, setSessions] = useState(3);
  const [restingHr, setRestingHr] = useState(60);
  const [maxHr, setMaxHr] = useState(180);
  const [thresholdHr, setThresholdHr] = useState(162);
  const [manualV0, setManualV0] = useState('');
  const [calculatedV0, setCalculatedV0] = useState(null);
  const [v0Source, setV0Source] = useState('default');

  // Stato campi Intervals.icu
  const [athleteId, setAthleteId] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [lastSyncDate, setLastSyncDate] = useState(null);

  // Stati UI locali
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState('');
  const [localError, setLocalError] = useState('');

  // Stato Calibrazione e Versioning Regole
  const [calibrationStats, setCalibrationStats] = useState(null);
  const [ruleSetsHistory, setRuleSetsHistory] = useState([]);
  const [currentRuleConfig, setCurrentRuleConfig] = useState(DEFAULT_RULE_CONFIG);
  const [editingRuleConfig, setEditingRuleConfig] = useState(DEFAULT_RULE_CONFIG);
  const [newVersionNote, setNewVersionNote] = useState('');
  const [savingNewRuleVersion, setSavingNewRuleVersion] = useState(false);
  const [showThresholdEditor, setShowThresholdEditor] = useState(false);

  // Stato Scarpe e Export
  const [shoesStats, setShoesStats] = useState([]);
  const [athleteShoesList, setAthleteShoesList] = useState([]);
  const [showAddShoeForm, setShowAddShoeForm] = useState(false);
  const [newShoeName, setNewShoeName] = useState('');
  const [newShoeRole, setNewShoeRole] = useState('daily');
  const [newShoeKm, setNewShoeKm] = useState('0');
  const [savingShoe, setSavingShoe] = useState(false);
  const [exportingData, setExportingData] = useState(false);

  // 1. Carica le impostazioni e profilo all'avvio
  useEffect(() => {
    async function loadData() {
      setLoadingSettings(true);
      setProfileLoading(true);
      setLocalError('');
      try {
        const user = await getCachedAuthUser();
        if (!user) return;

        // Profilo atleta unificato e baseline V0
        const [profile, v0Data] = await Promise.all([
          getAthleteProfile(user.id),
          getV0Baseline(user.id)
        ]);

        if (profile) {
          setLoadedProfile(profile);
          setIntervalsConnected(Boolean(profile.intervals_connected));
          if (profile.intervals_athlete_id) setAthleteId(profile.intervals_athlete_id);
          // H3: intervals_api_key è server-only (non caricata in chiaro nel browser)
          if (profile.pb_half_marathon) setPbHalf(profile.pb_half_marathon);
          if (profile.pace_min) setPaceMin(profile.pace_min);
          if (profile.pace_max) setPaceMax(profile.pace_max);
          if (profile.weekly_sessions != null) setSessions(profile.weekly_sessions);
          if (profile.resting_hr != null) setRestingHr(profile.resting_hr);
          if (profile.max_hr != null) setMaxHr(profile.max_hr);
          if (profile.threshold_hr != null) setThresholdHr(profile.threshold_hr);
          if (profile.manual_baseline_km != null) setManualV0(String(profile.manual_baseline_km));
          if (profile.updated_at) setLastSyncDate(profile.updated_at);
        }

        if (v0Data) {
          setCalculatedV0(v0Data.v0);
          setV0Source(v0Data.source);
          if (v0Data.source === 'manual' && v0Data.v0 != null) {
            setManualV0(String(v0Data.v0));
          }
        }

        // Calibrazione Segnali, Versioning Regole & Scarpe
        const [calib, history, shoes, athleteShoes] = await Promise.all([
          getSignalsCalibrationStats(),
          getRuleSetsHistory(),
          getShoeMileageStats(),
          getAthleteShoes().catch(() => [])
        ]);

        if (calib) setCalibrationStats(calib);
        if (history && history.length > 0) {
          setRuleSetsHistory(history);
          setCurrentRuleConfig(history[0].config_json);
          setEditingRuleConfig(history[0].config_json);
        }
        if (shoes) setShoesStats(shoes);
        if (athleteShoes) setAthleteShoesList(athleteShoes);
      } catch (err) {
        console.error('Eccezione caricamento impostazioni:', err);
      } finally {
        setLoadingSettings(false);
        setProfileLoading(false);
      }
    }

    loadData();
  }, []);

  // Salvataggio Profilo Atleta & Parametri Fisiologici
  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileSuccessMsg('');
    setProfileErrorMsg('');

    try {
      const payload = {
        pb_half_marathon: pbHalf.trim(),
        pace_min: paceMin.trim(),
        pace_max: paceMax.trim(),
        weekly_sessions: parseInt(sessions, 10),
        resting_hr: parseInt(restingHr, 10),
        max_hr: parseInt(maxHr, 10),
        threshold_hr: parseInt(thresholdHr, 10),
        manual_baseline_km: manualV0 !== '' ? parseFloat(manualV0) : null
      };

      await updateAthleteProfile(payload);

      // Ricarica baseline V0 aggiornata
      const v0Data = await getV0Baseline();
      if (v0Data) {
        setCalculatedV0(v0Data.v0);
        setV0Source(v0Data.source);
      }

      setProfileSuccessMsg('Profilo fisiologico e baseline V₀ aggiornati con successo!');
      setTimeout(() => setProfileSuccessMsg(''), 4000);
    } catch (err) {
      console.error('Errore aggiornamento profilo:', err);
      setProfileErrorMsg(err.message || 'Errore durante il salvataggio del profilo');
    } finally {
      setSavingProfile(false);
    }
  };

  // Creazione nuova versione regole (Editor soglie immutabile)
  const handleCreateNewRuleVersion = async (e) => {
    e.preventDefault();
    setSavingNewRuleVersion(true);
    setLocalError('');
    try {
      const created = await createNewRuleSetVersion(editingRuleConfig, newVersionNote);
      setSaveSuccessMsg(`Nuova versione regole v${created.version} creata e attivata con successo!`);
      const updatedHistory = await getRuleSetsHistory();
      setRuleSetsHistory(updatedHistory);
      setCurrentRuleConfig(created.config_json);
      setEditingRuleConfig(created.config_json);
      setNewVersionNote('');
      setShowThresholdEditor(false);
      setTimeout(() => setSaveSuccessMsg(''), 4000);
    } catch (err) {
      setLocalError(`Errore creazione versione regole: ${err.message}`);
    } finally {
      setSavingNewRuleVersion(false);
    }
  };

  // Download export dati JSON o CSV
  const handleExportData = async (format = 'json') => {
    setExportingData(true);
    try {
      const content = await exportUserData(format);
      const mime = format === 'json' ? 'application/json' : 'text/csv';
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `athena_coach_export_${getLocalDateStr()}.${format}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      alert(`Errore esportazione dati: ${err.message}`);
    } finally {
      setExportingData(false);
    }
  };

  // Salvataggio cifrato server-side credenziali Intervals.icu (H3)
  const handleSaveSettings = async (e) => {
    if (e) e.preventDefault();
    setSavingSettings(true);
    setSaveSuccessMsg('');
    setLocalError('');

    try {
      const saveRes = await saveCredentials({
        athlete_id: athleteId.trim(),
        api_key: apiKey.trim() || undefined,
      });

      if (!saveRes?.ok) {
        throw new Error(saveRes?.error || 'Errore nel salvataggio delle credenziali');
      }

      setIntervalsConnected(true);
      setApiKey(''); // Pulisce la chiave in chiaro dalla memoria del browser dopo il salvataggio cifrato
      safeSetItem(STORAGE_KEYS.CREDS_PRESENT, 'true');

      setLastSyncDate(new Date().toISOString());
      setSaveSuccessMsg('Credenziali Intervals salvate in modo sicuro lato server!');
      setTimeout(() => setSaveSuccessMsg(''), 4000);
      return true;
    } catch (err) {
      console.error('Errore salvataggio impostazioni:', err);
      setLocalError(err.message || 'Errore nel salvataggio');
      return false;
    } finally {
      setSavingSettings(false);
    }
  };

  // Test connessione rapido
  const handleTestConnection = async () => {
    setLocalError('');
    setSaveSuccessMsg('');
    await testConnection({ athlete_id: athleteId.trim(), api_key: apiKey.trim() });
  };

  // Salva e sincronizza subito
  const handleSaveAndSync = async () => {
    const saved = await handleSaveSettings();
    if (saved) {
      const res = await syncNow({ athlete_id: athleteId.trim(), api_key: apiKey.trim() });
      if (res && res.ok) {
        setLastSyncDate(new Date().toISOString());
      }
    }
  };

  const formattedLastSync = formatExactSyncTime(lastSyncDate);

  const TABS = [
    { id: 'profile', label: 'Profilo & Soglie', icon: '👤' },
    { id: 'appearance', label: 'Tema & Aspetto', icon: '🎨' },
    { id: 'connections', label: 'Connessioni & Sync', icon: '⚡' },
    { id: 'rules', label: 'Regole & Calibrazione', icon: '🎯' },
    { id: 'shoes', label: 'Scarpe', icon: '👟' },
    { id: 'export', label: 'Dati & Export', icon: '💾' },
  ];

  const handleAddShoe = async (e) => {
    e.preventDefault();
    if (!newShoeName.trim()) return;
    setSavingShoe(true);
    try {
      await createShoe({
        name: newShoeName.trim(),
        role: newShoeRole,
        km_total: Number(newShoeKm) || 0
      });
      const updated = await getAthleteShoes();
      setAthleteShoesList(updated);
      setNewShoeName('');
      setNewShoeKm('0');
      setShowAddShoeForm(false);
    } catch (err) {
      alert(`Errore aggiunta scarpa: ${err.message}`);
    } finally {
      setSavingShoe(false);
    }
  };

  const handleDeleteShoe = async (id) => {
    if (!window.confirm('Vuoi davvero eliminare questa scarpa?')) return;
    try {
      await deleteShoe(id);
      const updated = await getAthleteShoes();
      setAthleteShoesList(updated);
    } catch (err) {
      alert(`Errore eliminazione: ${err.message}`);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto w-full pb-16">
      {/* Intestazione */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-border pb-4">
        <div>
          <h1 className="text-xl md:text-2xl font-black text-main tracking-tight">Impostazioni & Profilo</h1>
          <p className="text-xs md:text-sm text-muted font-medium mt-0.5">
            Configura i tuoi dati fisiologici, il tema grafico, le integrazioni e i parametri del laboratorio.
          </p>
        </div>
      </div>

      {/* Tab Switcher Unificato */}
      <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 border-b border-border scrollbar-none">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => handleTabChange(tab.id)}
            className={`flex items-center space-x-2 px-3.5 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              activeTab === tab.id
                ? 'btn-primary shadow-xs'
                : 'card-inner text-muted hover:text-main'
            }`}
          >
            <span>{tab.icon}</span>
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Feedback Globale */}
      {saveSuccessMsg && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-semibold flex items-center space-x-2 animate-fadeIn">
          <svg className="w-4 h-4 text-emerald-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
          </svg>
          <span>{saveSuccessMsg}</span>
        </div>
      )}

      {localError && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-xs font-semibold flex items-center space-x-2">
          <svg className="w-4 h-4 text-red-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M6 18L18 6M6 6l12 12" />
          </svg>
          <span>{localError}</span>
        </div>
      )}

      {/* ========================================================
          TAB 1: PROFILO ATLETA, SOGLIE & RETTIFICA BASELINE V0
         ======================================================== */}
      {activeTab === 'profile' && (
        <div className="space-y-6 animate-fadeIn">
          {profileSuccessMsg && (
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-semibold flex items-center space-x-2">
              <svg className="w-4 h-4 text-emerald-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
              </svg>
              <span>{profileSuccessMsg}</span>
            </div>
          )}

          {profileErrorMsg && (
            <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-xs font-semibold flex items-center space-x-2">
              <svg className="w-4 h-4 text-red-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M6 18L18 6M6 6l12 12" />
              </svg>
              <span>{profileErrorMsg}</span>
            </div>
          )}

          <div className="card-theme p-5 md:p-6 space-y-6">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold">
                🏃
              </div>
              <div>
                <h2 className="text-base md:text-lg font-bold text-main">Parametri Fisiologici & Prestazionali</h2>
                <p className="text-xs text-muted mt-0.5">
                  I parametri utilizzati per calibrare ritmi, carichi e zone cardiache.
                </p>
              </div>
            </div>

            {profileLoading ? (
              <div className="py-8 flex items-center justify-center space-x-2 text-muted text-xs">
                <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
                <span>Caricamento profilo atleta...</span>
              </div>
            ) : (
              <form onSubmit={handleSaveProfile} className="space-y-6">
                {/* 1. PB e Ritmi */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-main uppercase tracking-wider mb-1">
                      PB Mezza Maratona
                    </label>
                    <input
                      type="text"
                      value={pbHalf}
                      onChange={(e) => setPbHalf(e.target.value)}
                      placeholder="HH:MM:SS (es. 01:45:00)"
                      className="input-theme w-full px-3.5 py-2.5 text-xs text-main font-mono"
                    />
                    <p className="text-[10px] text-muted mt-1">Tempo di riferimento personale.</p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-main uppercase tracking-wider mb-1">
                      Passo Minimo (min/km)
                    </label>
                    <input
                      type="text"
                      value={paceMin}
                      onChange={(e) => setPaceMin(e.target.value)}
                      placeholder="MM:SS (es. 05:00)"
                      className="input-theme w-full px-3.5 py-2.5 text-xs text-main font-mono"
                    />
                    <p className="text-[10px] text-muted mt-1">Ritmo più veloce sostenibile.</p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-main uppercase tracking-wider mb-1">
                      Passo Massimo (min/km)
                    </label>
                    <input
                      type="text"
                      value={paceMax}
                      onChange={(e) => setPaceMax(e.target.value)}
                      placeholder="MM:SS (es. 05:30)"
                      className="input-theme w-full px-3.5 py-2.5 text-xs text-main font-mono"
                    />
                    <p className="text-[10px] text-muted mt-1">Ritmo corsa lenta / base.</p>
                  </div>
                </div>

                {/* 2. Parametri Cardiaci & Sedute */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-main uppercase tracking-wider mb-1">
                      FC a Riposo (bpm)
                    </label>
                    <input
                      type="number"
                      value={restingHr}
                      onChange={(e) => setRestingHr(e.target.value)}
                      className="input-theme w-full px-3.5 py-2.5 text-xs text-main font-mono"
                    />
                    <p className="text-[10px] text-muted mt-1">Media mattutina.</p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-main uppercase tracking-wider mb-1">
                      FC Massima (bpm)
                    </label>
                    <input
                      type="number"
                      value={maxHr}
                      onChange={(e) => setMaxHr(e.target.value)}
                      className="input-theme w-full px-3.5 py-2.5 text-xs text-main font-mono"
                    />
                    <p className="text-[10px] text-muted mt-1">Picco cardiaco registrato.</p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-main uppercase tracking-wider mb-1">
                      FC di Soglia (bpm)
                    </label>
                    <input
                      type="number"
                      value={thresholdHr}
                      onChange={(e) => setThresholdHr(e.target.value)}
                      className="input-theme w-full px-3.5 py-2.5 text-xs text-main font-mono"
                    />
                    <p className="text-[10px] text-muted mt-1">Soglia anaerobica (LT2).</p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-main uppercase tracking-wider mb-1">
                      Sedute / Settimana
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="7"
                      value={sessions}
                      onChange={(e) => setSessions(e.target.value)}
                      className="input-theme w-full px-3.5 py-2.5 text-xs text-main font-mono"
                    />
                    <p className="text-[10px] text-muted mt-1">Frequenza programmata.</p>
                  </div>
                </div>

                {/* 3. RETTIFICA MANUALE BASELINE V0 */}
                <div className="p-4.5 rounded-2xl card-inner border-primary/20 space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center space-x-2">
                        <span className="text-xs font-extrabold uppercase tracking-wider text-primary">
                          Baseline di Riferimento V₀
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          v0Source === 'manual'
                            ? 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20'
                            : v0Source === 'calculated'
                            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                            : 'card-inner text-muted'
                        }`}>
                          {v0Source === 'manual' ? 'Rettifica Manuale' : v0Source === 'calculated' ? 'Calcolato da Storico (4 sett.)' : 'Default di Fallback'}
                        </span>
                      </div>
                      <p className="text-xs text-muted mt-1">
                        Volume settimanale di riferimento per calcolare i tetti di incremento (+5% / +10%) e il tetto cumulativo massimo di Fase 3 (V₀ × 1.15).
                      </p>
                    </div>
                    {calculatedV0 != null && (
                      <div className="text-right">
                        <span className="text-[10px] text-muted font-medium block">V₀ Attivo</span>
                        <span className="text-lg font-black text-main">{calculatedV0} km</span>
                      </div>
                    )}
                  </div>

                  <div className="max-w-xs">
                    <label className="block text-[11px] font-bold text-main uppercase tracking-wider mb-1">
                      Imposta Rettifica Manuale V₀ (km)
                    </label>
                    <div className="flex items-center space-x-2">
                      <input
                        type="number"
                        step="0.5"
                        value={manualV0}
                        onChange={(e) => setManualV0(e.target.value)}
                        placeholder="Es. 38.0 (lascia vuoto per calcolo automatico)"
                        className="input-theme w-full px-3.5 py-2 text-xs text-main font-mono"
                      />
                      {manualV0 !== '' && (
                        <button
                          type="button"
                          onClick={() => setManualV0('')}
                          className="btn-secondary px-2.5 py-2 text-xs"
                          title="Cancella per ripristinare il calcolo automatico"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                    <p className="text-[10px] text-muted mt-1">
                      Se vuoto, il sistema userà la media delle 4 settimane di carico antecedenti.
                    </p>
                  </div>
                </div>

                {/* Pulsante Salvataggio Profilo */}
                <div className="flex justify-end pt-2 border-t border-border">
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="btn-primary py-2.5 px-6 text-xs flex items-center space-x-2 disabled:opacity-50"
                  >
                    {savingProfile ? (
                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    ) : (
                      <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                      </svg>
                    )}
                    <span>Salva Parametri Profilo</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ========================================================
          TAB 2: CONNESSIONI & SYNC (INTERVALS.ICU & AUTO-SYNC)
         ======================================================== */}
      {activeTab === 'connections' && (
        <div className="space-y-6 animate-fadeIn">
          {/* CARD INTERVALS.ICU */}
          <div className="card-theme p-5 md:p-6 transition-all hover:shadow-md">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold shadow-sm">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <h2 className="text-base md:text-lg font-bold text-main">Intervals.icu</h2>
                    <span className="bg-primary/10 text-primary text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border border-primary/20">
                      Fonte Primaria
                    </span>
                  </div>
                  <p className="text-xs text-muted mt-0.5">
                    Sincronizza attività, carichi e metriche wellness (HRV notturna e FC a riposo).
                  </p>
                </div>
              </div>

              <div className="text-right text-[11px] text-muted hidden sm:block">
                <span>Ultimo sync:</span>
                <p className="font-semibold text-main">{formattedLastSync}</p>
              </div>
            </div>

            {/* Banner 403 Wellness Forbidden (se attivo) */}
            {syncResult?.wellness_error === 'WELLNESS_FORBIDDEN' && (
              <div className="mt-4 p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-xs leading-relaxed flex items-start space-x-3">
                <span className="text-base leading-none">⚠️</span>
                <div>
                  <p className="font-bold">Accesso dati Wellness non consentito (403)</p>
                  <p className="mt-0.5 font-medium">
                    Questo account Intervals.icu non ha i permessi abilitati per la condivisione del wellness alle API esterne.
                    Nessun problema: le tue attività verranno sincronizzate regolarmente, mentre i segnali <strong>S1 (HRV)</strong> ed <strong>S2 (FC Riposo)</strong> possono essere registrati manualmente nel <strong>Diario Rapido</strong>.
                  </p>
                </div>
              </div>
            )}

            {/* Feedback esito test o sync */}
            {syncResult && (
              <div className={`mt-4 p-4 rounded-xl text-xs font-medium border flex items-start space-x-2.5 ${
                syncResult.ok 
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400' 
                  : 'bg-red-500/10 border-red-500/30 text-red-600 dark:text-red-400'
              }`}>
                <span className="text-sm">{syncResult.ok ? '✅' : '❌'}</span>
                <div>
                  <p className="font-bold">{syncResult.message || syncResult.error}</p>
                  {syncResult.athlete_name && (
                    <p className="text-[11px] mt-0.5">Atleta riconosciuto: <strong>{syncResult.athlete_name}</strong></p>
                  )}
                  {typeof syncResult.synced_activities === 'number' && (
                    <p className="text-[11px] mt-0.5">
                      Attività sincronizzate: <strong>{syncResult.synced_activities}</strong> | Dati wellness: <strong>{syncResult.synced_wellness}</strong>
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Form Credenziali */}
            {loadingSettings ? (
              <div className="py-8 flex items-center justify-center space-x-2 text-muted text-xs">
                <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
                <span>Caricamento configurazione...</span>
              </div>
            ) : (
              <form onSubmit={handleSaveSettings} className="mt-5 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Athlete ID */}
                  <div>
                    <label className="block text-xs font-bold text-main uppercase tracking-wider mb-1">
                      ID Atleta Intervals.icu
                    </label>
                    <input
                      type="text"
                      value={athleteId}
                      onChange={(e) => setAthleteId(e.target.value)}
                      placeholder="Es. i12345 o 12345"
                      className="input-theme w-full px-3.5 py-2.5 text-xs text-main font-mono"
                    />
                    <p className="text-[10px] text-muted mt-1">
                      Visibile nell'URL del tuo profilo su intervals.icu (es. /athlete/<strong>i12345</strong>).
                    </p>
                  </div>

                  {/* API Key */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold text-main uppercase tracking-wider">
                        API Key Personale
                      </label>
                      {intervalsConnected && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                          ✓ Chiave protetta lato server
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type={showApiKey ? 'text' : 'password'}
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder={
                          intervalsConnected
                            ? '•••••••• (già salvata sul server — lascia vuoto per mantenerla)'
                            : 'Incolla la chiave generata su Intervals'
                        }
                        className="input-theme w-full px-3.5 py-2.5 pr-12 text-xs text-main font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowApiKey(!showApiKey)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-main text-xs font-bold cursor-pointer"
                      >
                        {showApiKey ? 'Nascondi' : 'Mostra'}
                      </button>
                    </div>
                    <p className="text-[10px] text-muted mt-1">
                      Generabile in <em>Impostazioni &rarr; Chiavi API per sviluppatori</em> su intervals.icu. Salvata cifrata lato server.
                    </p>
                  </div>
                </div>

                {/* Azioni */}
                <div className="pt-2 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleTestConnection}
                    disabled={syncLoading || savingSettings || !athleteId || (!apiKey && !intervalsConnected)}
                    className="btn-secondary py-2.5 px-4 text-xs flex items-center space-x-2 disabled:opacity-50"
                  >
                    {syncLoading ? (
                      <div className="w-3.5 h-3.5 border-2 border-slate-400 border-t-transparent rounded-full animate-spin"></div>
                    ) : (
                      <svg className="w-3.5 h-3.5 text-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
                      </svg>
                    )}
                    <span>Testa Connessione</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSaveAndSync}
                    disabled={syncLoading || savingSettings || !athleteId || (!apiKey && !intervalsConnected)}
                    className="btn-primary py-2.5 px-5 text-xs flex items-center space-x-2 disabled:opacity-50"
                  >
                    {syncLoading || savingSettings ? (
                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    ) : (
                      <svg className="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                      </svg>
                    )}
                    <span>{intervalsConnected && !apiKey ? 'Sincronizza Ora' : 'Salva & Sincronizza Ora'}</span>
                  </button>

                  {intervalsConnected && (
                    <button
                      type="button"
                      disabled={syncLoading || savingSettings}
                      onClick={async () => {
                        const res = await disconnect();
                        if (res?.ok) {
                          setIntervalsConnected(false);
                          setApiKey('');
                          safeSetItem(STORAGE_KEYS.CREDS_PRESENT, 'false');
                          setSaveSuccessMsg('Account Intervals.icu disconnesso.');
                        }
                      }}
                      className="py-2.5 px-3 text-xs font-bold text-red-500 hover:bg-red-500/10 rounded-xl transition cursor-pointer"
                    >
                      Disconnetti
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>

          {/* CARD: AUTO-SYNC IN BACKGROUND */}
          <div className="card-theme p-5 md:p-6 space-y-5 transition-all hover:shadow-md">
            <div className="flex items-start justify-between flex-wrap gap-3">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold shadow-xs">
                  <svg className="w-5 h-5 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <h2 className="text-base md:text-lg font-bold text-main">Sincronizzazione Automatica</h2>
                    <span className="bg-primary/10 text-primary border border-primary/20 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full">
                      Background Sync
                    </span>
                  </div>
                  <p className="text-xs text-muted font-medium mt-0.5">
                    I dati vengono aggiornati silenziosamente in background da Intervals.icu senza interrompere l'esperienza d'uso.
                  </p>
                </div>
              </div>

              <SyncStatusBadge
                isSyncing={autoIsSyncing}
                lastSyncTime={autoLastSyncTime}
                lastSyncRelativeTime={autoLastSyncRelativeTime}
                error={autoSyncError}
                triggerManualSync={triggerManualSync}
              />
            </div>

            <div className="border-t border-border pt-4 space-y-4">
              {/* Toggle Interattivo */}
              <div className="flex items-center justify-between p-3.5 rounded-xl card-inner">
                <div>
                  <span className="text-xs font-bold text-main block">
                    Sincronizzazione all'avvio e in background
                  </span>
                  <span className="text-[11px] text-muted block mt-0.5">
                    Aggiorna automaticamente al rientro nella PWA o all'attivazione della connessione di rete.
                  </span>
                </div>

                <label className="relative inline-flex items-center cursor-pointer ml-4">
                  <input
                    type="checkbox"
                    checked={autoSyncEnabled}
                    onChange={(e) => setAutoSyncEnabled(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-200 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 dark:after:border-slate-600 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
                </label>
              </div>

              {/* Selettore Intervallo Minimo */}
              <div className={`space-y-2 transition-opacity ${autoSyncEnabled ? 'opacity-100' : 'opacity-40 pointer-events-none'}`}>
                <label className="text-xs font-bold text-main block">
                  Intervallo minimo tra controlli
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {SYNC_INTERVAL_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setAutoSyncInterval(opt.value)}
                      className={`px-3 py-2.5 rounded-xl text-xs font-bold transition-all border text-center cursor-pointer ${
                        autoSyncInterval === opt.value
                          ? 'btn-primary shadow-xs'
                          : 'card-inner text-muted hover:text-main'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Riepilogo Ultimo Sync */}
              <div className="card-inner p-4 rounded-xl space-y-3">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted block">
                  Stato Ultima Sincronizzazione
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="card-theme p-3 rounded-lg">
                    <span className="text-[10px] text-muted block font-medium">Data e Ora</span>
                    <span className="text-xs font-bold text-main block mt-0.5">
                      {formatExactSyncTime(autoLastSyncTime)}
                    </span>
                  </div>
                  <div className="card-theme p-3 rounded-lg">
                    <span className="text-[10px] text-muted block font-medium">Attività Importate</span>
                    <span className="text-xs font-bold text-main block mt-0.5">
                      {autoLastSyncResult?.synced_activities !== undefined
                        ? `${autoLastSyncResult.synced_activities} attività`
                        : 'Disponibile al sync'}
                    </span>
                  </div>
                  <div className="card-theme p-3 rounded-lg">
                    <span className="text-[10px] text-muted block font-medium">Giorni Wellness</span>
                    <span className="text-xs font-bold text-main block mt-0.5">
                      {autoLastSyncResult?.synced_wellness !== undefined
                        ? `${autoLastSyncResult.synced_wellness} giorni`
                        : 'Disponibile al sync'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          TAB 3: REGOLE & CALIBRAZIONE (CALIBRAZIONE SEGNALI & RULE SETS)
         ======================================================== */}
      {activeTab === 'rules' && (
        <div className="space-y-6 animate-fadeIn">
          {/* CALIBRAZIONE SEGNALI */}
          <div className="card-theme p-5 md:p-6 space-y-4 transition-all hover:shadow-md">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center font-bold">
                  🎯
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <h2 className="text-base md:text-lg font-bold text-main">Calibrazione Segnali Fisiologici</h2>
                    <span className="bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full">
                      Obiettivo Laboratorio
                    </span>
                  </div>
                  <p className="text-xs text-muted mt-0.5">
                    Verifica quali segnali descrivono fedelmente la risposta atletica e la precisione predittiva.
                  </p>
                </div>
              </div>
            </div>

            {calibrationStats ? (
              <div className="space-y-3 pt-1">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  {[
                    { key: 's1', label: 'S1 (HRV Basso)', data: calibrationStats.s1 },
                    { key: 's2', label: 'S2 (RHR Alto)', data: calibrationStats.s2 },
                    { key: 's3', label: 'S3 (Soggettivo)', data: calibrationStats.s3 },
                    { key: 's4', label: 'S4 (RPE Sessione)', data: calibrationStats.s4 },
                    { key: 's5', label: 'S5 (Dolore)', data: calibrationStats.s5 }
                  ].map(({ key, label, data }) => (
                    <div key={key} className="p-3 card-inner space-y-1">
                      <span className="text-[10px] font-extrabold text-muted uppercase tracking-wider block">
                        {label}
                      </span>
                      <div className="text-lg font-black text-main">
                        {data?.triggered_count || 0} <span className="text-[10px] font-bold text-muted">trigger</span>
                      </div>
                      {key !== 's5' ? (
                        <div className="space-y-0.5 text-[10px] font-medium text-muted">
                          <div>RPE più alto: <strong className="text-main">{data?.rpe_higher_count || 0}</strong> sedute</div>
                          <div>Completamento: <strong className="text-main">{data?.completion_rate_pct ?? 100}%</strong></div>
                          <div>Delta RPE: <strong className="text-main">{data?.avg_rpe_delta > 0 ? `+${data.avg_rpe_delta}` : data?.avg_rpe_delta || 0}</strong></div>
                        </div>
                      ) : (
                        <div className="space-y-0.5 text-[10px] font-medium text-muted">
                          <div>Stop totale: <strong className="text-main">{data?.stop_count || 0}</strong></div>
                          <div>Override qualità: <strong className="text-main">{data?.override_count || 0}</strong></div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-muted">
                  Totale giorni monitorati con segnali registrati: <strong className="text-main">{calibrationStats.total_days_logged}</strong>.
                </p>
              </div>
            ) : (
              <p className="text-xs text-muted">Nessun dato di calibrazione disponibile.</p>
            )}
          </div>

          {/* VERSIONING REGOLE & SOGLIE */}
          <div className="card-theme p-5 md:p-6 space-y-4 transition-all hover:shadow-md">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold">
                  ⚙️
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <h2 className="text-base md:text-lg font-bold text-main">Soglie del Motore di Regole (rule_sets)</h2>
                    <span className="bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full">
                      Versione Attiva: v{currentRuleConfig.version || 1}
                    </span>
                  </div>
                  <p className="text-xs text-muted mt-0.5">
                    Regole versionate e immutabili del motore fisiologico.
                  </p>
                </div>
              </div>

              {true ? (
                <button
                  type="button"
                  onClick={() => setShowThresholdEditor(!showThresholdEditor)}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  {showThresholdEditor ? 'Chiudi Editor' : 'Taratura Soglie'}
                </button>
              ) : (
                <span className="text-[10px] font-bold uppercase px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-500 border border-amber-500/20">
                  Sola Lettura (Protocollo Standard)
                </span>
              )}
            </div>

            {ruleSetsHistory.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {ruleSetsHistory.map((r) => (
                  <span
                    key={r.id || r.version}
                    className={`text-[11px] font-bold px-3 py-1 rounded-xl border ${
                      r.version === (currentRuleConfig.version || 1)
                        ? 'bg-primary/10 text-primary border-primary/30'
                        : 'card-inner text-muted'
                    }`}
                  >
                    v{r.version} {r.note ? `• ${r.note}` : ''}
                  </span>
                ))}
              </div>
            )}

            {/* Editor Nuova Versione (solo SuperAdmin - M6 RBAC + Schema allineato a defaultConfig.js) */}
            {showThresholdEditor && (
              <form onSubmit={handleCreateNewRuleVersion} className="p-4 card-inner rounded-2xl space-y-4 animate-fadeIn">
                <h4 className="text-xs font-bold text-main uppercase tracking-wider">
                  Crea Nuova Versione Regole (v{(ruleSetsHistory[0]?.version || 1) + 1})
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-main block mb-1">S3 Soglia Punteggio Minimo (1–5)</label>
                    <input
                      type="number"
                      min={1}
                      max={4}
                      value={editingRuleConfig.s3?.threshold ?? 2}
                      onChange={(e) => setEditingRuleConfig({
                        ...editingRuleConfig,
                        s3: { ...editingRuleConfig.s3, threshold: Number(e.target.value) }
                      })}
                      className="input-theme w-full p-2 text-xs font-mono"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-main block mb-1">S5 Soglia Dolore Stop (3–10)</label>
                    <input
                      type="number"
                      min={3}
                      max={10}
                      value={editingRuleConfig.s5?.stop_level ?? 5}
                      onChange={(e) => setEditingRuleConfig({
                        ...editingRuleConfig,
                        s5: { ...editingRuleConfig.s5, stop_level: Number(e.target.value) }
                      })}
                      className="input-theme w-full p-2 text-xs font-mono"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-main block mb-1">Tetto Massimo Volume (V₀ × N)</label>
                    <input
                      type="number"
                      step="0.05"
                      min={1.0}
                      max={1.5}
                      value={editingRuleConfig.weekly?.cumulative_cap_vs_v0 ?? 1.15}
                      onChange={(e) => setEditingRuleConfig({
                        ...editingRuleConfig,
                        weekly: {
                          ...editingRuleConfig.weekly,
                          cumulative_cap_vs_v0: Number(e.target.value)
                        }
                      })}
                      className="input-theme w-full p-2 text-xs font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-main block mb-1">Note sulla Taratura</label>
                  <input
                    type="text"
                    placeholder="Es. Taratura dopo 4 settimane di test sul campo"
                    value={newVersionNote}
                    onChange={(e) => setNewVersionNote(e.target.value)}
                    className="input-theme w-full p-2 text-xs"
                    required
                  />
                </div>

                <div className="flex justify-end space-x-2 pt-2 border-t border-border">
                  <button
                    type="button"
                    onClick={() => setShowThresholdEditor(false)}
                    className="btn-secondary px-3 py-1.5 text-xs"
                  >
                    Annulla
                  </button>
                  <button
                    type="submit"
                    disabled={savingNewRuleVersion}
                    className="btn-primary px-4 py-1.5 text-xs disabled:opacity-50"
                  >
                    {savingNewRuleVersion ? 'Salvataggio...' : 'Salva Nuova Versione'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ========================================================
          TAB 4: SCARPE & ATTREZZATURA
         ======================================================== */}
      {activeTab === 'shoes' && (
        <div className="space-y-6 animate-fadeIn">
          <ShoeMileageManager onShoeUpdated={async () => {
            const shoes = await getShoeMileageStats();
            if (shoes) setShoesStats(shoes);
          }} />
        </div>
      )}

      {/* ========================================================
          TAB 5: DATI & EXPORT (PRIVACY & FORMATI APERTI)
         ======================================================== */}
      {activeTab === 'export' && (
        <div className="space-y-6 animate-fadeIn">
          <div className="card-theme p-5 md:p-6 space-y-5 transition-all hover:shadow-md">
            <div className="flex items-center justify-between flex-wrap gap-4">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold text-lg">
                  💾
                </div>
                <div>
                  <h2 className="text-base md:text-lg font-bold text-main">Backup Completo &amp; Portabilità Dati</h2>
                  <p className="text-xs text-muted mt-0.5">
                    Conforme al principio di sovranità totale dell'atleta e Art. 20 GDPR (Portabilità dei Dati).
                  </p>
                </div>
              </div>

              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => handleExportData('json')}
                  disabled={exportingData}
                  className="btn-secondary px-4 py-2.5 text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <span>{exportingData ? 'Esportazione...' : 'Export Backup JSON'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportData('csv')}
                  disabled={exportingData}
                  className="btn-primary px-4 py-2.5 text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <span>{exportingData ? 'Esportazione...' : 'Export Archivio CSV'}</span>
                </button>
              </div>
            </div>

            {/* Dettaglio delle 17 tabelle incluse */}
            <div className="card-inner p-4 rounded-2xl border border-border space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-main uppercase tracking-wider">
                  {EXPORTABLE_TABLES.length} Tabelle Relazionali Incluse nell&apos;Export Integrale
                </span>
                <span className="font-condensed text-[12px] font-bold text-emerald-500 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                  100% Schema RLS
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {EXPORTABLE_TABLES.map((tbl) => (
                  <span 
                    key={tbl} 
                    className="font-mono text-[10px] px-2 py-1 rounded-md bg-white/5 border border-border text-muted"
                  >
                    {tbl}
                  </span>
                ))}
              </div>

              <p className="text-[11px] text-muted leading-relaxed pt-1">
                L'archivio esportato include l'intero storico fisiologico, diario dei dolori, cronologia decisionale dei semafori, serie storiche di carico e chilometraggio delle scarpe in formati aperti non vincolanti.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          TAB 6: TEMA & ASPETTO (LIGHT/DARK + PALETTE)
         ======================================================== */}
      {activeTab === 'appearance' && (
        <div className="space-y-6 animate-fadeIn">
          {/* 1. Modalità Schermo */}
          <div className="card-theme p-6 space-y-4">
            <div>
              <h2 className="text-base font-extrabold text-main">Modalità Visiva</h2>
              <p className="text-xs text-muted mt-0.5">
                Scegli la visualizzazione preferita. In modalità scura l'interfaccia adotta un contrasto profondo ottimizzato per schermi OLED.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { id: 'light', label: 'Tema Chiaro', icon: '☀️', desc: 'Sfondo Slate pulito e card bianche ad alto contrasto' },
                { id: 'dark', label: 'Tema Scuro (OLED)', icon: '🌙', desc: 'Neri profondi sportivi con minima emissione luminosa' },
                { id: 'system', label: 'Segui Sistema', icon: '💻', desc: 'Si adatta automaticamente alle impostazioni del tuo dispositivo' },
              ].map((m) => {
                const isSelected = themeMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setThemeMode(m.id)}
                    className={`p-4 rounded-2xl border text-left transition-all cursor-pointer relative ${
                      isSelected
                        ? 'border-primary bg-primary/10 ring-2 ring-primary/20 shadow-xs'
                        : 'card-inner hover:border-border'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xl">{m.icon}</span>
                      {isSelected && (
                        <span className="w-4 h-4 rounded-full bg-primary text-white flex items-center justify-center text-[10px] font-black">
                          ✓
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-bold text-main block">{m.label}</span>
                    <span className="text-[11px] text-muted mt-1 block leading-snug">{m.desc}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Selezione Palette Colori */}
          <div className="card-theme p-6 space-y-4">
            <div>
              <h2 className="text-base font-extrabold text-main">Identità & Palette Colori</h2>
              <p className="text-xs text-muted mt-0.5">
                Personalizza l'accento cromatico dell'applicazione. Il colore scelto personalizza pulsanti, icone, grafici e indicatori di stato.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {Object.values(PALETTES).map((pal) => {
                const isSelected = palette === pal.id;
                return (
                  <div
                    key={pal.id}
                    onClick={() => setPalette(pal.id)}
                    className={`p-5 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between ${
                      isSelected
                        ? 'border-primary bg-primary/10 ring-2 ring-primary/20 shadow-sm'
                        : 'card-inner hover:border-border'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <span
                            className="w-5 h-5 rounded-full shadow-xs"
                            style={{ backgroundColor: pal.previewColor }}
                          />
                          <span className="text-xs font-black text-main">{pal.name}</span>
                        </div>
                        {isSelected && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary text-white">
                            Attiva
                          </span>
                        )}
                      </div>

                      <p className="text-[11px] text-muted leading-relaxed">
                        {pal.description}
                      </p>
                    </div>

                    <div className="pt-4 mt-4 border-t border-border flex items-center justify-between">
                      <span className="text-[10px] font-mono text-muted">{pal.primaryColor}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPalette(pal.id);
                        }}
                        className={`px-3 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                          isSelected
                            ? 'btn-primary shadow-xs'
                            : 'btn-secondary'
                        }`}
                      >
                        {isSelected ? 'In uso' : 'Seleziona'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

