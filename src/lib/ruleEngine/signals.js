/**
 * Calcolo deterministico dei 5 Segnali Giornalieri (S1 - S5)
 * Funzioni pure prive di effetti collaterali o accesso al DB.
 */

/**
 * Calcola la media e la deviazione standard di una serie numerica
 */
export function calculateStats(values) {
  if (!values || values.length === 0) return { mean: 0, sd: 0, count: 0 };
  const valid = values.filter(v => typeof v === 'number' && !isNaN(v));
  if (valid.length === 0) return { mean: 0, sd: 0, count: 0 };
  
  const mean = valid.reduce((acc, v) => acc + v, 0) / valid.length;
  if (valid.length === 1) return { mean, sd: 0, count: 1 };
  
  const variance = valid.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / (valid.length - 1);
  const sd = Math.sqrt(variance);
  return { mean, sd, count: valid.length };
}

/**
 * Calcola la mediana di un array di numeri
 */
export function calculateMedian(values) {
  if (!values || values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Normalizza l'etichetta Garmin dello stato HRV
 */
export function isGarminLabelUnbalanced(label) {
  if (!label) return false;
  const normalized = label.toLowerCase().trim();
  // Qualsiasi stato diverso da equilibrato/balanced viene considerato fuori range
  return normalized !== 'equilibrato' && normalized !== 'balanced';
}

/**
 * Valuta il Segnale S1 — HRV
 * @param {Array} wellnessHistory - Dati wellness ordinati dal più recente al meno recente
 * @param {Object} config - Configurazione S1
 */
export function evaluateS1(wellnessHistory = [], config) {
  const reqNights = config.consecutive_nights || 3;
  const baselineNights = config.baseline_nights || 28;
  const kSd = config.k_sd ?? 1.0;
  const mode = config.mode || 'label_or_computed';

  // Abbiamo almeno reqNights dati recenti?
  if (!wellnessHistory || wellnessHistory.length < reqNights) {
    return {
      active: false,
      status: 'unknown',
      reasons: ['Dati HRV insufficienti (richieste almeno ' + reqNights + ' notti consecutive).'],
      details: { availableNights: wellnessHistory ? wellnessHistory.length : 0 },
      transparency: {
        signal: 'S1',
        metric: 'HRV notturna',
        status: 'unknown',
        actualValue: null,
        thresholdValue: null,
        delta: null,
        deltaText: 'Dati insufficienti',
        unit: 'ms'
      }
    };
  }

  const recentNights = wellnessHistory.slice(0, reqNights);
  
  // Modalità 'label': verifica l'etichetta Garmin
  if (mode === 'label' || mode === 'label_or_computed') {
    const hasLabels = recentNights.every(w => w.hrv_status_label !== null && w.hrv_status_label !== undefined);
    if (hasLabels) {
      const allUnbalanced = recentNights.every(w => isGarminLabelUnbalanced(w.hrv_status_label));
      if (allUnbalanced) {
        const latestLabel = recentNights[0].hrv_status_label;
        return {
          active: true,
          status: 'triggered',
          mode_used: 'label',
          reasons: [`HRV fuori range (etichetta Garmin '${latestLabel}') per ${reqNights} notti consecutive.`],
          details: { nights: recentNights.map(n => ({ date: n.date, label: n.hrv_status_label })) },
          transparency: {
            signal: 'S1',
            metric: 'HRV notturna',
            status: 'triggered',
            actualValue: latestLabel,
            thresholdValue: 'equilibrato',
            delta: null,
            deltaText: `Etichetta '${latestLabel}' (soglia: 'equilibrato')`,
            unit: 'label'
          }
        };
      } else if (mode === 'label') {
        const latestLabel = recentNights[0].hrv_status_label;
        return {
          active: false,
          status: 'ok',
          mode_used: 'label',
          reasons: [],
          details: { nights: recentNights.map(n => ({ date: n.date, label: n.hrv_status_label })) },
          transparency: {
            signal: 'S1',
            metric: 'HRV notturna',
            status: 'ok',
            actualValue: latestLabel,
            thresholdValue: 'equilibrato',
            delta: null,
            deltaText: `Etichetta '${latestLabel}' nella norma`,
            unit: 'label'
          }
        };
      }
    } else if (mode === 'label') {
      return {
        active: false,
        status: 'unknown',
        reasons: ['Etichetta HRV Garmin non disponibile per tutte le ultime ' + reqNights + ' notti.'],
        details: {},
        transparency: {
          signal: 'S1',
          metric: 'HRV notturna',
          status: 'unknown',
          actualValue: null,
          thresholdValue: null,
          delta: null,
          deltaText: 'Etichetta assente',
          unit: 'label'
        }
      };
    }
  }

  // Modalità 'computed' (o fallback da label_or_computed se etichette assenti)
  const numericNights = wellnessHistory.filter(w => typeof w.hrv === 'number' && !isNaN(w.hrv));
  if (numericNights.length < reqNights) {
    return {
      active: false,
      status: 'unknown',
      reasons: ['Dati numerici HRV insufficienti.'],
      details: {},
      transparency: {
        signal: 'S1',
        metric: 'HRV notturna',
        status: 'unknown',
        actualValue: null,
        thresholdValue: null,
        delta: null,
        deltaText: 'Meno di ' + reqNights + ' notti con valore numerico',
        unit: 'ms'
      }
    };
  }

  // Calcola baseline sulle notti successive o sull'intero storico disponibile
  const baselineValues = numericNights.slice(reqNights, reqNights + baselineNights).map(w => w.hrv);
  const baselineStats = calculateStats(baselineValues.length >= 7 ? baselineValues : numericNights.map(w => w.hrv));

  if (baselineStats.count < 7) {
    return {
      active: false,
      status: 'unknown',
      reasons: ['Storico HRV inferiore a 7 notti: impossibile stabilire una baseline affidabile.'],
      details: { baselineCount: baselineStats.count },
      transparency: {
        signal: 'S1',
        metric: 'HRV notturna',
        status: 'unknown',
        actualValue: Math.round(numericNights[0].hrv),
        thresholdValue: null,
        delta: null,
        deltaText: 'Baseline < 7 notti',
        unit: 'ms'
      }
    };
  }

  const lowerBound = baselineStats.mean - (kSd * baselineStats.sd);
  const recentValues = numericNights.slice(0, reqNights);
  const allBelow = recentValues.every(w => w.hrv < lowerBound);
  const actualHrv = Math.round(recentValues[0].hrv);
  const thresholdHrv = Math.round(lowerBound);
  const deltaHrv = actualHrv - thresholdHrv;

  if (allBelow) {
    return {
      active: true,
      status: 'triggered',
      mode_used: 'computed',
      reasons: [`HRV sotto la baseline (${Math.round(baselineStats.mean)} - ${kSd}*SD = ${thresholdHrv} ms) per ${reqNights} notti consecutive. Misurazione: ${actualHrv} ms (${deltaHrv} ms).`],
      details: {
        recentValues: recentValues.map(v => ({ date: v.date, hrv: v.hrv })),
        baselineMean: Math.round(baselineStats.mean),
        baselineSd: Math.round(baselineStats.sd),
        lowerBound: thresholdHrv
      },
      transparency: {
        signal: 'S1',
        metric: 'HRV notturna',
        status: 'triggered',
        actualValue: actualHrv,
        thresholdValue: thresholdHrv,
        delta: deltaHrv,
        deltaText: `${deltaHrv} ms sotto la soglia minima (${thresholdHrv} ms)`,
        unit: 'ms'
      }
    };
  }

  return {
    active: false,
    status: 'ok',
    mode_used: 'computed',
    reasons: [],
    details: {
      recentValues: recentValues.map(v => ({ date: v.date, hrv: v.hrv })),
      baselineMean: Math.round(baselineStats.mean),
      lowerBound: thresholdHrv
    },
    transparency: {
      signal: 'S1',
      metric: 'HRV notturna',
      status: 'ok',
      actualValue: actualHrv,
      thresholdValue: thresholdHrv,
      delta: deltaHrv,
      deltaText: `${actualHrv} ms nella norma (soglia min: ${thresholdHrv} ms)`,
      unit: 'ms'
    }
  };
}

/**
 * Valuta il Segnale S2 — FC a Riposo (RHR)
 * @param {Array} wellnessHistory - Dati wellness ordinati dal più recente al meno recente
 * @param {Object} config - Configurazione S2
 */
export function evaluateS2(wellnessHistory = [], config) {
  const reqDays = config.consecutive_days || 2;
  const deltaBpm = config.delta_bpm || 5;
  const baselineDays = config.baseline_days || 28;

  const validEntries = (wellnessHistory || []).filter(w => typeof w.rhr === 'number' && w.rhr > 0);
  if (validEntries.length < reqDays) {
    return {
      active: false,
      status: 'unknown',
      reasons: ['Dati FC a riposo insufficienti (richiesti almeno ' + reqDays + ' giorni).'],
      details: {},
      transparency: {
        signal: 'S2',
        metric: 'FC a riposo',
        status: 'unknown',
        actualValue: null,
        thresholdValue: null,
        delta: null,
        deltaText: 'Dati insufficienti',
        unit: 'bpm'
      }
    };
  }

  const recent = validEntries.slice(0, reqDays);
  // Baseline calcolata sui giorni precedenti ai reqDays
  const baselineEntries = validEntries.slice(reqDays, reqDays + baselineDays);
  const baselineStats = calculateStats(baselineEntries.length >= 7 ? baselineEntries.map(e => e.rhr) : validEntries.map(e => e.rhr));

  if (baselineStats.count < 7) {
    return {
      active: false,
      status: 'unknown',
      reasons: ['Storico FC a riposo insufficiente per stabilire una baseline (< 7 giorni).'],
      details: {},
      transparency: {
        signal: 'S2',
        metric: 'FC a riposo',
        status: 'unknown',
        actualValue: Math.round(recent[0].rhr),
        thresholdValue: null,
        delta: null,
        deltaText: 'Baseline < 7 giorni',
        unit: 'bpm'
      }
    };
  }

  const threshold = baselineStats.mean + deltaBpm;
  const allAbove = recent.every(e => e.rhr >= threshold);
  const actualRhr = Math.round(recent[0].rhr);
  const thresholdRhr = Math.round(threshold);
  const baselineMean = Math.round(baselineStats.mean);
  const deltaRhr = actualRhr - baselineMean;

  if (allAbove) {
    return {
      active: true,
      status: 'triggered',
      reasons: [`FC a riposo >= baseline + ${deltaBpm} bpm (media: ${baselineMean} bpm, soglia: ${thresholdRhr} bpm) per ${reqDays} mattine consecutive. Misurazione: ${actualRhr} bpm (+${deltaRhr} bpm).`],
      details: {
        recent: recent.map(r => ({ date: r.date, rhr: r.rhr })),
        baselineMean,
        threshold: thresholdRhr
      },
      transparency: {
        signal: 'S2',
        metric: 'FC a riposo',
        status: 'triggered',
        actualValue: actualRhr,
        thresholdValue: thresholdRhr,
        delta: deltaRhr,
        deltaText: `+${deltaRhr} bpm sopra la baseline media (${baselineMean} bpm)`,
        unit: 'bpm'
      }
    };
  }

  return {
    active: false,
    status: 'ok',
    reasons: [],
    details: {
      recent: recent.map(r => ({ date: r.date, rhr: r.rhr })),
      baselineMean,
      threshold: thresholdRhr
    },
    transparency: {
      signal: 'S2',
      metric: 'FC a riposo',
      status: 'ok',
      actualValue: actualRhr,
      thresholdValue: thresholdRhr,
      delta: deltaRhr,
      deltaText: `${actualRhr} bpm nella norma (baseline: ${baselineMean} bpm, soglia max: ${thresholdRhr} bpm)`,
      unit: 'bpm'
    }
  };
}

/**
 * Valuta il Segnale S3 — Sensazioni Soggettive (Sonno, Gambe, Energia)
 * @param {Array} dailyLogs - Diario rapido ordinato dal più recente
 * @param {Object} config - Configurazione S3
 */
export function evaluateS3(dailyLogs = [], config) {
  const reqDays = config.consecutive_days || 2;
  const threshold = config.threshold || 2;
  const minItems = config.min_items || 2;
  const items = config.items || ['sleep_q', 'legs', 'energy'];

  if (!dailyLogs || dailyLogs.length < reqDays) {
    return {
      active: false,
      status: 'unknown',
      reasons: ['Diario del mattino non compilato per almeno ' + reqDays + ' giorni consecutivi.'],
      details: {},
      transparency: {
        signal: 'S3',
        metric: 'Sensazioni soggettive',
        status: 'unknown',
        actualValue: null,
        thresholdValue: threshold,
        delta: null,
        deltaText: 'Meno di ' + reqDays + ' check-in',
        unit: '/5'
      }
    };
  }

  const recentLogs = dailyLogs.slice(0, reqDays);

  const daysTriggered = recentLogs.every(log => {
    let lowCount = 0;
    for (const key of items) {
      if (typeof log[key] === 'number' && log[key] <= threshold) {
        lowCount++;
      }
    }
    return lowCount >= minItems;
  });

  const latestLog = recentLogs[0];
  const actualScores = {
    sleep_q: latestLog?.sleep_q ?? null,
    legs: latestLog?.legs ?? null,
    energy: latestLog?.energy ?? null
  };

  if (daysTriggered) {
    return {
      active: true,
      status: 'triggered',
      reasons: [`Almeno ${minItems} parametri tra ${items.join(', ')} <= ${threshold} per ${reqDays} giorni consecutivi.`],
      details: { logs: recentLogs.map(l => ({ date: l.date, sleep_q: l.sleep_q, legs: l.legs, energy: l.energy })) },
      transparency: {
        signal: 'S3',
        metric: 'Sensazioni soggettive',
        status: 'triggered',
        actualValue: actualScores,
        thresholdValue: threshold,
        delta: null,
        deltaText: `Parametri <= ${threshold}/5 per ${reqDays} giorni`,
        unit: '/5'
      }
    };
  }

  return {
    active: false,
    status: 'ok',
    reasons: [],
    details: { logs: recentLogs.map(l => ({ date: l.date, sleep_q: l.sleep_q, legs: l.legs, energy: l.energy })) },
    transparency: {
      signal: 'S3',
      metric: 'Sensazioni soggettive',
      status: 'ok',
      actualValue: actualScores,
      thresholdValue: threshold,
      delta: null,
      deltaText: 'Sensazioni nella norma (> 2/5)',
      unit: '/5'
    }
  };
}

/**
 * Valuta il Segnale S4 — Risposta all'Allenamento (RPE e completamento)
 * @param {Array} sessionLogs - Ultime sedute svolte ordinate dalla più recente
 * @param {Object} config - Configurazione S4
 */
export function evaluateS4(sessionLogs = [], config) {
  const rpeDelta = config.rpe_delta || 2;
  const reqSessions = config.consecutive_sessions || 2;
  const windowSize = config.expected_window || 6;
  const checkKeyFatigue = config.key_session_not_completed_for_fatigue ?? true;

  if (!sessionLogs || sessionLogs.length === 0) {
    return {
      active: false,
      status: 'unknown',
      reasons: ['Nessuna seduta di corsa registrata di recente.'],
      details: {},
      transparency: {
        signal: 'S4',
        metric: 'Risposta allenamento',
        status: 'unknown',
        actualValue: null,
        thresholdValue: null,
        delta: null,
        deltaText: 'Nessuna seduta recente',
        unit: '/10'
      }
    };
  }

  const latestSession = sessionLogs[0];

  // Regola speciale: seduta chiave non completata per fatica
  if (checkKeyFatigue && latestSession.is_key_session && latestSession.completed === false && latestSession.fatigue_reason === true) {
    return {
      active: true,
      status: 'triggered',
      trigger_type: 'key_session_fatigue',
      reasons: [`Seduta chiave dell'allenamento (${latestSession.session_type || 'qualità'}) non completata per eccessiva fatica.`],
      details: { session: latestSession },
      transparency: {
        signal: 'S4',
        metric: 'Risposta allenamento',
        status: 'triggered',
        actualValue: 'Interrotta',
        thresholdValue: 'Completata',
        delta: null,
        deltaText: 'Seduta chiave interrotta per fatica',
        unit: 'status'
      }
    };
  }

  // Verifica RPE sopra l'atteso per N sedute consecutive
  if (sessionLogs.length < reqSessions) {
    return {
      active: false,
      status: 'unknown',
      reasons: ['Storico sedute insufficiente (< ' + reqSessions + ' sedute).'],
      details: {},
      transparency: {
        signal: 'S4',
        metric: 'Risposta allenamento',
        status: 'unknown',
        actualValue: null,
        thresholdValue: null,
        delta: null,
        deltaText: '< ' + reqSessions + ' sedute disponibili',
        unit: '/10'
      }
    };
  }

  const recentSessions = sessionLogs.slice(0, reqSessions);
  let allSpiked = true;
  const evaluationDetails = [];

  for (const session of recentSessions) {
    if (typeof session.rpe !== 'number') {
      allSpiked = false;
      break;
    }

    // Calcolo dell'RPE atteso:
    // 1. Mediana delle ultime N sedute dello stesso session_type
    const matchingTypeSessions = sessionLogs
      .filter(s => s !== session && s.session_type === session.session_type && typeof s.rpe === 'number')
      .slice(0, windowSize);

    let expectedRpe = null;
    if (matchingTypeSessions.length >= 3) {
      expectedRpe = calculateMedian(matchingTypeSessions.map(s => s.rpe));
    } else if (typeof session.expected_rpe === 'number') {
      expectedRpe = session.expected_rpe;
    }

    if (expectedRpe === null) {
      // Mancano riferimenti di atteso
      return {
        active: false,
        status: 'unknown',
        reasons: [`RPE atteso non definibile per la seduta di tipo '${session.session_type}' (dati storici insufficienti).`],
        details: { session },
        transparency: {
          signal: 'S4',
          metric: 'Risposta allenamento',
          status: 'unknown',
          actualValue: session.rpe,
          thresholdValue: null,
          delta: null,
          deltaText: 'RPE atteso non definibile',
          unit: '/10'
        }
      };
    }

    const delta = session.rpe - expectedRpe;
    evaluationDetails.push({
      date: session.date,
      type: session.session_type,
      rpe: session.rpe,
      expectedRpe,
      delta
    });

    if (delta < rpeDelta) {
      allSpiked = false;
    }
  }

  if (allSpiked && evaluationDetails.length === reqSessions) {
    const lastSession = evaluationDetails[0];
    return {
      active: true,
      status: 'triggered',
      trigger_type: 'rpe_spike',
      reasons: [`RPE percepito >= ${rpeDelta} punti sopra l'atteso per ${reqSessions} sedute consecutive.`],
      details: { sessions: evaluationDetails },
      transparency: {
        signal: 'S4',
        metric: 'RPE percepito',
        status: 'triggered',
        actualValue: lastSession.rpe,
        thresholdValue: lastSession.expectedRpe + rpeDelta,
        delta: lastSession.delta,
        deltaText: `+${lastSession.delta} punti sopra l'atteso (${lastSession.expectedRpe})`,
        unit: '/10'
      }
    };
  }

  const latestEval = evaluationDetails[0];
  return {
    active: false,
    status: 'ok',
    reasons: [],
    details: { sessions: evaluationDetails },
    transparency: {
      signal: 'S4',
      metric: 'RPE percepito',
      status: 'ok',
      actualValue: latestEval?.rpe ?? null,
      thresholdValue: latestEval?.expectedRpe ?? null,
      delta: latestEval?.delta ?? 0,
      deltaText: 'RPE in linea con il carico atteso',
      unit: '/10'
    }
  };
}

/**
 * Valuta il Segnale S5 — Dolore Muscolo-Scheletrico
 * @param {Array} dailyLogs - Diario rapido dal più recente
 * @param {Object} config - Configurazione S5
 */
export function evaluateS5(dailyLogs = [], config = {}) {
  const painLevelThreshold = config.pain_level || 3;
  const reqDays = config.consecutive_days || 2;
  const stopLevel = config.stop_level || 5;
  const altersGaitTriggers = config.alters_gait_triggers ?? true;

  if (!dailyLogs || dailyLogs.length === 0) {
    return {
      active: false,
      status: 'unknown',
      severity: 'none',
      reasons: ['Nessun log dolore disponibile.'],
      details: {},
      transparency: {
        signal: 'S5',
        metric: 'Dolore muscolare',
        status: 'unknown',
        actualValue: null,
        thresholdValue: painLevelThreshold,
        delta: null,
        deltaText: 'Nessun check-in dolore',
        unit: '/10'
      }
    };
  }

  const latest = dailyLogs[0];
  const currentPain = typeof latest.pain_level === 'number' ? latest.pain_level : 0;
  const altersGait = Boolean(latest.pain_alters_gait);

  // 1. Condizione di STOP ASSOLUTO: dolore >= stop_level (>= 5)
  if (currentPain >= stopLevel) {
    return {
      active: true,
      status: 'triggered',
      severity: 'stop',
      reasons: [`Dolore a livello critico (${currentPain}/10, soglia stop: ${stopLevel}/10). Interrompere la corsa.`],
      details: { pain_level: currentPain, pain_zone: latest.pain_zone, alters_gait: altersGait },
      transparency: {
        signal: 'S5',
        metric: 'Dolore muscolare',
        status: 'triggered',
        actualValue: currentPain,
        thresholdValue: stopLevel,
        delta: currentPain - stopLevel,
        deltaText: `Livello critico ${currentPain}/10 (soglia stop: ${stopLevel}/10)`,
        unit: '/10'
      }
    };
  }

  // 2. Condizione di OVERRIDE per alterazione del gesto / passo
  if (altersGaitTriggers && altersGait && currentPain >= painLevelThreshold) {
    return {
      active: true,
      status: 'triggered',
      severity: 'override',
      reasons: [`Dolore (${currentPain}/10 in zona '${latest.pain_zone || 'non specificata'}') che modifica la meccanica della corsa/camminata.`],
      details: { pain_level: currentPain, pain_zone: latest.pain_zone, alters_gait: true },
      transparency: {
        signal: 'S5',
        metric: 'Dolore muscolare',
        status: 'triggered',
        actualValue: currentPain,
        thresholdValue: painLevelThreshold,
        delta: currentPain - painLevelThreshold,
        deltaText: `Dolore ${currentPain}/10 altera la biomeccanica`,
        unit: '/10'
      }
    };
  }

  // 3. Dolore persistente >= painLevelThreshold per reqDays giorni di calendario consecutivi
  if (dailyLogs.length >= reqDays) {
    const recent = dailyLogs.slice(0, reqDays);
    const hasPainAll = recent.every(l => typeof l.pain_level === 'number' && l.pain_level >= painLevelThreshold);
    let areConsecutiveCalendarDays = true;
    for (let i = 0; i < recent.length - 1; i++) {
      if (recent[i]?.date && recent[i + 1]?.date) {
        const dA = new Date(`${String(recent[i].date).slice(0, 10)}T12:00:00Z`);
        const dB = new Date(`${String(recent[i + 1].date).slice(0, 10)}T12:00:00Z`);
        const gap = Math.round(Math.abs(dA - dB) / (1000 * 60 * 60 * 24));
        if (gap > 1) {
          areConsecutiveCalendarDays = false;
          break;
        }
      }
    }

    if (hasPainAll && areConsecutiveCalendarDays) {
      return {
        active: true,
        status: 'triggered',
        severity: 'override',
        reasons: [`Dolore >= ${painLevelThreshold}/10 presente per ${reqDays} giorni consecutivi (ultimo livello: ${currentPain}/10).`],
        details: { recent: recent.map(r => ({ date: r.date, pain: r.pain_level, zone: r.pain_zone })) },
        transparency: {
          signal: 'S5',
          metric: 'Dolore muscolare',
          status: 'triggered',
          actualValue: currentPain,
          thresholdValue: painLevelThreshold,
          delta: currentPain - painLevelThreshold,
          deltaText: `Dolore ${currentPain}/10 da ${reqDays} giorni consecutivi`,
          unit: '/10'
        }
      };
    }
  }

  const painDeltaText =
    currentPain === 0
      ? 'Assenza di dolore (0/10)'
      : currentPain >= painLevelThreshold
        ? `Dolore moderato (${currentPain}/10 — monitoraggio giorno 1)`
        : `Dolore lieve (${currentPain}/10 < ${painLevelThreshold}/10)`;

  return {
    active: false,
    status: 'ok',
    severity: 'none',
    reasons: [],
    details: { pain_level: currentPain, pain_zone: latest.pain_zone },
    transparency: {
      signal: 'S5',
      metric: 'Dolore muscolare',
      status: 'ok',
      actualValue: currentPain,
      thresholdValue: painLevelThreshold,
      delta: currentPain >= painLevelThreshold ? currentPain - painLevelThreshold : 0,
      deltaText: painDeltaText,
      unit: '/10'
    }
  };
}

/**
 * Screening puro di red-flag fisiologiche per sicurezza salute (RHR persistente, dolore prolungato, overtraining).
 */
export function evaluateMedicalRedFlags({ dailyLogs = [], wellnessLogs = [], baselineRhr = null, tsbSeries = [] } = {}) {
  const warnings = [];

  // 1. Dolore >= 3/10 per 7+ giorni recenti
  const recentPainDays = dailyLogs.slice(0, 7).filter((l) => Number(l?.pain_level || 0) >= 3);
  if (recentPainDays.length >= 5) {
    warnings.push({
      code: 'PROLONGED_PAIN',
      severity: 'high',
      message: 'Dolore muscolo-articolare ricorrente negli ultimi 7 giorni. Valuta uno stop cautelativo e un controllo fisioterapico/medico-sportivo.',
    });
  }

  // 2. RHR persistentemente elevata (> +10 bpm sulla baseline per 3+ giorni consecutivi)
  if (baselineRhr && wellnessLogs.length >= 3) {
    const elevated3d = wellnessLogs.slice(0, 3).every((w) => typeof w?.rhr === 'number' && w.rhr >= baselineRhr + 10);
    if (elevated3d) {
      warnings.push({
        code: 'PERSISTENT_ELEVATED_RHR',
        severity: 'high',
        message: 'FC a riposo elevata (+10 bpm rispetto alla baseline) da almeno 3 giorni: possibile infezione, stato febbrile o forte stress sistemico. Evita carichi intensi.',
      });
    }
  }

  // 3. Overtraining / RED-S (TSB < -30 per 7+ giorni combinato con bassa energia/sonno)
  if (tsbSeries.length >= 7) {
    const deepFatigue = tsbSeries.slice(-7).every((p) => typeof p?.tsb === 'number' && p.tsb < -30);
    const lowEnergy = dailyLogs.slice(0, 5).filter((l) => Number(l?.energy ?? 5) <= 2).length >= 3;
    if (deepFatigue && lowEnergy) {
      warnings.push({
        code: 'OVERTRAINING_RISK',
        severity: 'medium',
        message: 'Fatica profonda prolungata (TSB < -30 per 7+ giorni) associata a bassa energia. Pianifica subito una settimana di scarico.',
      });
    }
  }

  return warnings;
}
