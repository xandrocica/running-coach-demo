/**
 * Firewall dei Guardrails Fisiologici Deterministici
 * Eseguito a valle dei generatori di piani prima della persistenza o dell'esposizione UI.
 * 
 * Regole Fisiologiche Applicate:
 * 1. Cap Sentinella C / Lungo: Max 30% del volume settimanale (33% su 3gg) e max 105 min in fase base.
 * 2. Spaziatura Minima Qualità: Almeno 48h di distanziamento tra lavori qualitativi/intensi.
 * 3. Volume Frazioni Veloci: Max 20% del volume settimanale totale dedicato a frazioni ad alta intensità.
 * 4. Normalizzazione Automatica: Corregge direttamente i valori garantendo la coerenza del piano.
 * 
 * Riferimento: Protocollo Scientifico Athena Coach
 */

import { addDays, getLocalDateStr } from '../dateUtils';

/**
 * Identifica se una seduta è considerata di "qualità/alta intensità"
 */
function isQualitySession(session) {
  if (!session) return false;
  const type = (session.type || '').toLowerCase();
  if (['qualita', 'ripetute', 'soglia', 'test', 'gara', 'fartlek'].includes(type)) {
    return true;
  }
  // Seduta chiave con sforzo atteso elevato (escluso il lungo puro)
  if (session.is_key_session && session.expected_rpe >= 7 && type !== 'lungo') {
    return true;
  }
  return false;
}

/**
 * Calcola la differenza in giorni tra due stringhe di data 'YYYY-MM-DD'
 */
function getDaysDiff(dateStrA, dateStrB) {
  if (!dateStrA || !dateStrB) return 999;
  const tA = new Date(dateStrA).getTime();
  const tB = new Date(dateStrB).getTime();
  return Math.abs(Math.round((tB - tA) / (1000 * 60 * 60 * 24)));
}

/**
 * Applica tutti i guardrail fisiologici a un piano generato, normalizzando
 * e correggendo automaticamente qualsiasi anomalia o rischio di sovraccarico.
 * 
 * Funzione pura: restituisce un nuovo oggetto plan con tutte le correzioni applicate.
 * 
 * @param {object} plan - Oggetto piano restituito da baseBuildingGenerator o racePlanGenerator
 * @param {object} [athleteProfile={}] - Profilo atleta opzionale (v0Km, infortuni, preferenze)
 * @returns {object} Piano normalizzato e validato al 100%
 */
