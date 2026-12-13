/**
 * Modulo Adattatore Orografico / Altimetrico
 * Trasforma deterministicamente i target di passo rigido in durata, sforzo percepito (RPE)
 * e zone cardio in presenza di percorsi collinari o con dislivello significativo.
 * 
 * Riferimento: Protocollo Scientifico Athena Coach
 */

/**
 * Mappatura RPE ed eventuale target cardio per tipologia di seduta su terreno collinare
 */
const TERRAIN_RPE_MAPPINGS = {
  facile: {
    rpeRange: { min: 3, max: 4 },
    rpeLabel: 'RPE 3-4 (Sforzo Molto Facile / Conversazione)',
    hrZone: 'Z1-Z2',
    zoneLabel: 'Zona 1 - 2 (Cardio Rigenerante)'
  },
  recupero: {
    rpeRange: { min: 2, max: 3 },
    rpeLabel: 'RPE 2-3 (Rigenerazione Pura)',
    hrZone: 'Z1',
    zoneLabel: 'Zona 1 (Sotto Soglia Aerobica)'
  },
  lungo: {
    rpeRange: { min: 5, max: 6 },
    rpeLabel: 'RPE 5-6 (Resistenza Aerobica Costante)',
    hrZone: 'Z2-Z3',
    zoneLabel: 'Zona 2 (Resistenza Aerobica)'
  },
  qualita: {
    rpeRange: { min: 6, max: 7 },
    rpeLabel: 'RPE 6-7 (Soglia Controllata)',
    hrZone: 'Z4',
    zoneLabel: 'Zona 4 (Soglia Anaerobica)'
  },
  soglia: {
    rpeRange: { min: 6, max: 7 },
    rpeLabel: 'RPE 6-7 (Soglia Anaerobica)',
    hrZone: 'Z4',
    zoneLabel: 'Zona 4 (Soglia Anaerobica)'
  },
  ripetute: {
    rpeRange: { min: 7, max: 8 },
    rpeLabel: 'RPE 7-8 (Intervalli Intensi)',
    hrZone: 'Z4-Z5',
    zoneLabel: 'Zona 4 - 5 (Alta Intensità)'
  },
  test: {
    rpeRange: { min: 8, max: 9 },
    rpeLabel: 'RPE 8-9 (Test Massimale Controllato)',
    hrZone: 'Z4-Z5',
    zoneLabel: 'Zona 4 - 5'
  },
  gara: {
    rpeRange: { min: 9, max: 10 },
    rpeLabel: 'RPE 9-10 (Impegno Massimo di Gara)',
    hrZone: 'Z4-Z5',
    zoneLabel: 'Zona 4 - 5'
  }
};

export const HILLY_ADVICE_NOTE =
  'Percorso collinare rilevato: corri basandoti sullo sforzo percepito e sul cardio, ignorando il passo al km in salita e discesa.';

export const HILLY_TACTICAL_GUIDE = {
  title: 'Guida Tattica al Terreno Misto / Collinare',
  summary: 'In presenza di salite e discese, il passo al chilometro perde di significato: lo sforzo fisiologico e il cardio devono guidare la corsa.',
  rules: [
    {
      label: 'In Salita',
      icon: '⛰️',
      rule: 'Frequenza cardiaca e respiro costanti: accetta un calo di passo di 20-40"/km. Non spingere per mantenere il ritmo del piano.'
    },
    {
      label: 'In Discesa',
      icon: '📉',
      rule: 'Appoggio morbido a centro-piede e cadenza alta (180 spm). Evita di frenare con i talloni per non sovraccaricare ginocchia e quadricipiti.'
    },
    {
      label: 'Frazioni a Ritmo Gara',
      icon: '⏱️',
      rule: 'Se hai un blocco a Ritmo Maratona, trasformalo in Z4 Cardio (RPE 6.5-7) costante indipendentemente dalla pendenza.'
    }
  ]
};

/**
 * Attiva o disattiva istantaneamente la modalità terreno collinare/misto su una seduta
 * preservando i target originali in caso di ritorno a pianeggiante.
 * 
 * @param {object} session
 * @param {boolean} isHilly
 * @returns {object}
 */
export function toggleSessionTerrainMode(session, isHilly) {
  if (!session) return session;

  if (isHilly) {
    // Salva i target originali per eventuale ripristino
    const originalTargets = session.original_flat_targets || {
      target_km: session.target_km,
      target_min: session.target_min,
      description: session.description,
      expected_rpe: session.expected_rpe,
      primaryMetric: session.primaryMetric || 'pace'
    };

    const adapted = adaptSessionForTerrain(session, { isHilly: true, elevationGainMetersPerKm: 15 });
    return {
      ...adapted,
      original_flat_targets: originalTargets,
      terrain_mode: 'hilly',
      tactical_guide: HILLY_TACTICAL_GUIDE
    };
  }

  // Ripristina la modalità pianeggiante
  if (session.original_flat_targets) {
    const orig = session.original_flat_targets;
    const cleanDesc = (session.description || '').replace(` • ${HILLY_ADVICE_NOTE}`, '').replace(HILLY_ADVICE_NOTE, '').trim();
    return {
      ...session,
      target_km: orig.target_km,
      target_min: orig.target_min,
      targetDurationMinutes: undefined,
      targetRpeRange: undefined,
      targetHrZone: undefined,
      targetHrZoneLabel: undefined,
      targetRpeLabel: undefined,
      primaryMetric: orig.primaryMetric || 'pace',
      target_km_secondary: false,
      is_terrain_adapted: false,
      terrain_mode: 'flat',
      terrain_metadata: null,
      tactical_guide: null,
      description: cleanDesc || orig.description
    };
  }

  return {
    ...session,
    is_terrain_adapted: false,
    terrain_mode: 'flat',
    tactical_guide: null
  };
}

