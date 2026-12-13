import { describe, it, expect } from 'vitest';
import {
  parseTimeToSeconds,
  formatSecondsToTime,
  MonthlyRunalyzeSchema,
  fetchRunalyzeMetrics
} from './runalyze';

describe('runalyze utils & schemas', () => {
  it('converte stringhe MM:SS in secondi', () => {
    expect(parseTimeToSeconds('52:30')).toBe(52 * 60 + 30); // 3150
    expect(parseTimeToSeconds('45:00')).toBe(2700);
    expect(parseTimeToSeconds('05:15')).toBe(315);
  });

  it('converte stringhe HH:MM:SS in secondi', () => {
    expect(parseTimeToSeconds('01:54:00')).toBe(3600 + 54 * 60); // 6840
    expect(parseTimeToSeconds('1:54:00')).toBe(6840);
    expect(parseTimeToSeconds('2:05:30')).toBe(2 * 3600 + 5 * 60 + 30);
  });

  it('gestisce valori nulli, non validi o numeri diretti in parseTimeToSeconds', () => {
    expect(parseTimeToSeconds(null)).toBe(0);
    expect(parseTimeToSeconds('')).toBe(0);
    expect(parseTimeToSeconds('abc')).toBe(0);
    expect(parseTimeToSeconds('12:99')).toBe(0); // secondi > 59
    expect(parseTimeToSeconds(3000)).toBe(3000);
  });

  it('formatta correttamente i secondi in tempo leggibile', () => {
    expect(formatSecondsToTime(3150)).toBe('52:30');
    expect(formatSecondsToTime(6840)).toBe('01:54:00');
    expect(formatSecondsToTime(null)).toBe('00:00');
    expect(formatSecondsToTime(0)).toBe('00:00');
    expect(formatSecondsToTime(3150, true)).toBe('00:52:30');
  });

  it('valida con successo un payload mensile corretto con schema Zod', () => {
    const valid = MonthlyRunalyzeSchema.safeParse({
      month: '2026-10',
      effective_vo2max: '46.5',
      pred_10k_s: '52:30',
      pred_half_s: '01:54:00',
      note: 'Ottimo trend'
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.effective_vo2max).toBe(46.5);
      expect(valid.data.pred_10k_s).toBe(3150);
      expect(valid.data.pred_half_s).toBe(6840);
      expect(valid.data.note).toBe('Ottimo trend');
    }
  });

  it('rifiuta un mese non valido nello schema Zod', () => {
    const invalid = MonthlyRunalyzeSchema.safeParse({
      month: '2026-13', // Mese 13 non valido
      effective_vo2max: 45
    });
    expect(invalid.success).toBe(false);
  });

  it('fetchRunalyzeMetrics rispetta il feature flag', async () => {
    const res = await fetchRunalyzeMetrics('test-token');
    expect(res.supported).toBe(false);
  });
});
