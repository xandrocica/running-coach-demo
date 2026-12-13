import { describe, it, expect } from 'vitest';
import {
  calculateAerobicEfficiency,
  calculateCardiacDrift,
  evaluateTestComparability,
  calculateTestDelta,
  formatPace,
  paceToSeconds
} from './sentinels';

describe('Sentinelle e Test 30 - Logica di Dominio', () => {
  it('formatPace converte correttamente secondi in stringa M:SS', () => {
    expect(formatPace(300)).toBe('5:00');
    expect(formatPace(256)).toBe('4:16');
    expect(formatPace(0)).toBe('--:--');
  });

  it('paceToSeconds converte minuti e secondi in secondi totali', () => {
    expect(paceToSeconds(4, 16)).toBe(256);
    expect(paceToSeconds(5, 30)).toBe(330);
  });

  it('calculateAerobicEfficiency calcola il rapporto metri/battito (EF)', () => {
    // 5:00/km (300s) a 150 bpm -> 200 m/min / 150 = 1.333
    const ef1 = calculateAerobicEfficiency(300, 150);
    expect(ef1).toBe(1.333);

    // 4:00/km (240s) a 150 bpm -> 250 m/min / 150 = 1.667
    const ef2 = calculateAerobicEfficiency(240, 150);
    expect(ef2).toBe(1.667);

    // Supporta stringa "5:00"
    const ef3 = calculateAerobicEfficiency('5:00', 150);
    expect(ef3).toBe(1.333);
  });

  it('calculateCardiacDrift calcola la deriva cardiaca (% disaccoppiamento aerobico)', () => {
    // Prima metà: 5:00/km (300s) @ 140 bpm -> EF1 = (200 / 140) = 1.42857
    // Seconda metà: 5:00/km (300s) @ 147 bpm -> EF2 = (200 / 147) = 1.36054
    // Drift = ((1.42857 - 1.36054) / 1.42857) * 100 = 4.76% -> 4.8%
    const drift = calculateCardiacDrift(300, 140, 300, 147);
    expect(drift).toBe(4.8);

    // Oggetto diretto
    expect(calculateCardiacDrift({ drift_pct: 3.2 })).toBe(3.2);
    expect(calculateCardiacDrift({ raw_json: { decoupling: 5.1 } })).toBe(5.1);
  });

  it('evaluateTestComparability assegna Alta Comparabilità con stesse condizioni chiave', () => {
    const t1 = {
      conditions_json: {
        route: 'Parco Sempione Anello 5k',
        shoe: 'Saucony Endorphin Speed 3',
        hrm_strap: 'Fascia Cardio COROS',
        time_of_day: 'mattina',
        weather: 'Sereno 10°C'
      }
    };
    const t2 = {
      conditions_json: {
        route: 'Parco Sempione Anello 5k',
        shoe: 'Saucony Endorphin Speed 3',
        hrm_strap: 'Fascia Cardio COROS',
        time_of_day: 'mattina',
        weather: 'Sereno 12°C'
      }
    };

    const res = evaluateTestComparability(t1, t2);
    expect(res.level).toBe('high');
    expect(res.isReliable).toBe(true);
    expect(res.badge).toContain('Alta Comparabilità');
  });

  it('evaluateTestComparability assegna Bassa Comparabilità se scarpa o percorso cambiano', () => {
    const t1 = {
      conditions_json: {
        route: 'Parco Sempione Anello 5k',
        shoe: 'Nike Pegasus 40',
        hrm_strap: 'Fascia Cardio COROS'
      }
    };
    const t2 = {
      conditions_json: {
        route: 'Parco Sempione Anello 5k',
        shoe: 'Saucony Endorphin Speed 3', // Scarpa diversa!
        hrm_strap: 'Fascia Cardio COROS'
      }
    };

    const res = evaluateTestComparability(t1, t2);
    expect(res.level).toBe('low');
    expect(res.isReliable).toBe(false);
    expect(res.badge).toContain('Bassa Comparabilità');
  });

  it('calculateTestDelta calcola correttamente i delta tra T1 e T2', () => {
    const t1 = {
      code: 'T1',
      avg_pace_s_km: 264, // 4:24/km
      avg_hr_last20: 172,
      avg_hr_total: 169,
      rpe: 8
    };
    const t2 = {
      code: 'T2',
      avg_pace_s_km: 256, // 4:16/km (-8s)
      avg_hr_last20: 171, // -1 bpm
      avg_hr_total: 168, // -1 bpm
      rpe: 8
    };

    const delta = calculateTestDelta(t1, t2);
    expect(delta.deltaPace).toBe(-8);
    expect(delta.deltaPaceFormatted).toBe('-8 s/km');
    expect(delta.deltaHrLast20).toBe(-1);
    expect(delta.isFaster).toBe(true);
    expect(delta.isHrLower).toBe(true);
    expect(delta.interpretation).toContain('Miglioramento netto');
  });

  it('calculateCardiacDrift estrae correttamente raw_json.icu_decoupling', () => {
    const actWithIcuDecoupling = {
      raw_json: {
        icu_decoupling: 3.4
      }
    };
    expect(calculateCardiacDrift(actWithIcuDecoupling)).toBe(3.4);
  });

  it('calculateCardiacDrift estrae prioritariamente icu_aerobic_decoupling e raw_json.icu_aerobic_decoupling', () => {
    const actWithDirectProp = {
      icu_aerobic_decoupling: 2.8,
      raw_json: { icu_decoupling: 4.0 }
    };
    expect(calculateCardiacDrift(actWithDirectProp)).toBe(2.8);

    const actWithRawAerobic = {
      raw_json: {
        icu_aerobic_decoupling: 1.9,
        icu_decoupling: 5.0
      }
    };
    expect(calculateCardiacDrift(actWithRawAerobic)).toBe(1.9);
  });

  it('calculateCardiacDrift calcola la deriva cardiaca da splits_metric Strava tra prima e seconda metà', () => {
    // 4 split da 1000m: 
    // H1: 300s a 140 bpm
    // H2: 300s a 147 bpm
    const actWithStravaSplits = {
      raw_json: {
        splits_metric: [
          { distance: 1000, moving_time: 300, average_heartrate: 140 },
          { distance: 1000, moving_time: 300, average_heartrate: 140 },
          { distance: 1000, moving_time: 300, average_heartrate: 147 },
          { distance: 1000, moving_time: 300, average_heartrate: 147 }
        ]
      }
    };
    const drift = calculateCardiacDrift(actWithStravaSplits);
    expect(drift).toBe(4.8);
  });

  it('calculateCardiacDrift restituisce null se non ci sono dati di frequenza cardiaca', () => {
    expect(calculateCardiacDrift({})).toBeNull();
    expect(calculateCardiacDrift({ raw_json: {} })).toBeNull();
  });
});