export function enforcePhysiologicalGuardrails(plan, athleteProfile = {}) {
  if (!plan || !plan.weeks || !Array.isArray(plan.weeks)) {
    return plan;
  }

  const violationsFixed = [];
  const daysPerWeek = Number(plan.daysPerWeek || plan.frequencyDays || (plan.preferredDays ? plan.preferredDays.length : 3)) || 3;
  const is3Days = daysPerWeek <= 3;
  const maxLongRunRatio = is3Days ? 0.33 : 0.30; // 33% per 3 giorni, 30% per 4+ giorni
  const MAX_LONG_RUN_MINUTES_BASE = 105; // 1h 45m massimo per la fase di costruzione base

  // Clona in profondità le settimane e le sessioni
  const clonedWeeks = plan.weeks.map(week => ({
    ...week,
    sessions: (week.sessions || []).map(s => ({ ...s }))
  }));

  // =========================================================================
  // 1. CAP SENTINELLA C / LUNGO & VOLUME FRAZIONI QUALITÀ (Per ogni settimana)
  // =========================================================================
  clonedWeeks.forEach((week, weekIdx) => {
    const weekNumber = week.weekNumber || week.weekNum || (weekIdx + 1);
    const sessions = week.sessions;
    if (!sessions || sessions.length === 0) return;

    // Volume target nominale della settimana
    const weekTargetKm = Number(week.targetKm || week.totalKm) || sessions.reduce((acc, s) => acc + (Number(s.target_km) || 0), 0);

    // Trova la seduta del Lungo (Sentinella C o tipo 'lungo')
    const longSession = sessions.find(s => s.type === 'lungo' || s.sentinel_tag === 'C');
    if (longSession && weekTargetKm > 0) {
      const currentLongKm = Number(longSession.target_km) || 0;
      const allowedLongKm = Math.round(weekTargetKm * maxLongRunRatio * 10) / 10;

      // Verifica 1: Quota percentuale del lungo
      if (currentLongKm > allowedLongKm) {
        const excessKm = Math.round((currentLongKm - allowedLongKm) * 10) / 10;
        longSession.target_km = allowedLongKm;
        
        // Riscala la durata del lungo proporzionalmente
        if (longSession.target_min && currentLongKm > 0) {
          longSession.target_min = Math.round((longSession.target_min * (allowedLongKm / currentLongKm)));
        }

        // Ridistribuisci i km in eccesso sulle sedute facili non-chiave per mantenere il volume
        const easyNonKeySessions = sessions.filter(s => s !== longSession && s.type === 'facile' && !s.is_key_session);
        if (easyNonKeySessions.length > 0) {
          const addPerSession = Math.round((excessKm / easyNonKeySessions.length) * 10) / 10;
          easyNonKeySessions.forEach(s => {
            const origKm = Number(s.target_km) || 0;
            const pacePerKm = origKm > 0 && s.target_min ? s.target_min / origKm : 5.5;
            s.target_km = Math.round((origKm + addPerSession) * 10) / 10;
            if (s.target_min != null && Number(s.target_km) > 0) {
              s.target_min = Math.round(s.target_km * pacePerKm);
            }
          });
        }

        violationsFixed.push(
          `Settimana ${weekNumber}: Cap Lungo applicato. Ridotto da ${currentLongKm} km a ${allowedLongKm} km (massimo ${Math.round(maxLongRunRatio * 100)}% del volume settimanale di ${weekTargetKm} km).`
        );
      }

      // Verifica 2: Cap durata massima 105 minuti per fase di base
      const isBasePhase = !week.phaseKind || week.phaseKind === 'base' || plan.source === 'base_building_generator';
      if (isBasePhase && longSession.target_min && longSession.target_min > MAX_LONG_RUN_MINUTES_BASE) {
        const originalMinutes = longSession.target_min;
        longSession.target_min = MAX_LONG_RUN_MINUTES_BASE;
        
        // Se la durata eccedeva notevolmente, riallinea anche i km al ritmo stimato
        const paceMin = originalMinutes / (longSession.target_km || 1);
        longSession.target_km = Math.round((MAX_LONG_RUN_MINUTES_BASE / paceMin) * 10) / 10;

        violationsFixed.push(
          `Settimana ${weekNumber}: Durata Lungo limitata a ${MAX_LONG_RUN_MINUTES_BASE} minuti (da ${originalMinutes} min) per tutela articolare nella fase di base.`
        );
      }
    }

    // Verifica 3: Cap Volume Frazioni Veloci (Max 20% sulla SOMMA settimanale delle sedute di qualità)
    const maxQualityKmAllowed = Math.round(weekTargetKm * 0.20 * 10) / 10;
    const qualitySessions = sessions.filter((s) => isQualitySession(s) && Number(s.qualityDistanceKm || 0) > 0);
    const totalQualityKm = Math.round(
      qualitySessions.reduce((acc, s) => acc + Number(s.qualityDistanceKm || 0), 0) * 10
    ) / 10;

    if (totalQualityKm > maxQualityKmAllowed && totalQualityKm > 0) {
      const scaleFactor = maxQualityKmAllowed / totalQualityKm;
      qualitySessions.forEach((session) => {
        const origQ = Number(session.qualityDistanceKm || 0);
        const scaledQ = Math.round(origQ * scaleFactor * 10) / 10;
        session.qualityDistanceKm = scaledQ;
      });
      violationsFixed.push(
        `Settimana ${weekNumber}: Frazioni veloci ridotte da ${totalQualityKm} km a ${maxQualityKmAllowed} km (max 20% del volume settimanale complessivo).`
      );
    }

    // Verifica 4: Tutela Dolore S5 attivo sulla Settimana 1 se fornito in athleteProfile
    const activePain = Number(athleteProfile?.pain_level || 0);
    if (weekNumber === 1 && activePain >= 3) {
      sessions.forEach((session) => {
        if (activePain >= 5 && session.type !== 'riposo') {
          session.type = 'riposo';
          session.target_km = 0;
          session.target_min = 0;
          session.is_key_session = false;
          session.description = 'STOP cautelativo: dolore S5 >= 5/10 attivo.';
        } else if (activePain >= 3 && (isQualitySession(session) || session.type === 'lungo')) {
          session.type = 'facile';
          session.is_key_session = false;
          session.qualityDistanceKm = 0;
          session.description = '[Tutela S5] Ridotta a corsa facile di scarico per dolore attivo.';
        }
      });
      violationsFixed.push(
        `Settimana 1: Override dolore S5 (${activePain}/10) applicato per prevenzione infortuni.`
      );
    }

    // Ricalcola il totale km effettivo della settimana
    const recomputedWeekKm = Math.round(sessions.reduce((acc, s) => acc + (Number(s.target_km) || 0), 0) * 10) / 10;
    week.targetKm = recomputedWeekKm;
    if (week.totalKm !== undefined) week.totalKm = recomputedWeekKm;
  });

  // =========================================================================
  // 2. SPAZIATURA MINIMA QUALITÀ (>= 48 ORE TRA SEDUTE INTENSE)
  // =========================================================================
  const allClonedSessions = clonedWeeks.flatMap(w => w.sessions);
  // Ordina temporalmente tutte le sessioni del piano
  allClonedSessions.sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  let lastQualitySession = null;

  for (let i = 0; i < allClonedSessions.length; i++) {
    const session = allClonedSessions[i];
    if (!isQualitySession(session)) continue;

    if (lastQualitySession) {
      const daysBetween = getDaysDiff(lastQualitySession.date, session.date);

      // Se distano meno di 2 giorni (es. 0 o 1 giorno = meno di 48 ore) -> Collisione!
      if (daysBetween < 2) {
        // Conversione conservativa a corsa facile rigenerante per tutelare il recupero
        const originalType = session.type;
        const originalTitle = session.title || 'Seduta di Qualità';

        session.type = 'facile';
        session.title = `${originalTitle} • Modificata in Corsa Facile`;
        session.description = `${session.description || ''} • [Guardrail Spaziatura]: Convertita automaticamente in corsa facile rigenerante per rispettare la spaziatura minima di 48 ore dalla qualità precedente (${lastQualitySession.date}).`;
        session.expected_rpe = 4;
        session.is_key_session = false;
        session.qualityDistanceKm = 0;
        session.sentinel_tag = null;
        session.badge = '🛡️ Spaziatura Protetta';

        violationsFixed.push(
          `Collisione Qualità (${lastQualitySession.date} e ${session.date}): La seduta del ${session.date} (${originalType}) è stata convertita in Corsa Facile per garantire almeno 48 ore di recupero.`
        );
        // Non aggiorniamo lastQualitySession perché questa seduta è ora diventata facile
        continue;
      }
    }

    lastQualitySession = session;
  }

  // Sincronizza l'elenco piatto delle sessioni
  const finalFlatSessions = clonedWeeks.flatMap(w => w.sessions);
  const finalTotalKm = Math.round(finalFlatSessions.reduce((acc, s) => acc + (Number(s.target_km) || 0), 0) * 10) / 10;

  return {
    ...plan,
    totalKm: finalTotalKm,
    totalPlannedKm: finalTotalKm,
    weeks: clonedWeeks,
    sessions: finalFlatSessions,
    guardrails_applied: {
      evaluated: true,
      adjusted: violationsFixed.length > 0,
      violationsCount: violationsFixed.length,
      violationsFixed
    }
  };
}
