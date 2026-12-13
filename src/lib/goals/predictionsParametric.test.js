import { describe, it, expect } from 'vitest';
import { getParametricRiegelExponent, equivalentTime } from './predictions';

describe('Parametric Riegel - Esponente di Fatica Legato a V0 e Safety Cap', () => {
  it('calcola correttamente l\'esponente k in funzione del volume consolidato V0', () => {
    // V0 < 35 km -> k = 1.10
    expect(getParametricRiegelExponent(20)).toBe(1.10);
    expect(getParametricRiegelExponent(34.9)).toBe(1.10);

    // V0 in [35, 55] km -> k = 1.07
    expect(getParametricRiegelExponent(35)).toBe(1.07);
    expect(getParametricRiegelExponent(45)).toBe(1.07);
    expect(getParametricRiegelExponent(55)).toBe(1.07);

    // V0 > 55 km -> k = 1.06
    expect(getParametricRiegelExponent(55.1)).toBe(1.06);
    expect(getParametricRiegelExponent(70)).toBe(1.06);

    // Fallback se nullo o non valido -> 1.07
    expect(getParametricRiegelExponent(null)).toBe(1.07);
  });

  it('produce stime di tempo gara coerenti e differenziate tra atleti ad alto vs basso volume', () => {
    const refTime10k = 2700; // 45:00 sui 10.000m
    const refDist10k = 10000;
    const halfMarathonDist = 21097;

    // Atleta ad alto volume (V0 = 65 km/sett)
    const timeHighVolume = equivalentTime(refTime10k, refDist10k, halfMarathonDist, null, 65);
    // Atleta a volume intermedio (V0 = 45 km/sett)
    const timeMidVolume = equivalentTime(refTime10k, refDist10k, halfMarathonDist, null, 45);
    // Atleta a basso volume (V0 = 25 km/sett)
    const timeLowVolume = equivalentTime(refTime10k, refDist10k, halfMarathonDist, null, 25);

    // L'atleta con minor base volumetrica deve subire un decadimento prestativo maggiore
    expect(timeHighVolume).toBeLessThan(timeMidVolume);
    expect(timeMidVolume).toBeLessThan(timeLowVolume);

    // Con V0 = 65 km, k = 1.06 -> 5957s (~1h 39m 17s)
    expect(timeHighVolume).toBe(5957);

    // Con V0 = 45 km, k = 1.07 -> 6002s (~1h 40m 02s)
    expect(timeMidVolume).toBe(6002);

    // Con V0 = 25 km, k = 1.10 + safety cap +5% per distanza raddoppiata -> 6445s (~1h 47m 25s)
    // Protegge l'atleta da un crollo metabolico impedendo stime illusorie basate su soli 10k
    expect(timeLowVolume).toBe(6445);
    expect(timeLowVolume).toBeGreaterThan(6400);
  });

  it('preserva la compatibilità retroattiva se k viene fornito esplicitamente come numero', () => {
    // k manuale a 1.06 passato come quarto argomento numerico
    const timeWithExplicitK = equivalentTime(2700, 10000, 21097, 1.06);
    expect(timeWithExplicitK).toBe(5957);
  });
});
