import { describe, it, expect } from 'vitest';
import { evaluateSessionCompliance } from './complianceEngine';

describe('Compliance Engine (Task 2: Eseguito vs Pianificato)', () => {
  it('identifica un fondo lento corso troppo velocemente come allerta fatica', () => {
    const planned = {
      type: 'facile',
      target_km: 10,
      target_min: 55, // 5:30/km = 330s
      target_pace: '5:30'
    };

    const activity = {
      distance: 10000,
      moving_time: 3000 // 50 min = 5:00/km (30s più veloce!)
    };

    const result = evaluateSessionCompliance(planned, activity);
    expect(result.status).toBe('too_fast');
    expect(result.badgeColor).toBe('warning');
    expect(result.message).toContain('più veloce del target');
    expect(result.message).toContain('Nei lenti rallenta');
  });

  it('riconosce un fondo lento eseguito con perfetta disciplina', () => {
    const planned = {
      type: 'facile',
      target_km: 8,
      target_min: 44, // 5:30/km
      target_pace: '5:30'
    };

    const activity = {
      distance: 8100,
      moving_time: 2689 // ~5:32/km (+2s)
    };

    const result = evaluateSessionCompliance(planned, activity);
    expect(result.status).toBe('optimal');
    expect(result.badgeColor).toBe('success');
    expect(result.title).toBe('Ritmo Perfetto');
  });

  it('valuta una seduta di soglia perfettamente centrata', () => {
    const planned = {
      type: 'soglia',
      target_km: 10,
      target_pace: '4:30', // 270s
      target_min: 45
    };

    const activity = {
      distance: 10000,
      moving_time: 2720 // 4:32/km (2s scarto)
    };

    const result = evaluateSessionCompliance(planned, activity);
    expect(result.status).toBe('optimal');
    expect(result.badgeColor).toBe('success');
    expect(result.title).toContain('Target Centrato');
  });

  it('segnala sotto-ritmo su seduta a soglia', () => {
    const planned = {
      type: 'soglia',
      target_km: 10,
      target_pace: '4:30',
      target_min: 45
    };

    const activity = {
      distance: 10000,
      moving_time: 2850 // 4:45/km (15s più lento)
    };

    const result = evaluateSessionCompliance(planned, activity);
    expect(result.status).toBe('slower');
    expect(result.badgeColor).toBe('warning');
    expect(result.message).toContain('Possibile fatica residua');
  });

  it('gestisce input nulli o parziali senza crashare', () => {
    const result = evaluateSessionCompliance(null, null);
    expect(result.status).toBe('unknown');
    expect(result.badgeColor).toBe('neutral');
  });
});
