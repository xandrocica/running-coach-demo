/**
 * Modulo di Valutazione Preventiva della Compatibilità dell'Archetipo (Soluzione 3)
 * Analizza a monte l'abbinamento tra l'archetipo metodologico scelto, l'obiettivo di gara,
 * la frequenza settimanale e la base volumetrica V0 dell'atleta.
 * 
 * Riferimento: Protocollo Scientifico Athena Coach
 */

import { QUALITY_ARCHETYPE_KEYS, QUALITY_ARCHETYPES } from './qualityArchetypes';

export const COMPATIBILITY_LEVELS = {
  OPTIMAL: 'optimal',
  ACCEPTABLE: 'acceptable',
  WARNING: 'warning',
  CRITICAL: 'critical'
};

/**
 * Valuta l'idoneità dell'archetipo metodologico rispetto al contesto dell'atleta e della gara.
 * Funzione pura: non blocca la scelta dell'utente, ma produce una valutazione trasparente,
 * un livello semaforico e una strategia di compensazione automatica se l'utente decide di proseguire.
 * 
 * @param {object} params
 * @param {string} params.archetypeId - Archetipo selezionato ('SUB_THRESHOLD_DENSITY' | 'CLASSIC_CRITICAL_PACE' | 'POLARIZED_HIIT')
 * @param {number} [params.distanceM=10000] - Distanza target in metri
 * @param {number} [params.daysPerWeek=4] - Uscite settimanali (2-7)
 * @param {number} [params.v0Km=30] - Volume consolidato settimanale in km
 * @param {object} [params.athleteProfile={}] - Profilo atleta (infortuni, dolore S5, anni esperienza)
 * @returns {{
 *   isCompatible: boolean,
 *   level: 'optimal' | 'acceptable' | 'warning' | 'critical',
 *   title: string,
 *   warningMessage: string | null,
 *   sportsScienceReason: string,
 *   suggestedArchetype: string,
 *   compensationStrategy: string | null
 * }}
 */
