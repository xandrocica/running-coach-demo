/**
 * Catalogo degli Archetipi Metodologici di Qualità
 * Architettura per la selezione dell'approccio di allenamento basato su linguaggio naturale,
 * sensazioni corporee, impatto articolare e obiettivi di recupero.
 * 
 * Riferimento: Protocollo Scientifico Athena Coach
 */

export const QUALITY_ARCHETYPE_KEYS = {
  SUB_THRESHOLD_DENSITY: 'SUB_THRESHOLD_DENSITY',
  CLASSIC_CRITICAL_PACE: 'CLASSIC_CRITICAL_PACE',
  POLARIZED_HIIT: 'POLARIZED_HIIT'
};

export const QUALITY_ARCHETYPES = {
  [QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY]: {
    id: QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY,
    name: 'Volume e Frazioni Controllate (Sub-Soglia / Metodo Svedese)',
    shortName: 'Sub-Soglia Controllata',
    badge: '⚡ Sub-Threshold',
    userDescription:
      "Frazioni controllate e recuperi brevi. Lo sforzo è sempre sub-massimale (respiro presente ma mai affannoso, zero bruciore muscolare acuto). Massimizza il tempo utile in soglia con basso impatto articolare e tempi di recupero rapidi. Ideale se cerchi continuità, hai tendini sensibili o ti alleni spesso.",
    sportsScienceNotes:
      "Ispirato al modello svedese/norvegese (Almgren/Ingebrigtsen). Mantiene il lattato tra 2.5 e 3.5 mmol/L (RPE 6-7). Recuperi brevi (45''-60'') per impedire la caduta dell'assorbimento di O2 senza accumulare acidosi.",
    targetRpe: { min: 6, max: 7, typical: 6.5 },
    zoneTarget: 'Z4_SUB_THRESHOLD',
    maxQualityVolumeRatioWeekly: 0.20, // Max 20% del volume settimanale in frazioni veloci
    recoveryTimeHours: 36,
    jointImpactLevel: 'low',
    defaultWorkFractionKm: 1.0, // es. 1000m o 1500m
    defaultRestSec: 60,
    intervalsPattern: (reps, workDistKm, _paceSec) => 
      `${reps}x${workDistKm >= 1 ? `${workDistKm}km` : `${workDistKm * 1000}m`} @ ritmo soglia controllato (rec. 60'' jog/passo)`
  },

  [QUALITY_ARCHETYPE_KEYS.CLASSIC_CRITICAL_PACE]: {
    id: QUALITY_ARCHETYPE_KEYS.CLASSIC_CRITICAL_PACE,
    name: 'Progressioni e Medi Classici',
    shortName: 'Classico / Medio & Ritmo Critico',
    badge: '🎯 Classic Pace',
    userDescription:
      "Ripetute più lunghe e blocchi di medio continuativo. Insegna a gestire la fatica mentale e la stabilità del passo su distanze medio-lunghe. Richiede giorni di scarico ben definiti dopo ogni seduta.",
    sportsScienceNotes:
      "Approccio di scuola italiana/europea classica. Enfasi su ripetute medie/lunghe (1000m-3000m) e corti veloci a ritmo critico con recuperi completi (2'-3'). Alto adattamento alla tenuta mentale e clearance del lattato.",
    targetRpe: { min: 7, max: 8, typical: 7.5 },
    zoneTarget: 'Z4_THRESHOLD_CLASSIC',
    maxQualityVolumeRatioWeekly: 0.18,
    recoveryTimeHours: 48,
    jointImpactLevel: 'medium',
    defaultWorkFractionKm: 2.0,
    defaultRestSec: 150,
    intervalsPattern: (reps, workDistKm, _paceSec) => 
      `${reps}x${workDistKm >= 1 ? `${workDistKm}km` : `${workDistKm * 1000}m`} @ ritmo gara/soglia (rec. 2'30'' attivo)`
  },

  [QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT]: {
    id: QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT,
    name: 'Bipolarismo Rigido 80/20',
    shortName: 'Polarizzato 80/20 & HIIT',
    badge: '🔥 Polarized HIIT',
    userDescription:
      "Contrasto netto: corse facili rigidamente lente e rigenerative, contrapposte a intervalli brevi ad alta intensità/VO2max. Stimola la massima potenza aerobica e l'efficienza cardiaca.",
    sportsScienceNotes:
      "Modello polarizzato Seiler (80% Z1/Z2 molto facile, 20% Z5 alta intensità). Stimola picco di gittata sistolica, densità mitocondriale ad alto reclutamento di fibre veloci.",
    targetRpe: { min: 8, max: 9, typical: 8.5 },
    zoneTarget: 'Z5_VO2MAX',
    maxQualityVolumeRatioWeekly: 0.15,
    recoveryTimeHours: 60,
    jointImpactLevel: 'high',
    defaultWorkFractionKm: 0.4, // es. 400m
    defaultRestSec: 90,
    intervalsPattern: (reps, workDistKm, _paceSec) => 
      `${reps}x${workDistKm >= 1 ? `${workDistKm}km` : `${Math.round(workDistKm * 1000)}m`} @ VO2max/Z5 (rec. 90'' camminata/jog lento)`
  }
};

