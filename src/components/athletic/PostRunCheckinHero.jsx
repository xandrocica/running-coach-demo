import React, { useState } from 'react';
import { Check, Link2, ChevronDown, ChevronUp, AlertCircle, Heart, Zap, Activity } from 'lucide-react';
import { formatPace, formatPlannedSessionTitle } from '../../lib/formatters';
import { calculateCardiacDrift } from '../../lib/sentinels';
import { evaluateSessionCompliance } from '../../lib/complianceEngine';

export default function PostRunCheckinHero({
  activity,
  candidateSession,
  allCandidates = [],
  linkMode = 'match',
  setLinkMode,
  selectedPlannedId,
  setSelectedPlannedId,
  actRpe = 5,
  setActRpe,
  actWarmupOk = true,
  setActWarmupOk,
  actSentinelTag = null,
  setActSentinelTag,
  actNote = '',
  setActNote,
  shoesList = [],
  selectedShoeId = null,
  setSelectedShoeId,
  saving = false,
  onSubmit,
  onIgnore,
  onOpenReport
}) {
  const [showAdvanced, setShowAdvanced] = useState(false);

  if (!activity) return null;

  // Nome e metriche GPS reali dell'attività
  const activityName = activity.raw_json?.name || activity.name || 'Corsa Registrata';
  const distanceKm = activity.distance_km != null 
    ? Number(activity.distance_km).toFixed(1) 
    : (activity.distance_m ? (activity.distance_m / 1000).toFixed(1) : '—');
  const durationMin = activity.moving_s ? Math.round(activity.moving_s / 60) : '—';
  const paceStr = activity.avg_pace_s_km ? formatPace(activity.avg_pace_s_km) : '--:--';
  const avgHr = activity.avg_hr ?? activity.average_heartrate ?? null;
  const decouplingVal = calculateCardiacDrift(activity);

  // Seduta selezionata per il confronto
  const otherCandidates = allCandidates.filter(c => c.id !== candidateSession?.id);
  const activeLinkedSession = (linkMode === 'match' && candidateSession)
    ? candidateSession
    : (linkMode === 'other' ? allCandidates.find(c => c.id === selectedPlannedId) : null);

  const expRpe = activeLinkedSession?.expected_rpe;

  // Calcolo delta RPE vs Atteso (S4)
  let vsExpectedLabel = null;
  let vsExpectedClass = '';
  if (expRpe != null) {
    const delta = actRpe - expRpe;
    if (delta <= -2) {
      vsExpectedLabel = '🟢 Più facile del previsto';
      vsExpectedClass = 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30';
    } else if (delta >= 2) {
      vsExpectedLabel = '🔴 Più duro del previsto (S4)';
      vsExpectedClass = 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30';
    } else {
      vsExpectedLabel = `⚪ Come previsto (${expRpe}/10)`;
      vsExpectedClass = 'bg-primary/10 text-muted border border-border/50';
    }
  }

  const candidateTitle = candidateSession 
    ? formatPlannedSessionTitle(candidateSession) 
    : 'Seduta Pianificata';

  // Calcolo gamification fedeltà al piano (target_km)
  const targetKmNum = Number(activeLinkedSession?.target_km || candidateSession?.target_km || 0);
  const actualKmNum = Number(distanceKm);
  let accuracyBadge = null;
  if (targetKmNum > 0 && actualKmNum > 0) {
    const ratio = actualKmNum / targetKmNum;
    if (ratio >= 0.88 && ratio <= 1.15) {
      const pct = Math.round((1 - Math.abs(1 - ratio)) * 100);
      accuracyBadge = {
        pct,
        label: `Obiettivo Centrato al ${pct}%`,
        sub: 'Ottima disciplina nella gestione della distanza prevista'
      };
    }
  }

  // Valutazione compliance ritmo e intensità (Eseguito vs Pianificato)
  const compliance = activeLinkedSession ? evaluateSessionCompliance(activeLinkedSession, activity) : null;

  return (
    <div className="px-6 mt-5 animate-fadeIn">
      <div 
        className="rounded-[22px] p-5 sm:p-6 transition-all border shadow-lg space-y-4"
        style={{ 
          background: 'var(--bg-card)',
          borderColor: 'var(--border-color)' 
        }}
      >
        {/* 1. HEADER DI STATO ATLETICO */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-600 dark:text-emerald-400">
              Uscita Eseguita · In Attesa RPE
            </span>
          </div>
          <span 
            className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full border"
            style={{ 
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)',
              background: 'var(--bg-card-elevated)'
            }}
          >
            GPS Sincronizzato
          </span>
        </div>

        {/* 2. TITOLO ATTIVITÀ & METRICHE GPS REALI */}
        <div>
          <h2 
            className="font-condensed text-[28px] sm:text-[32px] font-bold leading-none tracking-tight"
            style={{ color: 'var(--text-main)' }}
          >
            {activityName}
          </h2>

          <div className="flex items-baseline gap-3 mt-3 flex-wrap">
            <div className="flex items-baseline gap-1">
              <span className="font-condensed text-[32px] font-bold leading-none" style={{ color: 'var(--text-main)' }}>
                {distanceKm}
              </span>
              <span className="text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>km</span>
            </div>

            <span className="text-[20px]" style={{ color: 'var(--text-tertiary)' }}>·</span>

            <div className="flex items-baseline gap-1">
              <span className="font-condensed text-[32px] font-bold leading-none" style={{ color: 'var(--text-main)' }}>
                {durationMin}
              </span>
              <span className="text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>min</span>
            </div>

            <span className="text-[20px]" style={{ color: 'var(--text-tertiary)' }}>·</span>

            <div className="flex items-baseline gap-1">
              <span className="font-condensed text-[32px] font-bold leading-none text-primary">
                {paceStr}
              </span>
              <span className="text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>/km</span>
            </div>

            {avgHr && (
              <>
                <span className="text-[20px]" style={{ color: 'var(--text-tertiary)' }}>·</span>
                <div className="flex items-center gap-1">
                  <Heart size={14} className="text-rose-500 fill-rose-500/20" />
                  <span className="font-condensed text-[24px] font-bold leading-none" style={{ color: 'var(--text-main)' }}>
                    {avgHr}
                  </span>
                  <span className="text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>bpm</span>
                </div>
              </>
            )}
          </div>

          {/* Deriva Cardiaca Pw:Hr & Link Report Corsa */}
          <div className="flex items-center justify-between flex-wrap gap-2 pt-2.5 mt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            {decouplingVal !== null && !isNaN(decouplingVal) ? (
              <div 
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold ${
                  decouplingVal <= 5.0 
                    ? 'bg-emerald-500/15 text-emerald-500 dark:text-emerald-400 border-emerald-500/30' 
                    : (decouplingVal <= 7.0 ? 'bg-amber-500/15 text-amber-500 dark:text-amber-400 border-amber-500/30' : 'bg-rose-500/15 text-rose-500 dark:text-rose-400 border-rose-500/30')
                }`}
                title="Disaccoppiamento Aerobico (rapporto Passo/FC tra prima e seconda metà)"
              >
                <Zap size={11} className="shrink-0" />
                <span>Pw:Hr {decouplingVal > 0 ? '+' : ''}{decouplingVal}%</span>
                <span className="text-[9px] font-medium opacity-90">
                  · {decouplingVal <= 5.0 ? 'Stabile' : (decouplingVal <= 7.0 ? 'Moderata' : 'Elevata')}
                </span>
              </div>
            ) : (
              <span className="text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>
                FC registrata regolarmente
              </span>
            )}

            {onOpenReport && (
              <button
                type="button"
                onClick={() => onOpenReport(activity)}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline cursor-pointer transition active:scale-95"
              >
                <Activity size={12} />
                <span>Consulta Report Corsa &rarr;</span>
              </button>
            )}
          </div>
        </div>

        {/* Badge Celebrazione Target Centrato */}
        {accuracyBadge && (
          <div 
            className="p-3 rounded-2xl border flex items-center justify-between gap-3 animate-fadeIn"
            style={{
              background: 'rgba(16, 185, 129, 0.1)',
              borderColor: 'rgba(16, 185, 129, 0.3)',
              color: '#10B981'
            }}
          >
            <div className="flex items-center gap-2.5">
              <span className="text-lg">🎯</span>
              <div>
                <span className="font-condensed text-sm font-bold block text-emerald-400">
                  {accuracyBadge.label}
                </span>
                <span className="text-[10px] text-muted font-medium block">
                  {accuracyBadge.sub}
                </span>
              </div>
            </div>
            <span className="font-condensed text-xl font-black text-emerald-400">
              {accuracyBadge.pct}%
            </span>
          </div>
        )}

        {/* Feedback Tattico Compliance Ritmo (Eseguito vs Pianificato) */}
        {compliance && compliance.status !== 'unknown' && (
          <div 
            className={`p-3 rounded-2xl border text-xs animate-fadeIn ${
              compliance.badgeColor === 'warning'
                ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                : (compliance.badgeColor === 'success'
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                    : 'bg-blue-500/15 border-blue-500/35 text-blue-300')
            }`}
          >
            <div className="flex items-center gap-1.5 font-bold mb-1">
              <span>{compliance.title}</span>
            </div>
            <p className="text-[11px] leading-relaxed opacity-95">
              {compliance.message}
            </p>
          </div>
        )}

        {/* 3. ASSOCIAZIONE AL PIANO DI ALLENAMENTO */}
        <div 
          className="rounded-2xl p-3.5 border space-y-2.5"
          style={{ 
            background: 'var(--bg-card-elevated)',
            borderColor: 'var(--border-subtle)'
          }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-primary">
              <Link2 size={13} strokeWidth={2.5} />
              <span className="text-[10px] font-extrabold uppercase tracking-wider">
                Associazione al Piano
              </span>
            </div>
            {linkMode !== 'none' && activeLinkedSession ? (
              <span className="text-[9px] font-extrabold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                ✓ Seduta Programmata
              </span>
            ) : (
              <span className="text-[9px] font-extrabold px-2 py-0.5 rounded card-inner text-muted border border-border/40">
                Corsa Libera
              </span>
            )}
          </div>

          <div className="space-y-2">
            {candidateSession && (
              <button
                type="button"
                onClick={() => {
                  setLinkMode('match');
                  setSelectedPlannedId(candidateSession.id);
                  if (candidateSession.expected_rpe) setActRpe(candidateSession.expected_rpe);
                }}
                className={`w-full p-3 rounded-xl text-left border flex items-center justify-between transition cursor-pointer active:scale-[0.99] ${
                  linkMode === 'match' && selectedPlannedId === candidateSession.id
                    ? 'border-primary bg-primary/10 ring-1 ring-primary/40'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:border-slate-500'
                }`}
              >
                <div className="min-w-0 pr-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-bold truncate" style={{ color: 'var(--text-main)' }}>
                      ✓ Collega a: {candidateTitle}
                    </span>
                    {candidateSession.is_key_session && (
                      <span className="text-[9px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-400">
                        Chiave
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] font-medium mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {candidateSession.target_km ? `${candidateSession.target_km} km previsti` : ''}
                    {candidateSession.target_min ? ` · ${candidateSession.target_min} min` : ''}
                    {candidateSession.expected_rpe ? ` · Target RPE ${candidateSession.expected_rpe}/10` : ''}
                  </p>
                </div>

                <span className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                  linkMode === 'match' && selectedPlannedId === candidateSession.id
                    ? 'border-primary bg-primary text-white text-[11px] font-bold'
                    : 'border-slate-500'
                }`}>
                  {linkMode === 'match' && selectedPlannedId === candidateSession.id ? '✓' : ''}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setLinkMode('none');
                setSelectedPlannedId('');
              }}
              className={`w-full p-2.5 rounded-xl text-left border flex items-center justify-between transition cursor-pointer active:scale-[0.99] ${
                linkMode === 'none'
                  ? 'border-primary bg-primary/10 ring-1 ring-primary/40'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:border-slate-500'
              }`}
            >
              <div>
                <span className="text-xs font-bold" style={{ color: 'var(--text-main)' }}>
                  No, è un'uscita libera / extra (non da piano)
                </span>
                <p className="text-[10px] font-medium mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Registra la valutazione senza completare o alterare sedute a calendario
                </p>
              </div>
              <span className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                linkMode === 'none'
                  ? 'border-primary bg-primary text-white text-[11px] font-bold'
                  : 'border-slate-500'
              }`}>
                {linkMode === 'none' ? '✓' : ''}
              </span>
            </button>

            {otherCandidates.length > 0 && (
              <div className="pt-1">
                <select
                  value={linkMode === 'other' ? selectedPlannedId : ''}
                  onChange={(e) => {
                    if (e.target.value) {
                      setLinkMode('other');
                      setSelectedPlannedId(e.target.value);
                      const found = allCandidates.find(c => c.id === e.target.value);
                      if (found?.expected_rpe) setActRpe(found.expected_rpe);
                    }
                  }}
                  className="input-theme w-full p-2.5 text-xs font-semibold"
                >
                  <option value="">Oppure seleziona un'altra seduta del piano...</option>
                  {otherCandidates.map((cand) => (
                    <option key={cand.id} value={cand.id}>
                      {cand.date} · {formatPlannedSessionTitle(cand)} {cand.target_km ? `(${cand.target_km} km)` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* 4. FORM DI VALUTAZIONE POST-CORSA (RPE & DETTAGLI) */}
        <form onSubmit={onSubmit} className="space-y-4 pt-1">
          {/* SELEZIONE RPE (1-10) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <label className="text-xs font-bold block" style={{ color: 'var(--text-main)' }}>
                  Sforzo Percepito (RPE 1-10)
                </label>
                <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  1 = Recupero leggerissimo · 10 = Sforzo massimale
                </span>
              </div>
              <div className="flex items-center gap-2">
                {vsExpectedLabel && (
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${vsExpectedClass}`}>
                    {vsExpectedLabel}
                  </span>
                )}
                <span className="font-condensed text-[24px] font-bold text-primary">
                  {actRpe}/10
                </span>
              </div>
            </div>

            <div className="grid grid-cols-10 gap-1 sm:gap-1.5">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((val) => {
                const isSelected = actRpe === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setActRpe(val)}
                    className={`h-10 rounded-xl font-condensed font-bold text-[15px] cursor-pointer transition active:scale-95 flex items-center justify-center ${
                      isSelected
                        ? 'bg-primary text-white shadow-sm ring-2 ring-primary/40'
                        : 'border text-main hover:border-slate-500'
                    }`}
                    style={{
                      background: isSelected ? 'var(--brand-primary)' : 'var(--bg-card-elevated)',
                      borderColor: isSelected ? 'transparent' : 'var(--border-subtle)',
                      color: isSelected ? '#FFFFFF' : 'var(--text-main)'
                    }}
                  >
                    {val}
                  </button>
                );
              })}
            </div>
          </div>

          {/* ACCORDION DETTAGLI AGGIUNTIVI (RISCALDAMENTO, SENTINELLA, NOTE) */}
          <div 
            className="rounded-xl border overflow-hidden"
            style={{ 
              borderColor: 'var(--border-subtle)',
              background: 'var(--bg-card-elevated)'
            }}
          >
            <button
              type="button"
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="w-full flex items-center justify-between p-3 text-xs font-bold transition cursor-pointer"
              style={{ color: 'var(--text-main)' }}
            >
              <span>Dettagli aggiuntivi (Riscaldamento, Tag Sentinella, Note)</span>
              {showAdvanced ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>

            {showAdvanced && (
              <div className="p-3.5 pt-0 space-y-3 border-t animate-fadeIn" style={{ borderColor: 'var(--border-subtle)' }}>
                {/* Check Riscaldamento & Tag Sentinella */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2">
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold" style={{ color: 'var(--text-main)' }}>
                    <input
                      type="checkbox"
                      checked={actWarmupOk}
                      onChange={(e) => setActWarmupOk(e.target.checked)}
                      className="rounded w-4 h-4 text-primary focus:ring-0 cursor-pointer"
                    />
                    <span>Riscaldamento regolare eseguito</span>
                  </label>

                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>Tag Sentinella:</span>
                    {['A', 'B', 'C'].map((code) => {
                      const isTagSelected = actSentinelTag === code;
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() => setActSentinelTag(isTagSelected ? null : code)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition active:scale-95 ${
                            isTagSelected
                              ? 'bg-amber-500 text-white shadow-xs'
                              : 'border text-muted hover:text-main'
                          }`}
                          style={{
                            borderColor: isTagSelected ? 'transparent' : 'var(--border-subtle)'
                          }}
                        >
                          {code}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Selezione Scarpa Utilizzata */}
                {shoesList && shoesList.length > 0 && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-bold" style={{ color: 'var(--text-main)' }}>
                        👟 Scarpa Utilizzata
                      </label>
                      {selectedShoeId && (
                        <span className="text-[10px] font-semibold text-primary">
                          Auto-collegata
                        </span>
                      )}
                    </div>
                    <select
                      value={selectedShoeId || ''}
                      onChange={(e) => setSelectedShoeId && setSelectedShoeId(e.target.value || null)}
                      className="input-theme w-full p-2.5 text-xs font-semibold rounded-xl"
                    >
                      <option value="">Seleziona scarpa...</option>
                      {shoesList.map((shoe) => {
                        const kmVal = shoe.total_km ?? shoe.km_total ?? 0;
                        const alertVal = shoe.alert_km || 650;
                        const isOver = shoe.is_exceeded || kmVal >= alertVal;
                        return (
                          <option key={shoe.id} value={shoe.id}>
                            {shoe.name} ({kmVal} / {alertVal} km {isOver ? '⚠️ DA CAMBIARE' : ''})
                          </option>
                        );
                      })}
                    </select>
                  </div>
                )}

                {/* Note Seduta */}
                <input
                  type="text"
                  value={actNote}
                  onChange={(e) => setActNote(e.target.value)}
                  placeholder="Note sulle sensazioni o percorso (opzionale)"
                  className="input-theme w-full p-2.5 text-xs font-semibold"
                />
              </div>
            )}
          </div>

          {/* 5. AZIONE PRINCIPALE A 1-TAP */}
          <div className="space-y-2 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="h-[52px] w-full rounded-xl text-[15px] font-extrabold text-white transition hover:brightness-110 active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2 shadow-md btn-athletic"
              style={{ background: 'var(--brand-primary)' }}
            >
              <span>{saving ? 'Salvataggio...' : '✓ Salva Valutazione nel Diario'}</span>
            </button>

            {onIgnore && (
              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={onIgnore}
                  className="text-xs font-semibold hover:underline cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Valuta più tardi
                </button>
              </div>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
