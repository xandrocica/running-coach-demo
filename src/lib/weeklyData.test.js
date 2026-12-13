import { describe, it, expect } from 'vitest';
import { getWeekBounds } from './selfCoaching';
import { buildWeeklyReviewPrompt } from './ai';

describe('Gestione Settimana e Review AI (Tappa 3)', () => {
  it('getWeekBounds calcola correttamente lunedì e domenica per qualsiasi giorno infrasettimanale', () => {
    // Mercoledì 7 Ottobre 2026 -> Lunedì 5 Ottobre - Domenica 11 Ottobre
    const boundsWed = getWeekBounds('2026-10-07');
    expect(boundsWed.week_start).toBe('2026-10-05');
    expect(boundsWed.week_end).toBe('2026-10-11');

    // Lunedì 5 Ottobre 2026 -> Lunedì 5 Ottobre - Domenica 11 Ottobre
    const boundsMon = getWeekBounds('2026-10-05');
    expect(boundsMon.week_start).toBe('2026-10-05');
    expect(boundsMon.week_end).toBe('2026-10-11');

    // Domenica 11 Ottobre 2026 -> Lunedì 5 Ottobre - Domenica 11 Ottobre
    const boundsSun = getWeekBounds('2026-10-11');
    expect(boundsSun.week_start).toBe('2026-10-05');
    expect(boundsSun.week_end).toBe('2026-10-11');
  });

  it('getWeekBounds gestisce correttamente il cambio di mese e anno', () => {
    // 1 Gennaio 2026 (Giovedì) -> Lunedì 29 Dicembre 2025 - Domenica 4 Gennaio 2026
    const boundsNewYear = getWeekBounds('2026-01-01');
    expect(boundsNewYear.week_start).toBe('2025-12-29');
    expect(boundsNewYear.week_end).toBe('2026-01-04');
  });

  it('buildWeeklyReviewPrompt include tutte le sezioni del protocollo di self-coaching', () => {
    const weeklyData = {
      week_start: '2026-10-05',
      week_end: '2026-10-11',
      volume_km: 38.5,
      moving_s: 11400,
      activities: [
        { start_ts: '2026-10-06T07:00:00Z', distance_m: 10000, moving_s: 3000, avg_hr: 145, type: 'corsa' }
      ],
      daysRedCount: 0,
      daysYellowCount: 1,
      daysGreenCount: 6,
      hadPainLevel3Plus: false,
      averages: { sleep: 4.0, energy: 3.8, legs: 3.5, hrv: 55, rhr: 50 },
      keySessionsCompletionPct: 1.0,
      avgRpeDelta: 0.2,
      week_kind: 'load',
      v0: 40.0,
      vs_v0_pct: -3.8,
      phase: { name: 'Fase 1 (Pre-Gara 10K)', rules_mode: 'only_reductions' },
      evaluation: {
        suggestion: 'maintain',
        suggested_action: 'Mantenimento del piano Pacer programmato.',
        target_km: 38.5,
        reasons: ['Fase 1 attiva: il protocollo ammette solo mantenimento o riduzione.']
      }
    };

    const userProfile = {
      pace_min: '4:45',
      pace_max: '5:15',
      pb_half_marathon: '1:45:00',
      resting_hr: 48,
      max_hr: 185,
      threshold_hr: 168
    };

    const prompt = buildWeeklyReviewPrompt(weeklyData, userProfile);

    // Verifiche sui requisiti del prompt
    expect(prompt).toContain('38.5 km');
    expect(prompt).toContain('Volume di Riferimento V0 (baseline pre-taper): 40 km');
    expect(prompt).toContain('DIMENSIONE 1 — Risposta all\'Allenamento');
    expect(prompt).toContain('DIMENSIONE 2 — Sensazioni Soggettive');
    expect(prompt).toContain('DIMENSIONE 3 — Biomarcatori Oggettivi');
    expect(prompt).toContain('MAINTAIN');
    expect(prompt).toContain('La Singola Modifica (\'One Change\')');
    expect(prompt).toContain('scienziato dello sport');
    expect(prompt).toContain('NESSUNA frase motivazionale vuota');
  });
});