export const DEFAULT_QUALITY_ARCHETYPE = QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY;

/**
 * Valuta il profilo dell'atleta e consiglia l'archetipo metodologico ideale
 * fornendo una spiegazione trasparente del perché (sports science rationale).
 * 
 * @param {object} athleteProfile
 * @param {number} [athleteProfile.v0Km] - Volume consolidato settimanale
 * @param {number} [athleteProfile.daysPerWeek] - Giorni di corsa a settimana
 * @param {boolean} [athleteProfile.hasJointIssues] - Tendenza a fastidi tendinei/articolari
 * @param {number} [athleteProfile.recentPainScore] - Dolore recente S5 (0-10)
 * @param {number} [athleteProfile.recentS5Count] - Frequenza segnalazioni S5
 * @param {string} [athleteProfile.experienceLevel] - 'beginner' | 'intermediate' | 'advanced'
 * @param {string} [athleteProfile.primaryGoal] - '5k' | '10k' | 'half_marathon' | 'marathon' | 'base'
 * @returns {{
 *   recommendedArchetype: string,
 *   archetype: object,
 *   reason: string,
 *   matchScore: number,
 *   alternatives: Array<{ id: string, name: string, reason: string }>
 * }}
 */
export function getArchetypeRecommendations(athleteProfile = {}) {
  const {
    v0Km = 30,
    daysPerWeek = 4,
    hasJointIssues = false,
    recentPainScore = 0,
    recentS5Count = 0,
    experienceLevel = 'intermediate',
    primaryGoal = '10k'
  } = athleteProfile;

  // 1. Priorità assoluta tutela muscolo-scheletrica (S5 o tendini delicati)
  const isVulnerableJoints = hasJointIssues || recentPainScore >= 2 || recentS5Count > 0;
  const isHighFrequency = daysPerWeek >= 4;

  if (isVulnerableJoints || (isHighFrequency && v0Km < 45)) {
    const arch = QUALITY_ARCHETYPES[QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY];
    return {
      recommendedArchetype: arch.id,
      archetype: arch,
      matchScore: 95,
      reason: isVulnerableJoints
        ? "Consigliato per la massima protezione tendinea e articolare: le frazioni controllate e l'assenza di acidosi acuta permettono di fare qualità senza sovraccaricare le strutture già sollecitate."
        : "Consigliato per la tua frequenza di allenamento: stimola la soglia con recuperi rapidi, consentendoti di correre con freschezza anche nelle sedute ravvicinate.",
      alternatives: [
        {
          id: QUALITY_ARCHETYPE_KEYS.CLASSIC_CRITICAL_PACE,
          name: QUALITY_ARCHETYPES[QUALITY_ARCHETYPE_KEYS.CLASSIC_CRITICAL_PACE].shortName,
          reason: "Valido se cerchi specificità di ritmo gara continuo, ma richiede almeno 48h di recupero completo dopo ogni seduta."
        },
        {
          id: QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT,
          name: QUALITY_ARCHETYPES[QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT].shortName,
          reason: "Non consigliato in questo momento: l'alta intensità Z5 aumenta il carico articolare e il rischio di riacutizzare fastidi."
        }
      ]
    };
  }

  // 2. Obiettivo 5K o atleti avanzati ad alto volume che cercano picco di potenza
  if (primaryGoal === '5k' && experienceLevel === 'advanced' && !isVulnerableJoints) {
    const arch = QUALITY_ARCHETYPES[QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT];
    return {
      recommendedArchetype: arch.id,
      archetype: arch,
      matchScore: 90,
      reason: "Consigliato per massimizzare il VO2max e la reattività muscolare specifica per distanze brevi (5K), bilanciato con l'80% di chilometri rigeneranti.",
      alternatives: [
        {
          id: QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY,
          name: QUALITY_ARCHETYPES[QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY].shortName,
          reason: "Ottima opzione alternativa se noti eccessiva fatica o cali di variabilità cardiaca (HRV)."
        },
        {
          id: QUALITY_ARCHETYPE_KEYS.CLASSIC_CRITICAL_PACE,
          name: QUALITY_ARCHETYPES[QUALITY_ARCHETYPE_KEYS.CLASSIC_CRITICAL_PACE].shortName,
          reason: "Consigliato per lavorare sulla resistenza alla fatica mentale con ripetute lunghe."
        }
      ]
    };
  }

  // 3. Mezza Maratona / Maratona con buona base ed esperienza
  if ((primaryGoal === 'half_marathon' || primaryGoal === 'marathon') && experienceLevel !== 'beginner') {
    const arch = QUALITY_ARCHETYPES[QUALITY_ARCHETYPE_KEYS.CLASSIC_CRITICAL_PACE];
    return {
      recommendedArchetype: arch.id,
      archetype: arch,
      matchScore: 88,
      reason: "Consigliato per abituare mente e corpo a sostenere ritmi medi e lunghi continui, fondamentale per distanze oltre i 10 km.",
      alternatives: [
        {
          id: QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY,
          name: QUALITY_ARCHETYPES[QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY].shortName,
          reason: "Perfetto per accumulare grande volume in soglia riducendo il tempo di recupero post-allenamento."
        },
        {
          id: QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT,
          name: QUALITY_ARCHETYPES[QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT].shortName,
          reason: "Meno specifico per la mezza/maratona, utile solo in cicli precoci di richiamo della cilindrata cardiaca."
        }
      ]
    };
  }

  // 4. Default bilanciato: Sub-Threshold Density (massima sicurezza e continuità)
  const defaultArch = QUALITY_ARCHETYPES[DEFAULT_QUALITY_ARCHETYPE];
  return {
    recommendedArchetype: defaultArch.id,
    archetype: defaultArch,
    matchScore: 85,
    reason: "La scelta più versatile e sostenibile: garantisce stimolo allenante costante senza accumulo di fatica acida, massimizzando la continuità settimanale.",
    alternatives: [
      {
        id: QUALITY_ARCHETYPE_KEYS.CLASSIC_CRITICAL_PACE,
        name: QUALITY_ARCHETYPES[QUALITY_ARCHETYPE_KEYS.CLASSIC_CRITICAL_PACE].shortName,
        reason: "Adatto se preferisci blocchi continui e ripetute lunghe rispetto alle frazioni brevi."
      },
      {
        id: QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT,
        name: QUALITY_ARCHETYPES[QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT].shortName,
        reason: "Adatto se vuoi lavorare sul massimo consumo d'ossigeno con contrasti netti piano/forte."
      }
    ]
  };
}

