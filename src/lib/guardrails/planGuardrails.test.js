import { describe, it, expect } from 'vitest';
import { enforcePhysiologicalGuardrails } from './planGuardrails';

describe('Plan Guardrails - Firewall Fisiologico Centralizzato', () => {
  it('riscala il Lungo (Sentinella C) se supera il 30% del volume settimanale su 4+ giorni', () => {
    // Settimana da 40 km con lungo pianificato a 16 km (40% del volume)
    const rawPlan = {
      daysPerWeek: 4,
      weeks: [
        {
          weekNumber: 1,
          targetKm: 40,
          sessions: [
            { date: '2026-10-12', type: 'facile', target_km: 8, target_min: 44, is_key_session: false },
            { date: '2026-10-14', type: 'qualita', target_km: 8, target_min: 44, is_key_session: true, expected_rpe: 7 },
            { date: '2026-10-16', type: 'facile', target_km: 8, target_min: 44, is_key_session: false },
            { date: '2026-10-18', type: 'lungo', sentinel_tag: 'C', target_km: 16, target_min: 88, is_key_session: true, expected_rpe: 6 }
          ]
        }
      ]
    };

    const validated = enforcePhysiologicalGuardrails(rawPlan);
    const longSession = validated.weeks[0].sessions.find(s => s.type === 'lungo');

    // Su 4 giorni, cap max = 30% di 40 km = 12 km
    expect(longSession.target_km).toBe(12.0);
    expect(longSession.target_min).toBe(66); // Proporzionato da 88 min
    expect(validated.guardrails_applied.adjusted).toBe(true);
    expect(validated.guardrails_applied.violationsFixed.some(v => v.includes('Cap Lungo applicato'))).toBe(true);

    // I km in eccesso (4 km) vengono ridistribuiti sulle sedute facili non-chiave
    const easySessions = validated.weeks[0].sessions.filter(s => s.type === 'facile');
    const easyTotalKm = easySessions.reduce((acc, s) => acc + s.target_km, 0);
    expect(easyTotalKm).toBe(20.0); // 8 + 8 + 4 = 20

    // Il totale della settimana è conservato e coerente
    expect(validated.weeks[0].targetKm).toBe(40.0);
  });

  it('riscala il Lungo a max 33% su 3 giorni di allenamento settimanali', () => {
    const rawPlan = {
      daysPerWeek: 3,
      weeks: [
        {
          weekNumber: 1,
          targetKm: 30,
          sessions: [
            { date: '2026-10-12', type: 'facile', target_km: 10, is_key_session: false },
            { date: '2026-10-14', type: 'facile', target_km: 8, is_key_session: false },
            { date: '2026-10-17', type: 'lungo', sentinel_tag: 'C', target_km: 12, target_min: 66, is_key_session: true }
          ]
        }
      ]
    };

    const validated = enforcePhysiologicalGuardrails(rawPlan);
    const longSession = validated.weeks[0].sessions.find(s => s.type === 'lungo');

    // 33% di 30 km = 9.9 km
    expect(longSession.target_km).toBe(9.9);
  });

  it('limita la durata del Lungo a max 105 minuti nella fase di base', () => {
    const rawPlan = {
      daysPerWeek: 4,
      weeks: [
        {
          weekNumber: 1,
          phaseKind: 'base',
          targetKm: 35,
          sessions: [
            { date: '2026-10-12', type: 'facile', target_km: 8, target_min: 50 },
            { date: '2026-10-14', type: 'facile', target_km: 8, target_min: 50 },
            { date: '2026-10-16', type: 'facile', target_km: 9, target_min: 55 },
            // Lungo da 120 minuti
            { date: '2026-10-18', type: 'lungo', target_km: 10, target_min: 120, is_key_session: true }
          ]
        }
      ]
    };

    const validated = enforcePhysiologicalGuardrails(rawPlan);
    const longSession = validated.weeks[0].sessions.find(s => s.type === 'lungo');

    expect(longSession.target_min).toBe(105);
    expect(validated.guardrails_applied.violationsFixed.some(v => v.includes('105 minuti'))).toBe(true);
  });

  it('risolve le collisioni di qualità convertendo la seconda seduta se distanziata < 48 ore', () => {
    // Martedì e Mercoledì con sedute ad alta intensità (collisione < 48 ore)
    const rawPlan = {
      weeks: [
        {
          weekNumber: 1,
          targetKm: 30,
          sessions: [
            { date: '2026-10-13', type: 'ripetute', title: 'Ripetute 5x1000m', expected_rpe: 8, is_key_session: true },
            { date: '2026-10-14', type: 'qualita', title: 'Medio a Soglia', expected_rpe: 7, is_key_session: true },
            { date: '2026-10-18', type: 'lungo', title: 'Lungo Aerobico', expected_rpe: 6, is_key_session: true }
          ]
        }
      ]
    };

    const validated = enforcePhysiologicalGuardrails(rawPlan);
    const sessions = validated.weeks[0].sessions;

    // La prima seduta (13/10) rimane qualità
    expect(sessions[0].type).toBe('ripetute');
    expect(sessions[0].expected_rpe).toBe(8);

    // La seconda seduta (14/10) è convertita in facile per spaziatura insufficiente
    expect(sessions[1].type).toBe('facile');
    expect(sessions[1].expected_rpe).toBe(4);
    expect(sessions[1].is_key_session).toBe(false);
    expect(sessions[1].description).toContain('[Guardrail Spaziatura]');
    expect(validated.guardrails_applied.violationsFixed.some(v => v.includes('Collisione Qualità'))).toBe(true);
  });

  it('riduce il volume delle frazioni veloci se eccede il 20% del volume settimanale', () => {
    const rawPlan = {
      weeks: [
        {
          weekNumber: 1,
          targetKm: 30, // 20% = 6.0 km
          sessions: [
            {
              date: '2026-10-14',
              type: 'qualita',
              target_km: 10,
              qualityDistanceKm: 8.0, // Eccede 6.0 km
              expected_rpe: 7,
              is_key_session: true
            }
          ]
        }
      ]
    };

    const validated = enforcePhysiologicalGuardrails(rawPlan);
    const qSession = validated.weeks[0].sessions[0];
    expect(qSession.qualityDistanceKm).toBe(6.0);
    expect(validated.guardrails_applied.violationsFixed.some(v => v.includes('Frazioni veloci ridotte'))).toBe(true);
  });
});