export function evaluateArchetypeCompatibility({
  archetypeId = QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY,
  distanceM = 10000,
  daysPerWeek = 4,
  v0Km = 30,
  athleteProfile = {}
} = {}) {
  const isMarathon = distanceM >= 40000;
  const isHalfMarathon = distanceM >= 20000 && distanceM < 40000;
  const isShortRace = distanceM <= 10000;
  const nDays = Number(daysPerWeek) || 4;
  const v0 = Number(v0Km) || 30;
  const hasJointIssues = Boolean(athleteProfile.hasJointIssues || athleteProfile.recentPainScore >= 2 || athleteProfile.recentS5Count > 0);

  // 1. CASO CRITICO: MARATONA + POLARIZED_HIIT su 3 giorni
  if (isMarathon && archetypeId === QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT && nDays <= 3) {
    return {
      isCompatible: false,
      level: COMPATIBILITY_LEVELS.CRITICAL,
      title: 'Incompatibilità Critica per Maratona su 3 Giorni',
      warningMessage:
        "La combinazione di sole 3 uscite settimanali con il modello Polarizzato (80/20) non consente di accumulare il volume a bassa intensità necessario, esponendoti a una grave carenza di tenuta oltre il 30° km.",
      sportsScienceReason:
        "Il modello polarizzato richiede 4-5 giorni di corsa per distribuire l'80% di volume facile. Su 3 giorni, 1 seduta Z5 ad alta intensità lascia scoperte sia la capillarizzazione estesa che la resistenza al Ritmo Maratona.",
      suggestedArchetype: QUALITY_ARCHETYPE_KEYS.CLASSIC_CRITICAL_PACE,
      compensationStrategy:
        "Se confermi questa scelta, il motore convertirà parzialmente il lungo domenicale introducendo frazioni di tenuta per proteggerti dal crollo energetico."
    };
  }

  // 2. CASO WARNING: MARATONA + POLARIZED_HIIT (generale)
  if (isMarathon && archetypeId === QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT) {
    return {
      isCompatible: false,
      level: COMPATIBILITY_LEVELS.WARNING,
      title: 'Attenzione: Mancanza di Specificità per Maratona',
      warningMessage:
        "Il metodo Polarizzato allena la massima potenza aerobica (VO2max) ma prevede lunghi domenicali lenti senza frazioni a Ritmo Maratona. Potresti soffrire la specificità del passo dopo il 30° km.",
      sportsScienceReason:
        "Correre ripetute corte in Z5 non allena la clearance del lattato né la stabilità neuromuscolare necessaria per sostenere lo stesso ritmo costante per oltre 3 ore.",
      suggestedArchetype: QUALITY_ARCHETYPE_KEYS.CLASSIC_CRITICAL_PACE,
      compensationStrategy:
        "Nei Checkpoint periodici a 4 settimane, il motore valuterà la deriva cardiaca e proporrà se inserire richiami a ritmo gara nei lunghi finali."
    };
  }

  // 3. CASO WARNING: TENDINI/DOLORE S5 + POLARIZED_HIIT o CLASSIC
  if (hasJointIssues && archetypeId === QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT) {
    return {
      isCompatible: false,
      level: COMPATIBILITY_LEVELS.WARNING,
      title: 'Attenzione: Carico Articolare Elevato con Fastidi Rilevati',
      warningMessage:
        "Hai segnalato fastidi articolari o dolore muscolare recente. Gli intervalli Z5 ad alta velocità del Polarizzato generano forze d'impatto al suolo che possono riacutizzare l'infiammazione.",
      sportsScienceReason:
        "La fase di spinta ad alta velocità aumenta lo stress eccentrico su tendine d'Achille, rotuleo e fascia plantare.",
      suggestedArchetype: QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY,
      compensationStrategy:
        "Consigliato il metodo Sub-Soglia Controllata per allenare la qualità mantenendo le forze d'impatto entro limiti protettivi."
    };
  }

  // 4. CASO WARNING: GARA BREVE (5K) + CLASSIC_CRITICAL_PACE
  if (isShortRace && distanceM <= 5500 && archetypeId === QUALITY_ARCHETYPE_KEYS.CLASSIC_CRITICAL_PACE) {
    return {
      isCompatible: true,
      level: COMPATIBILITY_LEVELS.ACCEPTABLE,
      title: 'Sotto-Ottimale per Gara 5K',
      warningMessage:
        "Le ripetute lunghe e i medi continui del metodo Classico sono molto orientati alla tenuta, mentre i 5K richiedono elevata potenza aerobica (VO2max) e brillantezza muscolare.",
      sportsScienceReason:
        "Sui 5.000m il contributo anaerobico e la velocità a VO2max pesano per oltre il 15-20% della performance.",
      suggestedArchetype: QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT,
      compensationStrategy:
        "Verranno inseriti allunghi e variazioni brevi al termine delle sedute di medio per conservare la reattività neuromuscolare."
    };
  }

  // 5. CASO OTTIMALE: MARATONA/MEZZA + CLASSIC o SUB-THRESHOLD
  if ((isMarathon || isHalfMarathon) && (archetypeId === QUALITY_ARCHETYPE_KEYS.CLASSIC_CRITICAL_PACE || archetypeId === QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY)) {
    return {
      isCompatible: true,
      level: COMPATIBILITY_LEVELS.OPTIMAL,
      title: 'Scelta Ottimale per la Distanza',
      warningMessage: null,
      sportsScienceReason:
        archetypeId === QUALITY_ARCHETYPE_KEYS.CLASSIC_CRITICAL_PACE
          ? "Massima specificità metabolica e mentale: allena direttamente il ritmo gara continuo e la gestione del glicogeno."
          : "Eccellente equilibrio: sviluppa una solida cilindrata aerobica lasciando le gambe fresche per i lunghi della domenica.",
      suggestedArchetype: archetypeId,
      compensationStrategy: null
    };
  }

  // DEFAULT: COMPATIBILE
  return {
    isCompatible: true,
    level: COMPATIBILITY_LEVELS.ACCEPTABLE,
    title: 'Metodologia Compatibile',
    warningMessage: null,
    sportsScienceReason: "La metodologia selezionata si integra adeguatamente con i parametri della preparazione.",
    suggestedArchetype: archetypeId,
    compensationStrategy: null
  };
}