/**
 * Genera la struttura e la descrizione di una sessione di qualità
 * in funzione dell'archetipo selezionato e dei vincoli volumetrici
 * 
 * @param {object} params
 * @param {string} params.archetypeId
 * @param {number} params.targetKm - Volume totale della seduta in km
 * @param {number} params.weeklyVolumeKm - Volume settimanale target per cap fisiologico
 * @param {number} params.thresholdPaceSec - Passo soglia atleta in sec/km
 * @param {string} [params.phaseKind] - 'base' | 'build' | 'specific'
 * @returns {{
 *   type: string,
 *   title: string,
 *   description: string,
 *   expectedRpe: number,
 *   isKeySession: boolean,
 *   qualityDistanceKm: number,
 *   badge: string,
 *   archetypeId: string
 * }}
 */
export function buildQualitySessionForArchetype({
  archetypeId = DEFAULT_QUALITY_ARCHETYPE,
  targetKm = 8,
  weeklyVolumeKm = 35,
  thresholdPaceSec = 270,
  phaseKind = 'build'
}) {
  const archetype = QUALITY_ARCHETYPES[archetypeId] || QUALITY_ARCHETYPES[DEFAULT_QUALITY_ARCHETYPE];

  // Cap massimo del volume di frazioni veloci in funzione dell'archetipo
  const maxFastKm = Math.round(weeklyVolumeKm * archetype.maxQualityVolumeRatioWeekly * 10) / 10;
  // Lo spazio restante della seduta è riscaldamento e defaticamento (almeno 2-3 km)
  const availableFastKm = Math.min(maxFastKm, Math.max(1.5, targetKm - 3.0));

  const formatPace = (sec) => {
    const m = Math.floor(sec / 60);
    const s = Math.round(sec % 60);
    return `${m}'${s < 10 ? '0' : ''}${s}"/km`;
  };

  if (archetype.id === QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY) {
    // Frazioni controllate brevi (es. 1000m o 1500m) con recupero 60"
    const repDistKm = availableFastKm >= 5 ? 1.5 : 1.0;
    const reps = Math.max(3, Math.floor(availableFastKm / repDistKm));
    const effectiveFastKm = Math.round(reps * repDistKm * 10) / 10;
    const workPace = thresholdPaceSec; // Passo soglia

    return {
      type: 'qualita',
      title: `Intervalli Sub-Soglia Controllati (${reps}x${repDistKm >= 1 ? `${repDistKm}km` : `${repDistKm * 1000}m`})`,
      description: `Riscaldamento 2km facile + ${reps}x${repDistKm >= 1 ? `${repDistKm}km` : `${repDistKm * 1000}m`} a ritmo soglia controllato (${formatPace(workPace)}) con recupero 60'' al passo/jog + defaticamento. Sforzo stabile RPE 6-7, zero acido lattico.`,
      expectedRpe: archetype.targetRpe.typical,
      isKeySession: true,
      qualityDistanceKm: effectiveFastKm,
      badge: archetype.badge,
      archetypeId: archetype.id
    };
  }

  if (archetype.id === QUALITY_ARCHETYPE_KEYS.CLASSIC_CRITICAL_PACE) {
    // Ripetute più lunghe o medio continuo (2000m o blocco medio)
    if (phaseKind === 'base') {
      const tempoKm = Math.min(availableFastKm, 5.0);
      const tempoPace = thresholdPaceSec + 15; // Medio: soglia + 15"
      return {
        type: 'soglia',
        title: `Fondo Medio Costante (${tempoKm} km)`,
        description: `Riscaldamento 2km facile + ${tempoKm}km continuativi a ritmo medio (${formatPace(tempoPace)}) + 1.5km defaticamento. Impegno costante e concentrazione sulla cadenza.`,
        expectedRpe: archetype.targetRpe.min,
        isKeySession: true,
        qualityDistanceKm: tempoKm,
        badge: archetype.badge,
        archetypeId: archetype.id
      };
    } else {
      const repDistKm = availableFastKm >= 6 ? 2.0 : 1.0;
      const reps = Math.max(2, Math.floor(availableFastKm / repDistKm));
      const effectiveFastKm = Math.round(reps * repDistKm * 10) / 10;
      const workPace = thresholdPaceSec;
      return {
        type: 'ripetute',
        title: `Ripetute Classiche a Soglia (${reps}x${repDistKm}km)`,
        description: `Riscaldamento 2km + ${reps}x${repDistKm}km a ritmo critico (${formatPace(workPace)}) con recupero 2'30'' attivo + defaticamento.`,
        expectedRpe: archetype.targetRpe.typical,
        isKeySession: true,
        qualityDistanceKm: effectiveFastKm,
        badge: archetype.badge,
        archetypeId: archetype.id
      };
    }
  }

  if (archetype.id === QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT) {
    // Frazioni brevi ad alta intensità VO2max (400m o 500m)
    const repDistKm = 0.4;
    const reps = Math.max(6, Math.min(15, Math.floor(availableFastKm / repDistKm)));
    const effectiveFastKm = Math.round(reps * repDistKm * 10) / 10;
    const vo2Pace = Math.max(160, thresholdPaceSec - 20); // 20"/km più veloce della soglia

    return {
      type: 'ripetute',
      title: `Intervalli VO2max Polarizzati (${reps}x400m)`,
      description: `Riscaldamento 2.5km facile con allunghi + ${reps}x400m a massima potenza aerobica Z5 (${formatPace(vo2Pace)}) con recupero 90'' camminata/jog + defaticamento lento.`,
      expectedRpe: archetype.targetRpe.typical,
      isKeySession: true,
      qualityDistanceKm: effectiveFastKm,
      badge: archetype.badge,
      archetypeId: archetype.id
    };
  }

  return {
    type: 'qualita',
    title: 'Seduta di Qualità a Soglia',
    description: 'Riscaldamento + lavoro a frazioni controllate + defaticamento',
    expectedRpe: 7,
    isKeySession: true,
    qualityDistanceKm: Math.min(targetKm * 0.5, 4.0),
    badge: '⚡ Qualità',
    archetypeId: DEFAULT_QUALITY_ARCHETYPE
  };
}
