import React, { useState } from 'react';
import { Activity, TrendingUp, X } from 'lucide-react';

export default function BiomarkerCapsules({ decisionData, morningLogData }) {
  const [active, setActive] = useState(null);

  // Valori reali da Supabase (o stato neutro se non ancora registrati oggi)
  const hasLogged = Boolean(morningLogData);
  const sleepValue = morningLogData?.sleep_q ? `${morningLogData.sleep_q}/5` : '--';
  const hrValue = morningLogData?.rhr 
    ? `${morningLogData.rhr} bpm` 
    : (decisionData?.signals?.s2_details?.rhr ? `${decisionData.signals.s2_details.rhr} bpm` : '--');
  const legsValue = morningLogData?.legs ? `${morningLogData.legs}/5` : '--';
  const painValue = morningLogData?.pain_level != null ? `${morningLogData.pain_level}/10` : (hasLogged ? '0/10' : '--');

  const s1Transparency = decisionData?.transparency?.find(t => t.signal === 'S1');
  const s2Transparency = decisionData?.transparency?.find(t => t.signal === 'S2');
  const s3Transparency = decisionData?.transparency?.find(t => t.signal === 'S3');
  const s4Transparency = decisionData?.transparency?.find(t => t.signal === 'S4');
  const s5Transparency = decisionData?.transparency?.find(t => t.signal === 'S5');

  const items = [
    {
      id: 'S1',
      icon: '💤',
      label: 'Sonno',
      value: sleepValue,
      status: s1Transparency?.status === 'triggered' ? 'caution' : (hasLogged ? 'good' : 'neutral'),
      description: 'Qualità del sonno e recupero autonomo',
      scientific: s1Transparency?.message || (hasLogged ? 'Sonno registrato. Recupero autonomo regolare.' : 'Nessun dato registrato per oggi. Compila il check-in mattutino.'),
      recommendation: hasLogged ? 'Parametro sonno stabile.' : 'Tocca "Check-in" in alto per registrare le sensazioni al risveglio.'
    },
    {
      id: 'S2',
      icon: '💓',
      label: 'FC Riposo',
      value: hrValue,
      status: s2Transparency?.status === 'triggered' ? 'caution' : (hrValue !== '--' ? 'good' : 'neutral'),
      description: 'Frequenza cardiaca basale mattutina',
      scientific: s2Transparency?.message || (hrValue !== '--' ? 'Frequenza cardiaca al risveglio regolare.' : 'Dato FC a riposo non pervenuto da Intervals.icu o check-in.'),
      recommendation: hrValue !== '--' ? 'Efficienza miocardica stabile.' : 'Viene rilevata in automatico da Intervals.icu o inseribile nel check-in.'
    },
    {
      id: 'S3',
      icon: '🦵',
      label: 'Gambe',
      value: legsValue,
      status: s3Transparency?.status === 'triggered' ? 'caution' : (hasLogged ? 'good' : 'neutral'),
      description: 'Percezione muscolare e freschezza arti',
      scientific: s3Transparency?.message || (hasLogged ? 'Tono muscolare nella norma.' : 'Sensazioni muscolari non ancora inserite per oggi.'),
      recommendation: hasLogged ? 'Puoi svolgere il riscaldamento previsto.' : 'Compila il check-in mattutino in alto.'
    },
    {
      id: 'S4',
      icon: '📈',
      label: 'Carico',
      value: 'OK',
      status: s4Transparency?.status === 'triggered' ? 'caution' : 'good',
      description: 'Bilanciamento carico (ACWR)',
      scientific: s4Transparency?.message || 'Rapporto di carico acuto/cronico equilibrato. Risposta cardiaca e disaccoppiamento aerobico in linea con il piano.',
      recommendation: 'Carico equilibrato. Puoi completare la seduta senza modifiche.'
    },
    {
      id: 'S5',
      icon: '⚠️',
      label: 'Dolore (Pain)',
      value: painValue,
      status: (morningLogData?.pain_level >= 3 || s5Transparency?.status === 'triggered') ? 'warning' : 'good',
      description: 'Livello fastidio e sicurezza tendinea',
      scientific: s5Transparency?.message || (morningLogData?.pain_level >= 3 ? `Fastidio registrato a livello ${morningLogData.pain_level}/10 su scala NRS.` : 'Nessun dolore muscolo-scheletrico segnalato. Articolazioni e tendini in stato di sicurezza.'),
      recommendation: morningLogData?.pain_level >= 3
        ? 'Override dolore attivo: evita tassativamente qualità e discese. Scala a corsa facilissima o riposo.'
        : 'Appoggio regolare e sicuro. Mantieni una buona cadenza durante la corsa.'
    }
  ];

  return (
    <>
      <div className="px-6 mt-7">
        <div className="grid grid-cols-2 gap-x-6">
          {items.slice(0, 4).map((biomarker) => (
            <button 
              key={biomarker.id} 
              onClick={() => setActive(biomarker)} 
              className="flex items-center justify-between border-t py-3 text-left transition active:opacity-60 cursor-pointer" 
              style={{ borderColor: 'var(--border-soft)' }}
            >
              <span className="text-[12px] font-medium" style={{ color: 'var(--text-muted)' }}>
                {biomarker.label}
              </span>
              <span 
                className={`font-condensed text-[17px] font-bold ${
                  biomarker.status === 'warning' ? 'text-primary' : (biomarker.status === 'caution' ? 'text-amber-500' : '')
                }`} 
                style={{ color: biomarker.status === 'good' ? 'var(--text-main)' : undefined }}
              >
                {biomarker.value}
              </span>
            </button>
          ))}
        </div>

        {/* Riga Pain level a tutta larghezza con border-y a vivo */}
        <button 
          onClick={() => setActive(items[4])} 
          className="flex w-full items-center justify-between border-y py-3 text-left transition active:opacity-60 cursor-pointer" 
          style={{ borderColor: 'var(--border-soft)' }}
        >
          <span className="text-[12px] font-medium" style={{ color: 'var(--text-muted)' }}>
            Livello dolore
          </span>
          <span 
            className={`font-condensed text-[17px] font-bold ${
              items[4].status === 'warning' ? 'text-primary animate-pulse' : ''
            }`} 
            style={{ color: items[4].status === 'good' ? 'var(--text-main)' : undefined }}
          >
            {items[4].value}
          </span>
        </button>
      </div>

      {/* Bottom Sheet Animato esatto stile Bolt */}
      {active && (
        <div 
          className="fixed inset-0 z-50 flex flex-col justify-end animate-fadeIn" 
          onClick={() => setActive(null)}
        >
          <div className="absolute inset-0 bg-black/60 backdrop-blur-xs" />
          
          <div 
            className="relative animate-slide-up rounded-t-[26px] p-6 pb-8 max-w-lg w-full mx-auto" 
            style={{ background: 'var(--bg-card)' }} 
            onClick={(e) => e.stopPropagation()}
          >
            <div 
              className="mx-auto mb-5 h-1 w-10 rounded-full" 
              style={{ background: 'var(--border-soft)' }} 
            />

            <button 
              onClick={() => setActive(null)} 
              className="absolute right-5 top-5 flex h-8 w-8 items-center justify-center rounded-full text-muted hover:text-main cursor-pointer" 
              style={{ background: 'var(--bg-card-elevated)' }}
            >
              <X size={16} />
            </button>

            <div className="flex items-center gap-3 mb-5">
              <div 
                className="flex h-11 w-11 items-center justify-center rounded-full text-xl" 
                style={{ background: 'var(--bg-card-elevated)' }}
              >
                {active.icon}
              </div>
              <div>
                <h4 className="text-[17px] font-bold" style={{ color: 'var(--text-main)' }}>
                  {active.label}
                </h4>
                <p className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                  {active.description}
                </p>
              </div>
              <strong 
                className="ml-auto font-condensed text-[24px] font-bold" 
                style={{ color: 'var(--text-main)' }}
              >
                {active.value}
              </strong>
            </div>

            <div className="mb-4 flex items-center gap-2">
              <Activity size={14} style={{ color: 'var(--text-tertiary)' }} />
              <span className="text-[11px] font-bold uppercase tracking-wide" style={{ color: 'var(--text-tertiary)' }}>
                Analisi Fisiologica Athena
              </span>
            </div>
            <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              {active.scientific}
            </p>

            <div className="mt-5 border-l-2 border-primary pl-3">
              <div className="mb-1 flex items-center gap-2">
                <TrendingUp size={14} className="text-primary" />
                <span className="text-[11px] font-bold uppercase tracking-wide text-primary">
                  Consiglio Coach
                </span>
              </div>
              <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text-main)' }}>
                {active.recommendation}
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
