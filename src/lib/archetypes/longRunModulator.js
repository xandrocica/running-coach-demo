/**
 * Modulatore Specifico dei Lunghi Domenicali (Sentinella C) per Archetipo
 * Personalizza la struttura, la fisiologia e l'esperienza del lungo domenicale
 * in funzione dell'approccio metodologico selezionato dall'atleta.
 * 
 * Riferimento: Protocollo Scientifico Athena Coach
 */

import { QUALITY_ARCHETYPE_KEYS } from './qualityArchetypes';

/**
 * Formatta secondi al km in stringa mm'ss"/km
 */
function formatPace(sec) {
  if (!sec || isNaN(sec)) return '--:--';
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}'${s < 10 ? '0' : ''}${s}"/km`;
}

/**
 * Modula una seduta di Lungo Domenicale (Sentinella C) in base all'archetipo scelto
 * 
 * @param {object} params
 * @param {string} params.archetypeId - 'CLASSIC_CRITICAL_PACE' | 'SUB_THRESHOLD_DENSITY' | 'POLARIZED_HIIT'
 * @param {number} params.targetKm - Distanza programmata del lungo in km
 * @param {number} [params.racePaceSec=300] - Ritmo gara target in sec/km
 * @param {string} [params.phaseKind='build'] - 'base' | 'build' | 'specific' | 'taper'
 * @param {number} [params.targetDistM=42195] - Distanza dell'evento obiettivo in metri
 * @returns {{
 *   title: string,
 *   description: string,
 *   expectedRpe: number,
 *   longRunStyle: string,
 *   structure: {
 *     warmupOrZ2Km: number,
 *     qualityOrProgressiveKm: number,
 *     cooldownKm: number
 *   }
 * }}
 */
export function buildLongRunForArchetype({
  archetypeId = QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY,
  targetKm = 24,
  racePaceSec = 300,
  phaseKind = 'build',
  targetDistM = 42195
}) {
  const isMarathon = targetDistM >= 40000;
  const isHalfMarathon = targetDistM >= 20000 && targetDistM < 40000;
  const isLongRace = isMarathon || isHalfMarathon;
  const km = Math.round(Number(targetKm) * 10) / 10;
  const paceStr = formatPace(racePaceSec);

  // 1. CLASSIC_CRITICAL_PACE (Lungo Qualificato a Ritmo Gara)
  if (archetypeId === QUALITY_ARCHETYPE_KEYS.CLASSIC_CRITICAL_PACE) {
    if (isLongRace && (phaseKind === 'build' || phaseKind === 'specific') && km >= 18) {
      // Porzione a ritmo maratona: dal 35% al 45% del lungo
      const racePaceKm = Math.min(Math.round(km * 0.40 * 10) / 10, isMarathon ? 16 : 10);
      const warmupKm = Math.round((km - racePaceKm - 2) * 10) / 10;
      const cooldownKm = 2;

      return {
        title: `Lungo Qualificato Specifico (${km} km)`,
        description: `Lungo con blocco a Ritmo Gara: ${warmupKm} km Z2 facile + ${racePaceKm} km continuativi a Ritmo Maratona target (${paceStr}) + ${cooldownKm} km defaticamento. Memorizza la cadenza a gambe stanche.`,
        expectedRpe: 7,
        longRunStyle: 'qualified_race_pace',
        structure: {
          warmupOrZ2Km: warmupKm,
          qualityOrProgressiveKm: racePaceKm,
          cooldownKm
        }
      };
    }

    return {
      title: `Lungo Aerobico Costante (${km} km)`,
      description: `Lungo continuo in Zona 2 stabile (${formatPace(racePaceSec + 40)}) per costruire la tenuta muscolare e l'abitudine alla durata.`,
      expectedRpe: 6,
      longRunStyle: 'steady_endurance',
      structure: { warmupOrZ2Km: km, qualityOrProgressiveKm: 0, cooldownKm: 0 }
    };
  }

  // 2. SUB_THRESHOLD_DENSITY (Lungo a Densità e Progressione Controllata)
  if (archetypeId === QUALITY_ARCHETYPE_KEYS.SUB_THRESHOLD_DENSITY) {
    if (isLongRace && km >= 18) {
      // Progressione finale controllata negli ultimi 25-30% dei km
      const progKm = Math.min(Math.round(km * 0.25 * 10) / 10, 8);
      const steadyKm = Math.round((km - progKm - 1.5) * 10) / 10;
      const cooldownKm = 1.5;

      return {
        title: `Lungo a Densità Progressiva (${km} km)`,
        description: `Lungo a massima efficienza lipidica: ${steadyKm} km Z2 pura con monitoraggio deriva cardiaca + ultimi ${progKm} km in progressione controllata verso il ritmo gara (${paceStr}) + ${cooldownKm} km defaticamento. Zero accumulo di lattato.`,
        expectedRpe: 6,
        longRunStyle: 'progressive_density',
        structure: {
          warmupOrZ2Km: steadyKm,
          qualityOrProgressiveKm: progKm,
          cooldownKm
        }
      };
    }

    return {
      title: `Lungo Aerobico Controllato (${km} km)`,
      description: `Lungo costante in Zona 2 confortevole (${formatPace(racePaceSec + 45)}) orientato al massimo consumo di acidi grassi e tutela delle articolazioni.`,
      expectedRpe: 5.5,
      longRunStyle: 'aerobic_density',
      structure: { warmupOrZ2Km: km, qualityOrProgressiveKm: 0, cooldownKm: 0 }
    };
  }

  // 3. POLARIZED_HIIT (Long Slow Distance - LSD Puro 80/20)
  if (archetypeId === QUALITY_ARCHETYPE_KEYS.POLARIZED_HIIT) {
    // Se siamo in fase specifica di maratona, il guardrail di convergenza inserisce un blocco di sicurezza
    if (isMarathon && phaseKind === 'specific' && km >= 24) {
      const racePaceKm = 5.0; // Richiamo prudenziale di 5 km a ritmo maratona
      const z2Km = Math.round((km - racePaceKm - 1.0) * 10) / 10;
      return {
        title: `Lungo Polarizzato con Convergenza Gara (${km} km)`,
        description: `Lungo Z2 rigenerativo (${z2Km} km) con inserimento di ${racePaceKm} km a Ritmo Gara (${paceStr}) per collaudare il passo gara prima del Taper + 1 km defaticamento.`,
        expectedRpe: 5.5,
        longRunStyle: 'polarized_with_convergence',
        structure: { warmupOrZ2Km: z2Km, qualityOrProgressiveKm: racePaceKm, cooldownKm: 1.0 }
      };
    }

    const lsdPaceStr = formatPace(racePaceSec + 60);
    return {
      title: `Lungo Lento Continuo LSD (${km} km)`,
      description: `Lungo Lento puro (Long Slow Distance): ${km} km a respirazione facilissima in Zona 1/2 (${lsdPaceStr}). Nessuna accelerazione: protegge il recupero post-HIIT e massimizza la capillarizzazione.`,
      expectedRpe: 4.5,
      longRunStyle: 'long_slow_distance_pure',
      structure: { warmupOrZ2Km: km, qualityOrProgressiveKm: 0, cooldownKm: 0 }
    };
  }

  return {
    title: `Lungo della Domenica (${km} km)`,
    description: `Lungo aerobico progressivo (${km} km) a sensazione confortevole`,
    expectedRpe: 6,
    longRunStyle: 'default',
    structure: { warmupOrZ2Km: km, qualityOrProgressiveKm: 0, cooldownKm: 0 }
  };
}
