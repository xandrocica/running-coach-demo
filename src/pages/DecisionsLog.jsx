import React, { useState, useEffect } from 'react';
import { getDecisionsHistory } from '../lib/selfCoaching';
import { formatDate } from '../lib/dateUtils';

export default function DecisionsLog() {
  const [decisions, setDecisions] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getDecisionsHistory(50)
      .then(setDecisions)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const getBadgeColor = (color) => {
    switch (color) {
      case 'stop_pain':
      case 'red':
        return 'bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20';
      case 'override_pain':
      case 'yellow':
        return 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20';
      case 'green':
      default:
        return 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20';
    }
  };

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-7 w-48 card-inner rounded-xl"></div>
        {[...Array(4)].map((_, i) => (
          <div key={i} className="h-28 card-inner rounded-2xl"></div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-black text-main tracking-tight">Registro Decisioni</h1>
        <p className="text-xs text-muted font-medium mt-0.5">
          Tracciabilità completa di ogni suggerimento, versione delle regole e decisione effettiva presa.
        </p>
      </div>

      {decisions.length === 0 ? (
        <div className="card-theme rounded-3xl p-10 text-center space-y-2">
          <p className="text-main font-bold text-sm">Nessuna decisione registrata finora.</p>
          <p className="text-muted text-xs">
            Ogni volta che confermi una scelta nella pagina "Oggi", verrà salvata qui con la versione delle regole usata.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {decisions.map((dec) => {
            const dateStr = formatDate(dec.created_at || dec.date);

            return (
              <div
                key={dec.id}
                className="card-theme rounded-2xl p-4 md:p-5 space-y-3 transition-all hover:shadow-md"
              >
                <div className="flex justify-between items-start flex-wrap gap-2">
                  <div className="flex items-center space-x-2">
                    <span className="text-xs font-extrabold text-main capitalize">{dateStr}</span>
                    <span className={`text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${getBadgeColor(dec.suggested_color)}`}>
                      {dec.suggested_color}
                    </span>
                  </div>

                  <span className="text-[10px] text-muted font-semibold card-inner px-2 py-0.5 rounded-md">
                    Regole: v{dec.rule_version}
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="text-xs text-muted">
                    <span className="font-bold text-main">Suggerimento: </span>
                    <span className="italic">{dec.suggested_action}</span>
                  </div>
                  <div className="text-xs text-main">
                    <span className="font-bold text-primary">Tua Decisione: </span>
                    <span className="font-semibold">{dec.user_decision}</span>
                  </div>
                  {dec.user_note && (
                    <div className="text-[11px] text-muted card-inner p-2 rounded-lg mt-1 border border-border/40 font-medium">
                      <span className="font-bold text-main">Nota atleta: </span> {dec.user_note}
                    </div>
                  )}
                </div>

                {dec.reasons_json && dec.reasons_json.length > 0 && (
                  <div className="pt-2 border-t border-border/40">
                    <span className="text-[9px] font-bold text-muted uppercase tracking-wider block mb-1">
                      Fattori Determinanti
                    </span>
                    <ul className="text-[10px] text-muted space-y-0.5">
                      {dec.reasons_json.map((r, idx) => (
                        <li key={idx} className="flex items-baseline space-x-1">
                          <span className="text-muted">•</span>
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
