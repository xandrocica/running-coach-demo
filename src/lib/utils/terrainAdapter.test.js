import { describe, it, expect } from 'vitest';
import { adaptSessionForTerrain, adaptPlanForTerrain, toggleSessionTerrainMode } from './terrainAdapter';

describe('Terrain Adapter - Adattamento Orografico ed Altimetrico', () => {
  it('converte passo al km in durata ed RPE in caso di percorso collinare esplicito', () => {
    const flatSession = {
      date: '2026-10-14',
      type: 'facile',
      title: 'Fondo Lento',
      description: 'Fondo Lento di costruzione aerobica',
      target_km: 10,
      target_min: 55,
      expected_rpe: 4
    };

    const adapted = adaptSessionForTerrain(flatSession, { isHilly: true });

    expect(adapted.is_terrain_adapted).toBe(true);
    expect(adapted.primaryMetric).toBe('duration_and_effort');
    expect(adapted.targetDurationMinutes).toBe(55);
    expect(adapted.targetRpeRange).toEqual({ min: 3, max: 4 });
    expect(adapted.targetHrZone).toBe('Z1-Z2');
    expect(adapted.target_km_secondary).toBe(true);
    expect(adapted.estimated_target_km).toBe(10);
    expect(adapted.description).toContain('Percorso collinare rilevato');
    expect(adapted.description).toContain('corri basandoti sullo sforzo percepito');
  });

  it('si attiva automaticamente se il dislivello altimetrico medio supera 10 m/km', () => {
    const qualitySession = {
      date: '2026-10-16',
      type: 'qualita',
      title: 'Intervalli a Soglia',
      target_km: 8,
      target_min: 42,
      expected_rpe: 7
    };

    const adapted = adaptSessionForTerrain(qualitySession, { elevationGainMetersPerKm: 15 });

    expect(adapted.is_terrain_adapted).toBe(true);
    expect(adapted.targetRpeRange).toEqual({ min: 6, max: 7 });
    expect(adapted.targetHrZone).toBe('Z4');
    expect(adapted.terrain_metadata.elevationGainMetersPerKm).toBe(15);
    expect(adapted.description).toContain('Percorso collinare rilevato');
  });

  it('non modifica la seduta se il dislivello è trascurabile (< 10 m/km e isHilly=false)', () => {
    const session = {
      date: '2026-10-18',
      type: 'lungo',
      target_km: 14,
      target_min: 77,
      description: 'Lungo piatto su pista ciclabile'
    };

    const adapted = adaptSessionForTerrain(session, { isHilly: false, elevationGainMetersPerKm: 4 });

    expect(adapted.is_terrain_adapted).toBe(false);
    expect(adapted.primaryMetric).toBeUndefined();
    expect(adapted.description).toBe('Lungo piatto su pista ciclabile');
  });

  it('adatta un intero piano ricorsivamente', () => {
    const rawPlan = {
      weeks: [
        {
          weekNumber: 1,
          sessions: [
            { date: '2026-10-12', type: 'facile', target_km: 8, target_min: 44 },
            { date: '2026-10-15', type: 'qualita', target_km: 8, target_min: 40 }
          ]
        }
      ],
      sessions: [
        { date: '2026-10-12', type: 'facile', target_km: 8, target_min: 44 },
        { date: '2026-10-15', type: 'qualita', target_km: 8, target_min: 40 }
      ]
    };

    const adaptedPlan = adaptPlanForTerrain(rawPlan, { isHilly: true, elevationGainMetersPerKm: 12 });

    expect(adaptedPlan.is_terrain_adapted).toBe(true);
    expect(adaptedPlan.weeks[0].sessions[0].is_terrain_adapted).toBe(true);
    expect(adaptedPlan.weeks[0].sessions[1].is_terrain_adapted).toBe(true);
    expect(adaptedPlan.sessions[0].targetRpeRange).toBeDefined();
  });

  it('toggleSessionTerrainMode attiva la modalità collinare con guida tattica e permette il ripristino', () => {
    const flatSession = {
      date: '2026-10-18',
      type: 'lungo',
      target_km: 24,
      target_min: 130,
      description: 'Lungo domenicale di costruzione',
      expected_rpe: 6
    };

    // 1. Attivazione collinare a 1-tap
    const hillySession = toggleSessionTerrainMode(flatSession, true);
    expect(hillySession.is_terrain_adapted).toBe(true);
    expect(hillySession.terrain_mode).toBe('hilly');
    expect(hillySession.tactical_guide).toBeDefined();
    expect(hillySession.tactical_guide.rules.length).toBe(3);
    expect(hillySession.targetRpeRange).toEqual({ min: 5, max: 6 });
    expect(hillySession.original_flat_targets).toBeDefined();

    // 2. Ripristino a pianura a 1-tap
    const restoredSession = toggleSessionTerrainMode(hillySession, false);
    expect(restoredSession.is_terrain_adapted).toBe(false);
    expect(restoredSession.terrain_mode).toBe('flat');
    expect(restoredSession.target_km).toBe(24);
    expect(restoredSession.target_min).toBe(130);
    expect(restoredSession.tactical_guide).toBeNull();
  });
});