/**
 * Adatta una singola seduta alle condizioni altimetriche/orografiche del percorso.
 * Funzione pura: non modifica l'oggetto originale.
 * 
 * @param {object} session - Oggetto seduta pianificata
 * @param {object} [terrainConfig]
 * @param {boolean} [terrainConfig.isHilly=false] - Flag manuale o rilevato di percorso collinare
 * @param {number} [terrainConfig.elevationGainMetersPerKm=0] - D+ medio per km (m/km)
 * @param {number} [terrainConfig.elevationGainTotalMeters] - D+ complessivo stimato
 * @returns {object} Nuova seduta adattata (o clone invariato)
 */
export function adaptSessionForTerrain(session, terrainConfig = {}) {
  if (!session) return session;

  const {
    isHilly = false,
    elevationGainMetersPerKm = 0,
    elevationGainTotalMeters = 0
  } = terrainConfig || {};

  const isElevationSignificant = Boolean(isHilly || elevationGainMetersPerKm >= 10);

  // Se non c'è dislivello significativo, restituisce la seduta invariata
  if (!isElevationSignificant) {
    return {
      ...session,
      is_terrain_adapted: false
    };
  }

  const sessionType = (session.type || 'facile').toLowerCase();
  const terrainMapping = TERRAIN_RPE_MAPPINGS[sessionType] || TERRAIN_RPE_MAPPINGS.facile;

  // Calcolo durata target primaria in minuti
  // Se target_min esiste già, usalo; altrimenti stima su base 5'30"/km + correzione D+ (+1' ogni 100m D+)
  let targetMinutes = session.target_min || (session.targetDurationMinutes ? Number(session.targetDurationMinutes) : 0);
  if (!targetMinutes && session.target_km) {
    const basePaceMin = 5.5; // ~5'30"/km
    const elevationDPlus = elevationGainMetersPerKm * session.target_km || elevationGainTotalMeters || 0;
    const extraMinutesFromClimb = (elevationDPlus / 100) * 1.0; // 1 min per 100m D+
    targetMinutes = Math.round(session.target_km * basePaceMin + extraMinutesFromClimb);
  }

  // Costruzione della descrizione arricchita con la nota di sicurezza altimetrica
  const existingDesc = session.description || '';
  const needsNote = !existingDesc.includes('Percorso collinare');
  const updatedDesc = needsNote
    ? existingDesc ? `${existingDesc} • ${HILLY_ADVICE_NOTE}` : HILLY_ADVICE_NOTE
    : existingDesc;

  return {
    ...session,
    // Spostamento focus primario su durata ed RPE/Cardio
    target_min: targetMinutes,
    targetDurationMinutes: targetMinutes,
    targetRpeRange: terrainMapping.rpeRange,
    expected_rpe: session.expected_rpe || terrainMapping.rpeRange.max,
    targetRpeLabel: terrainMapping.rpeLabel,
    targetHrZone: terrainMapping.hrZone,
    targetHrZoneLabel: terrainMapping.zoneLabel,
    primaryMetric: 'duration_and_effort', // 'pace' -> 'duration_and_effort'
    // Il target in km diventa stima secondaria orientativa
    target_km_secondary: true,
    estimated_target_km: session.target_km != null ? session.target_km : null,
    // Metadati orografici
    is_terrain_adapted: true,
    terrain_metadata: {
      isHilly: true,
      elevationGainMetersPerKm: Number(elevationGainMetersPerKm) || 0,
      elevationGainTotalMeters: Number(elevationGainTotalMeters) || 0,
      adaptationReason: elevationGainMetersPerKm >= 10
        ? `Dislivello rilevato: ${elevationGainMetersPerKm} m/km (>= 10 m/km)`
        : 'Percorso collinare specificato'
    },
    description: updatedDesc
  };
}

/**
 * Adatta un intero piano (settimane e array sessioni) alle condizioni di terreno
 * 
 * @param {object} plan - Oggetto piano restituito dai generatori
 * @param {object} terrainConfig - Configurazione del terreno
 * @returns {object} Piano aggiornato con sedute adattate
 */
export function adaptPlanForTerrain(plan, terrainConfig = {}) {
  if (!plan) return plan;

  const isElevationSignificant = Boolean(
    terrainConfig?.isHilly || (terrainConfig?.elevationGainMetersPerKm && terrainConfig.elevationGainMetersPerKm >= 10)
  );

  if (!isElevationSignificant) {
    return {
      ...plan,
      is_terrain_adapted: false
    };
  }

  // Adatta le settimane
  const adaptedWeeks = (plan.weeks || []).map(week => {
    const adaptedSessions = (week.sessions || []).map(s => adaptSessionForTerrain(s, terrainConfig));
    return {
      ...week,
      sessions: adaptedSessions
    };
  });

  // Adatta l'elenco piatto delle sessioni
  const adaptedSessions = (plan.sessions || []).map(s => adaptSessionForTerrain(s, terrainConfig));

  return {
    ...plan,
    is_terrain_adapted: true,
    terrain_metadata: {
      isHilly: true,
      elevationGainMetersPerKm: terrainConfig.elevationGainMetersPerKm || 0
    },
    weeks: adaptedWeeks,
    sessions: adaptedSessions
  };
}
