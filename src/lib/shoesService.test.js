import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  WORKOUT_CATEGORIES,
  classifyWorkoutType,
  resolveShoeForWorkout,
  calculateShoeMileage,
  getMockShoes,
  formatShoeAlert,
  getShoeWearStatus,
  formatShoeRole,
  calculateShoeMileageFromLogs,
  getAthleteShoes,
  createShoe,
  updateShoe,
  deleteShoe,
  incrementShoeMileage,
  SHOE_WEAR_THRESHOLD_KM,
  SHOE_WARNING_THRESHOLD_KM
} from './shoesService';
import { supabase } from './supabase';

vi.mock('./supabase', () => ({
  supabase: {
    auth: {
      getUser: vi.fn()
    },
    from: vi.fn()
  }
}));

describe('shoesService - Logica di Dominio e Regole Assegnazione Scarpe', () => {
  const sampleShoes = [
    {
      id: 'shoe-1',
      name: 'Nike Pegasus 40',
      brand: 'Nike',
      initial_km: 50,
      alert_km: 700,
      is_active: true,
      default_for_types: ['easy_recovery', 'long_run', 'all_others']
    },
    {
      id: 'shoe-2',
      name: 'Saucony Endorphin Speed 3',
      brand: 'Saucony',
      initial_km: 0,
      alert_km: 600,
      is_active: true,
      default_for_types: ['intervals_quality', 'tempo', 'race']
    },
    {
      id: 'shoe-retired',
      name: 'Asics Nimbus 24',
      brand: 'Asics',
      initial_km: 800,
      alert_km: 800,
      is_active: false,
      default_for_types: ['easy_recovery']
    }
  ];

  describe('classifyWorkoutType', () => {
    it('classifica correttamente sessioni di ripetute e intervalli come intervals_quality', () => {
      expect(classifyWorkoutType('Ripetute 5x1000m')).toBe('intervals_quality');
      expect(classifyWorkoutType('Fartlek 10x1min')).toBe('intervals_quality');
      expect(classifyWorkoutType('Interval training')).toBe('intervals_quality');
      expect(classifyWorkoutType('Qualità Intervalli Sentinella B')).toBe('intervals_quality');
    });

    it('classifica correttamente sessioni tempo/medio come tempo', () => {
      expect(classifyWorkoutType('Medio 10km')).toBe('tempo');
      expect(classifyWorkoutType('Tempo Run soglia')).toBe('tempo');
      expect(classifyWorkoutType('Progressivo')).toBe('tempo');
    });

    it('classifica correttamente i lunghi come long_run', () => {
      expect(classifyWorkoutType('Lungo 22km')).toBe('long_run');
      expect(classifyWorkoutType('Lunghissimo Collinare')).toBe('long_run');
      expect(classifyWorkoutType('Lungo Deriva Sentinella C')).toBe('long_run');
    });

    it('classifica correttamente le gare come race', () => {
      expect(classifyWorkoutType('Gara 10km')).toBe('race');
      expect(classifyWorkoutType('Mezza Maratona')).toBe('race');
    });

    it('classifica corse facili e lenti come easy_recovery', () => {
      expect(classifyWorkoutType('Corsa Facile 8km')).toBe('easy_recovery');
      expect(classifyWorkoutType('Lento Rigenerante')).toBe('easy_recovery');
      expect(classifyWorkoutType('facile')).toBe('easy_recovery');
    });
  });

  describe('resolveShoeForWorkout', () => {
    it('se non ci sono scarpe attive, restituisce null', () => {
      expect(resolveShoeForWorkout([], 'Ripetute 5x1000m')).toBeNull();
      expect(resolveShoeForWorkout([{ ...sampleShoes[0], is_active: false }], 'Ripetute 5x1000m')).toBeNull();
    });

    it('se c\'è 1 sola scarpa attiva, la restituisce sempre per qualsiasi allenamento', () => {
      const singleShoe = [sampleShoes[0]];
      const resultIntervals = resolveShoeForWorkout(singleShoe, 'Ripetute 10x400m');
      const resultEasy = resolveShoeForWorkout(singleShoe, 'Corsa facile 6km');

      expect(resultIntervals?.id).toBe('shoe-1');
      expect(resultEasy?.id).toBe('shoe-1');
    });

    it('se ci sono più scarpe, assegna la scarpa specifica per ripetute/qualità', () => {
      const result = resolveShoeForWorkout(sampleShoes, 'Ripetute 6x1000m');
      expect(result?.id).toBe('shoe-2');
      expect(result?.name).toBe('Saucony Endorphin Speed 3');
    });

    it('se ci sono più scarpe, assegna la scarpa specifica per lenti e altri allenamenti', () => {
      const resultEasy = resolveShoeForWorkout(sampleShoes, 'Corsa lenta rigenerante');
      expect(resultEasy?.id).toBe('shoe-1');

      const resultLong = resolveShoeForWorkout(sampleShoes, 'Lungo 20km');
      expect(resultLong?.id).toBe('shoe-1');
    });

    it('se il tipo di allenamento non è esplicitamente mappato, fa fallback sulla scarpa all_others', () => {
      const resultUnknown = resolveShoeForWorkout(sampleShoes, 'Attività non catalogata');
      expect(resultUnknown?.id).toBe('shoe-1');
    });

    it('non seleziona mai scarpe dismesse', () => {
      const onlyRetiredAndOne = [sampleShoes[2], sampleShoes[1]]; // sampleShoes[2] is retired
      const result = resolveShoeForWorkout(onlyRetiredAndOne, 'Corsa facile');
      expect(result?.id).toBe('shoe-2');
    });
  });

  describe('calculateShoeMileage', () => {
    const mockSessionLogs = [
      { id: 's1', shoe_id: 'shoe-1', activity_id: 'act-1' },
      { id: 's2', shoe_id: 'shoe-1', activity_id: 'act-2' },
      { id: 's3', shoe_id: 'shoe-2', activity_id: 'act-3' }
    ];

    const mockActivities = [
      { id: 'act-1', distance_m: 10000, start_ts: '2026-10-01T08:00:00Z' }, // 10 km
      { id: 'act-2', distance_m: 15500, start_ts: '2026-10-05T08:00:00Z' }, // 15.5 km
      { id: 'act-3', distance_m: 8200, start_ts: '2026-10-08T08:00:00Z' }   // 8.2 km
    ];

    it('calcola correttamente i km totali (initial_km + km da attività associate)', () => {
      const calc1 = calculateShoeMileage(sampleShoes[0], mockSessionLogs, mockActivities);
      // initial_km = 50, act-1 (10km) + act-2 (15.5km) = 25.5km -> Totale = 75.5 km
      expect(calc1.total_km).toBe(75.5);
      expect(calc1.session_count).toBe(2);
      expect(calc1.remaining_km).toBe(624.5);
      expect(calc1.alert_status).toBe('good');
      expect(calc1.percent_used).toBe(11); // 75.5 / 700 * 100 ~ 11%
    });

    it('segnala warning quando la scarpa raggiunge l\'85% della soglia configurata', () => {
      const shoeNearLimit = {
        ...sampleShoes[0],
        initial_km: 600,
        alert_km: 700
      };
      // 600 + 25.5 = 625.5 km / 700 = 89.3% -> warning
      const calc = calculateShoeMileage(shoeNearLimit, mockSessionLogs, mockActivities);
      expect(calc.alert_status).toBe('warning');
      expect(calc.is_warning).toBe(true);
      expect(calc.is_exceeded).toBe(false);
    });

    it('segnala exceeded quando la scarpa supera la soglia x km e consiglia dismissione', () => {
      const shoeExceeded = {
        ...sampleShoes[0],
        initial_km: 680,
        alert_km: 700
      };
      // 680 + 25.5 = 705.5 km / 700 = 100.8% -> exceeded
      const calc = calculateShoeMileage(shoeExceeded, mockSessionLogs, mockActivities);
      expect(calc.total_km).toBe(705.5);
      expect(calc.alert_status).toBe('exceeded');
      expect(calc.is_exceeded).toBe(true);
      expect(calc.remaining_km).toBe(0);
      expect(calc.recommendation).toContain('cambiare scarpe');
    });
  });

  describe('formatShoeAlert', () => {
    it('genera il messaggio formattato di allerta per scarpe oltre soglia', () => {
      const alertMsg = formatShoeAlert({
        name: 'Nike Pegasus 40',
        total_km: 710,
        alert_km: 700,
        is_exceeded: true
      });
      expect(alertMsg).toContain('Nike Pegasus 40');
      expect(alertMsg).toContain('710');
      expect(alertMsg).toContain('700');
      expect(alertMsg).toContain('sostituire');
    });
  });

  describe('CRUD e gestione scarpe in fallback / mock', () => {
    it('getMockShoes restituisce una lista coerente con tipologie e soglie di alert', () => {
      const mocks = getMockShoes();
      expect(mocks.length).toBeGreaterThanOrEqual(3);
      expect(mocks[0].alert_km).toBeGreaterThan(0);
      expect(mocks[0].default_for_types).toBeDefined();
    });

    it('le scarpe mock hanno soglie di alert configurate e distinte', () => {
      const mocks = getMockShoes();
      mocks.forEach(m => {
        expect(m.name).toBeDefined();
        expect(m.alert_km).toBeGreaterThanOrEqual(500);
        expect(m.is_active).toBe(true);
      });
    });
  });
});

