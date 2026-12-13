import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  generateBaseBuildingPlan,
  applyBaseBuildingPlan,
  VOLUME_PROGRESSION_PROFILES
} from './baseBuildingGenerator';
import { supabase } from './supabase';

// Mock di Supabase per testare applyBaseBuildingPlan in isolamento
vi.mock('./supabase', () => {
  const fakeAuth = {
    getUser: vi.fn().mockResolvedValue({
      data: { user: { id: 'test-user-id-123' } },
      error: null
    })
  };

  const createQueryBuilder = () => {
    const builder = {
      delete: vi.fn(() => builder),
      insert: vi.fn(() => builder),
      update: vi.fn(() => builder),
      select: vi.fn(() => builder),
      eq: vi.fn(() => builder),
      gte: vi.fn(() => builder),
      lte: vi.fn(() => builder),
      limit: vi.fn(() => builder),
      single: vi.fn().mockResolvedValue({ data: { id: 'phase-mock-id-999' }, error: null }),
      then: (resolve) => resolve({ data: [], error: null })
    };
    return builder;
  };

  return {
    supabase: {
      auth: fakeAuth,
      from: vi.fn(() => createQueryBuilder())
    }
  };
});

describe('Base Building Generator - Logica di Dominio e Progressione', () => {
  const START_DATE = '2026-10-12'; // Lunedì

  describe('1. Validazione parametri e configurazione', () => {
    it('genera correttamente un piano con opzioni predefinite (4 settimane, V0=30km, 3gg/sett)', () => {
      const plan = generateBaseBuildingPlan({ startDate: START_DATE });
      expect(plan).toBeDefined();
      expect(plan.durationWeeks).toBe(4);
      expect(plan.weeks).toHaveLength(4);
      expect(plan.daysPerWeek).toBe(3);
      expect(plan.startDate).toBe('2026-10-12');
      expect(plan.endDate).toBe('2026-11-08');
      expect(plan.totalSessions).toBe(12);
    });

    it('rifiuta durate non supportate (es. 5 o 10 settimane)', () => {
      expect(() => generateBaseBuildingPlan({ durationWeeks: 5 })).toThrow(/non supportata/);
      expect(() => generateBaseBuildingPlan({ durationWeeks: 10 })).toThrow(/non supportata/);
    });
  });

  describe('2. Progressione dei volumi su 4, 6 e 8 settimane', () => {
    it('progressione 4 settimane: W1=100%, W2=105%, W3=110%, W4=85% (scarico)', () => {
      const v0 = 40;
      const plan = generateBaseBuildingPlan({
        startDate: START_DATE,
        durationWeeks: 4,
        initialV0Km: v0,
        daysPerWeek: 3
      });

      expect(plan.weeks[0].factor).toBe(1.0);
      expect(plan.weeks[0].targetKm).toBe(40.0);
      expect(plan.weeks[0].isRecovery).toBe(false);

      expect(plan.weeks[1].factor).toBe(1.05);
      expect(plan.weeks[1].targetKm).toBe(42.0);
      expect(plan.weeks[1].isRecovery).toBe(false);

      expect(plan.weeks[2].factor).toBe(1.10);
      expect(plan.weeks[2].targetKm).toBe(44.0);
      expect(plan.weeks[2].isRecovery).toBe(false);

      expect(plan.weeks[3].factor).toBe(0.85);
      expect(plan.weeks[3].targetKm).toBe(34.0);
      expect(plan.weeks[3].isRecovery).toBe(true);

      expect(plan.summary.recoveryWeeks).toEqual([4]);
      expect(plan.summary.peakWeeklyKm).toBe(44.0);
    });

    it('progressione 6 settimane (2 blocchi 2+1): W1=100%, W2=105%, W3=85%, W4=105%, W5=110%, W6=90%', () => {
      const v0 = 30;
      const plan = generateBaseBuildingPlan({
        startDate: START_DATE,
        durationWeeks: 6,
        initialV0Km: v0
      });

      const factors = plan.weeks.map(w => w.factor);
      expect(factors).toEqual([1.0, 1.05, 0.85, 1.05, 1.10, 0.90]);

      expect(plan.weeks[2].isRecovery).toBe(true); // W3 scarico 1
      expect(plan.weeks[5].isRecovery).toBe(true); // W6 scarico 2
      expect(plan.summary.recoveryWeeks).toEqual([3, 6]);
      expect(plan.summary.peakWeeklyKm).toBe(33.0); // 30 * 1.10
    });

    it('progressione 8 settimane (2 blocchi 3+1): W1=100%, W2=105%, W3=110%, W4=85%, W5=105%, W6=110%, W7=115%, W8=90%', () => {
      const v0 = 30;
      const plan = generateBaseBuildingPlan({
        startDate: START_DATE,
        durationWeeks: 8,
        initialV0Km: v0
      });

      const factors = plan.weeks.map(w => w.factor);
      expect(factors).toEqual([1.0, 1.05, 1.10, 0.85, 1.05, 1.10, 1.15, 0.90]);

      expect(plan.weeks[3].isRecovery).toBe(true); // W4 scarico 1
      expect(plan.weeks[7].isRecovery).toBe(true); // W8 scarico 2
      expect(plan.summary.recoveryWeeks).toEqual([4, 8]);
      expect(plan.summary.peakWeeklyKm).toBe(34.5); // 30 * 1.15
    });

    it('la somma delle sedute di ciascuna settimana coincide esattamente con il target settimanale', () => {
      const plan = generateBaseBuildingPlan({
        startDate: START_DATE,
        durationWeeks: 6,
        initialV0Km: 35,
        daysPerWeek: 4,
        preferredDays: [1, 3, 5, 7]
      });

      for (const week of plan.weeks) {
        const sumSessionsKm = week.sessions.reduce((acc, s) => acc + s.target_km, 0);
        expect(Math.round(sumSessionsKm * 10) / 10).toBe(week.targetKm);
      }
    });
  });

  describe('3. Presenza e attribuzione Sentinelle A, C e Test T1/T2', () => {
    it('Sentinella C (Lungo) è presente ogni settimana sull\'ultimo giorno preferito e rispetta il cap di sicurezza (max 33% su 3gg)', () => {
      const plan = generateBaseBuildingPlan({
        startDate: START_DATE,
        durationWeeks: 4,
        initialV0Km: 30,
        daysPerWeek: 3,
        preferredDays: [1, 3, 6] // Lunedì, Mercoledì, Sabato
      });

      for (const week of plan.weeks) {
        const longSession = week.sessions.find(s => s.type === 'lungo');
        expect(longSession).toBeDefined();
        expect(longSession.dayOfWeek).toBe(6); // Sabato
        expect(longSession.is_key_session).toBe(true);
        expect(longSession.description).toContain('Lungo Sentinella C - Verifica tenuta aerobica');
        // Quota normalizzata e protetta dal guardrail a max 33% su 3 giorni
        expect(longSession.target_km).toBeCloseTo(week.targetKm * 0.33, 1);
      }

      // Con enforceGuardrails: false, genera il calcolo grezzo non vincolato (~35%)
      const rawPlan = generateBaseBuildingPlan({
        startDate: START_DATE,
        durationWeeks: 4,
        initialV0Km: 30,
        daysPerWeek: 3,
        preferredDays: [1, 3, 6],
        enforceGuardrails: false
      });
      const rawLongSession = rawPlan.weeks[0].sessions.find(s => s.type === 'lungo');
      expect(rawLongSession.target_km).toBeCloseTo(rawPlan.weeks[0].targetKm * 0.35, 1);
    });

    it('Sentinella A (Fondo Lento) è presente a metà settimana nelle settimane ordinarie con quota ~25%', () => {
      const plan = generateBaseBuildingPlan({
        startDate: START_DATE,
        durationWeeks: 4,
        initialV0Km: 40,
        daysPerWeek: 3,
        preferredDays: [1, 3, 6]
      });

      // W1 e W3 sono settimane senza test
      const w1SentinellaA = plan.weeks[0].sessions.find(s => s.description.includes('Sentinella A'));
      const w3SentinellaA = plan.weeks[2].sessions.find(s => s.description.includes('Sentinella A'));

      expect(w1SentinellaA).toBeDefined();
      expect(w1SentinellaA.type).toBe('facile');
      expect(w1SentinellaA.is_key_session).toBe(true);
      expect(w1SentinellaA.dayOfWeek).toBe(3); // Mercoledì
      expect(w1SentinellaA.target_km).toBe(10.0); // 40 * 0.25

      expect(w3SentinellaA).toBeDefined();
      expect(w3SentinellaA.type).toBe('facile');
      expect(w3SentinellaA.is_key_session).toBe(true);
    });

    it('Test T1 è collocato in Settimana 2 infrasettimanale con target_km = 6 e is_key_session = true', () => {
      const plan = generateBaseBuildingPlan({
        startDate: START_DATE,
        durationWeeks: 4,
        initialV0Km: 30,
        daysPerWeek: 3,
        preferredDays: [1, 3, 6]
      });

      const w2Sessions = plan.weeks[1].sessions;
      const testT1 = w2Sessions.find(s => s.type === 'test');

      expect(testT1).toBeDefined();
      expect(testT1.dayOfWeek).toBe(3); // Mercoledì
      expect(testT1.date).toBe('2026-10-21');
      expect(testT1.target_km).toBe(6);
      expect(testT1.target_min).toBe(30);
      expect(testT1.is_key_session).toBe(true);
      expect(testT1.description).toBe('Test 30 minuti T1 - Misurazione baseline soglia aerobica');
    });

    it('Test T2 è collocato nell\'ultima settimana infrasettimanale per 4, 6 e 8 settimane', () => {
      [4, 6, 8].forEach(duration => {
        const plan = generateBaseBuildingPlan({
          startDate: START_DATE,
          durationWeeks: duration,
          daysPerWeek: 3,
          preferredDays: [1, 3, 6]
        });

        const lastWeek = plan.weeks[duration - 1];
        const testT2 = lastWeek.sessions.find(s => s.type === 'test');

        expect(testT2).toBeDefined();
        expect(testT2.target_km).toBe(6);
        expect(testT2.target_min).toBe(30);
        expect(testT2.is_key_session).toBe(true);
        expect(testT2.description).toBe('Test 30 minuti T2 - Misurazione incremento capacità misurata a fine blocco');
      });
    });

    it('le sedute facili rimanenti hanno tipo "facile" e descrizione di rigenerazione', () => {
      const plan = generateBaseBuildingPlan({
        startDate: START_DATE,
        durationWeeks: 4,
        daysPerWeek: 3,
        preferredDays: [1, 3, 6]
      });

      const easyRegen = plan.weeks[0].sessions.find(s => s.description === 'Corsa Facile di rigenerazione');
      expect(easyRegen).toBeDefined();
      expect(easyRegen.type).toBe('facile');
      expect(easyRegen.is_key_session).toBe(false);
      expect(easyRegen.target_km).toBeGreaterThan(0);
    });
  });

  describe('4. Giorni assegnati, coerenza date e passo atleta', () => {
    it('rispetta i preferredDays anche se includono la domenica espressa come 0 o 7', () => {
      // 0 = domenica
      const plan1 = generateBaseBuildingPlan({
        startDate: START_DATE,
        durationWeeks: 4,
        daysPerWeek: 3,
        preferredDays: [2, 4, 0] // Mar, Gio, Dom
      });

      const daysOfWeek1 = plan1.weeks[0].sessions.map(s => s.dayOfWeek);
      expect(daysOfWeek1).toEqual([2, 4, 7]);

      // 7 = domenica
      const plan2 = generateBaseBuildingPlan({
        startDate: START_DATE,
        durationWeeks: 4,
        daysPerWeek: 3,
        preferredDays: [2, 4, 7]
      });

      const daysOfWeek2 = plan2.weeks[0].sessions.map(s => s.dayOfWeek);
      expect(daysOfWeek2).toEqual([2, 4, 7]);
    });

    it('calcola target_min in base al passo dell\'atleta fornito in secondi/km', () => {
      // Atleta a 300s/km (5:00 min/km): 10km -> 50 min
      const plan = generateBaseBuildingPlan({
        startDate: START_DATE,
        durationWeeks: 4,
        initialV0Km: 40,
        athletePaceSec: 300
      });

      const session10km = plan.sessions.find(s => s.target_km === 10 && s.type !== 'test');
      if (session10km) {
        expect(session10km.target_min).toBe(50);
      }
    });

    it('genera date ISO coerenti e progressive senza sovrapposizioni', () => {
      const plan = generateBaseBuildingPlan({
        startDate: '2026-10-12',
        durationWeeks: 4,
        daysPerWeek: 3,
        preferredDays: [1, 3, 6]
      });

      const dates = plan.sessions.map(s => s.date);
      expect(dates).toHaveLength(12);
      // Verifica ordine strettamente crescente
      for (let i = 1; i < dates.length; i++) {
        expect(dates[i] > dates[i - 1]).toBe(true);
      }
    });
  });

  describe('5. applyBaseBuildingPlan - Persistenza su Supabase', () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });

    it('cancella sedute precedenti, inserisce planned_sessions con source corretta e gestisce phases', async () => {
      const plan = generateBaseBuildingPlan({
        startDate: START_DATE,
        durationWeeks: 4,
        initialV0Km: 30
      });

      const result = await applyBaseBuildingPlan({
        plan,
        userId: 'custom-user-uuid',
        clearExisting: true
      });

      expect(result.success).toBe(true);
      expect(result.count).toBe(12);
      expect(result.phaseId).toBe('phase-mock-id-999');

      // Verifica chiamate a supabase.from('planned_sessions') e supabase.from('phases')
      expect(supabase.from).toHaveBeenCalledWith('planned_sessions');
      expect(supabase.from).toHaveBeenCalledWith('phases');
    });

    it('solleva eccezione se il piano passato è non valido', async () => {
      await expect(applyBaseBuildingPlan({ plan: null })).rejects.toThrow(/non valido/);
    });
  });
});