describe('shoesService - Funzioni Pure e Data Layer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getShoeWearStatus', () => {
    it('segnala stato ottimale sotto 450 km', () => {
      const res = getShoeWearStatus(250);
      expect(res.status).toBe('optimal');
      expect(res.color).toBe('emerald');
      expect(res.isWornOut).toBe(false);
      expect(res.percent).toBe(Math.round((250 / SHOE_WEAR_THRESHOLD_KM) * 100));
    });

    it('segnala usura avanzata tra 450 e 650 km', () => {
      const res = getShoeWearStatus(520);
      expect(res.status).toBe('warning');
      expect(res.color).toBe('amber');
      expect(res.isWornOut).toBe(false);
    });

    it('segnala da sostituire e isWornOut a 650 km o più', () => {
      const res = getShoeWearStatus(680);
      expect(res.status).toBe('replace');
      expect(res.color).toBe('rose');
      expect(res.isWornOut).toBe(true);
      expect(res.percent).toBe(100);
    });

    it('gestisce valori null, zero o non validi', () => {
      const res = getShoeWearStatus(null);
      expect(res.status).toBe('optimal');
      expect(res.percent).toBe(0);
    });
  });

  describe('formatShoeRole', () => {
    it('formatta correttamente i ruoli standard', () => {
      expect(formatShoeRole('daily')).toContain('Daily');
      expect(formatShoeRole('dynamic')).toContain('Tempo');
      expect(formatShoeRole('race')).toContain('Race');
      expect(formatShoeRole('other')).toBe('Uso Generale');
    });
  });

  describe('calculateShoeMileageFromLogs', () => {
    it('calcola correttamente i km cumulativi da activities collegate', () => {
      const shoes = [
        { id: 'sh-1', name: 'Pegasus', start_date: '2026-01-01' },
        { id: 'sh-2', name: 'Vaporfly', start_date: '2026-02-01' }
      ];

      const activities = [
        { id: 'act-1', distance_m: 10000 }, // 10.0 km
        { id: 'act-2', distance_m: 15500 }, // 15.5 km
        { id: 'act-3', distance_m: 5000 }   // 5.0 km
      ];

      const sessionLogs = [
        { date: '2026-10-01', shoe_id: 'sh-1', activity_id: 'act-1' },
        { date: '2026-10-03', shoe_id: 'sh-1', activity_id: 'act-2' },
        { date: '2026-10-05', shoe_id: 'sh-2', activity_id: 'act-3' }
      ];

      const map = calculateShoeMileageFromLogs(shoes, sessionLogs, activities);
      expect(map.get('sh-1').km).toBe(25.5);
      expect(map.get('sh-1').sessionsCount).toBe(2);
      expect(map.get('sh-1').lastUsed).toBe('2026-10-03');

      expect(map.get('sh-2').km).toBe(5.0);
      expect(map.get('sh-2').sessionsCount).toBe(1);
    });

    it('fallback su distance_km in session_log se activity_id non presente', () => {
      const shoes = [{ id: 'sh-1', name: 'Pegasus' }];
      const sessionLogs = [{ date: '2026-10-01', shoe_id: 'sh-1', distance_km: 12.4 }];
      const map = calculateShoeMileageFromLogs(shoes, sessionLogs, []);
      expect(map.get('sh-1').km).toBe(12.4);
    });
  });

  describe('CRUD e incrementShoeMileage su Supabase', () => {
    const mockUser = { id: 'usr-999' };

    it('getAthleteShoes arricchisce le scarpe con wear status', async () => {
      supabase.auth.getUser.mockResolvedValue({ data: { user: mockUser } });
      const mockSelect = vi.fn().mockReturnThis();
      const mockEq = vi.fn().mockReturnThis();
      const mockOrder1 = vi.fn().mockReturnThis();
      const mockOrder2 = vi.fn().mockResolvedValue({
        data: [{ id: 'sh-1', name: 'Ghost', km_total: 500, is_active: true }],
        error: null
      });

      supabase.from.mockReturnValue({
        select: mockSelect,
        eq: mockEq,
        order: mockOrder1
      });
      mockOrder1.mockReturnValue({ order: mockOrder2 });

      const list = await getAthleteShoes();
      expect(list).toHaveLength(1);
      expect(list[0].wear.status).toBe('warning');
      expect(list[0].km_total).toBe(500);
    });

    it('createShoe inserisce la scarpa con km iniziali e wear calcolato', async () => {
      supabase.auth.getUser.mockResolvedValue({ data: { user: mockUser } });
      const mockInsert = vi.fn().mockReturnThis();
      const mockSelect = vi.fn().mockReturnThis();
      const mockSingle = vi.fn().mockResolvedValue({
        data: { id: 'new-sh', name: 'Boston 12', role: 'dynamic', km_total: 0 },
        error: null
      });

      supabase.from.mockReturnValue({
        insert: mockInsert,
        select: mockSelect,
        single: mockSingle
      });

      const res = await createShoe({ name: 'Boston 12', role: 'dynamic' });
      expect(res.id).toBe('new-sh');
      expect(res.wear.status).toBe('optimal');
    });

    it('createShoe solleva errore se manca il nome', async () => {
      supabase.auth.getUser.mockResolvedValue({ data: { user: mockUser } });
      await expect(createShoe({ name: '  ' })).rejects.toThrow('nome della scarpa è obbligatorio');
    });

    it('incrementShoeMileage incrementa il totale km della scarpa', async () => {
      supabase.auth.getUser.mockResolvedValue({ data: { user: mockUser } });

      // Prima query: recupera valore attuale
      const mockSelect = vi.fn().mockReturnThis();
      const mockEq1 = vi.fn().mockReturnThis();
      const mockEq2 = vi.fn().mockReturnThis();
      const mockMaybeSingle = vi.fn().mockResolvedValue({
        data: { id: 'sh-1', km_total: 100 },
        error: null
      });

      // Seconda query: update
      const mockUpdate = vi.fn().mockReturnThis();
      const mockUpdEq1 = vi.fn().mockReturnThis();
      const mockUpdEq2 = vi.fn().mockReturnThis();
      const mockUpdSelect = vi.fn().mockReturnThis();
      const mockUpdSingle = vi.fn().mockResolvedValue({
        data: { id: 'sh-1', km_total: 112.5 },
        error: null
      });

      let callCount = 0;
      supabase.from.mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return {
            select: mockSelect,
            eq: mockEq1
          };
        }
        return {
          update: mockUpdate
        };
      });
      mockEq1.mockReturnValue({ eq: mockEq2 });
      mockEq2.mockReturnValue({ maybeSingle: mockMaybeSingle });

      mockUpdate.mockReturnValue({ eq: mockUpdEq1 });
      mockUpdEq1.mockReturnValue({ eq: mockUpdEq2 });
      mockUpdEq2.mockReturnValue({ select: mockUpdSelect });
      mockUpdSelect.mockReturnValue({ single: mockUpdSingle });

      const updated = await incrementShoeMileage('sh-1', 12.5);
      expect(updated).not.toBeNull();
      expect(updated.km_total).toBe(112.5);
      expect(mockUpdate).toHaveBeenCalledWith({ km_total: 112.5 });
    });
  });
});
