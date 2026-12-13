import { describe, it, expect, vi, beforeEach } from 'vitest';
import { 
  validatePhaseDates, 
  getActivePhase, 
  formatPhaseRulesMode,
  getPhasesList,
  createPhase,
  updatePhase,
  deletePhase
} from './phasesService';
import { supabase } from './supabase';

vi.mock('./supabase', () => ({
  supabase: {
    auth: {
      getUser: vi.fn()
    },
    from: vi.fn()
  }
}));

describe('phasesService - Pure Functions & Data Layer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('validatePhaseDates', () => {
    it('valida con successo date ISO corrette', () => {
      const res = validatePhaseDates('2026-10-01', '2026-10-31');
      expect(res.valid).toBe(true);
      expect(res.error).toBeUndefined();
    });

    it('fallisce se manca una o entrambe le date', () => {
      expect(validatePhaseDates('', '2026-10-31').valid).toBe(false);
      expect(validatePhaseDates('2026-10-01', null).valid).toBe(false);
    });

    it('fallisce con formato non ISO', () => {
      expect(validatePhaseDates('01/10/2026', '2026-10-31').valid).toBe(false);
    });

    it('fallisce se startDate > endDate', () => {
      const res = validatePhaseDates('2026-11-01', '2026-10-15');
      expect(res.valid).toBe(false);
      expect(res.error).toContain('non può essere successiva');
    });
  });

  describe('getActivePhase', () => {
    const samplePhases = [
      { id: 'p1', name: 'Base 1', start_date: '2026-09-01', end_date: '2026-09-28', rules_mode: 'full' },
      { id: 'p2', name: 'Specific Taper', start_date: '2026-09-29', end_date: '2026-10-15', rules_mode: 'only_reductions' },
      { id: 'p3', name: 'Costruzione Autunnale', start_date: '2026-10-16', end_date: '2026-11-30', rules_mode: 'full' }
    ];

    it('trova correttamente la fase attiva per la data target', () => {
      const active = getActivePhase(samplePhases, '2026-10-05');
      expect(active).not.toBeNull();
      expect(active.id).toBe('p2');
      expect(active.name).toBe('Specific Taper');
    });

    it('ritorna null se la data non ricade in alcuna fase', () => {
      const active = getActivePhase(samplePhases, '2027-01-01');
      expect(active).toBeNull();
    });

    it('gestisce array vuoto o non definito', () => {
      expect(getActivePhase([], '2026-10-05')).toBeNull();
      expect(getActivePhase(null, '2026-10-05')).toBeNull();
    });
  });

  describe('formatPhaseRulesMode', () => {
    it('restituisce i metadati per only_reductions', () => {
      const meta = formatPhaseRulesMode('only_reductions');
      expect(meta.label).toBe('Solo Riduzioni');
      expect(meta.isShield).toBe(true);
      expect(meta.badgeColor).toBe('amber');
    });

    it('restituisce i metadati per full', () => {
      const meta = formatPhaseRulesMode('full');
      expect(meta.label).toBe('Regole Complete');
      expect(meta.isShield).toBe(false);
      expect(meta.badgeColor).toBe('emerald');
    });
  });

  describe('CRUD Operations su Supabase', () => {
    const mockUser = { id: 'usr-123' };

    it('getPhasesList recupera la lista delle fasi ordinate', async () => {
      supabase.auth.getUser.mockResolvedValue({ data: { user: mockUser } });
      const mockSelect = vi.fn().mockReturnThis();
      const mockEq = vi.fn().mockReturnThis();
      const mockOrder = vi.fn().mockResolvedValue({
        data: [{ id: 'p1', name: 'Fase Test' }],
        error: null
      });

      supabase.from.mockReturnValue({
        select: mockSelect,
        eq: mockEq,
        order: mockOrder
      });

      const list = await getPhasesList();
      expect(list).toHaveLength(1);
      expect(list[0].name).toBe('Fase Test');
    });

    it('createPhase inserisce una nuova fase con parametri validi', async () => {
      supabase.auth.getUser.mockResolvedValue({ data: { user: mockUser } });
      const mockInsert = vi.fn().mockReturnThis();
      const mockSelect = vi.fn().mockReturnThis();
      const mockSingle = vi.fn().mockResolvedValue({
        data: { id: 'new-p', name: 'Nuova Fase', rules_mode: 'only_reductions' },
        error: null
      });

      supabase.from.mockReturnValue({
        insert: mockInsert,
        select: mockSelect,
        single: mockSingle
      });

      const res = await createPhase({
        name: 'Nuova Fase',
        start_date: '2026-11-01',
        end_date: '2026-11-30',
        rules_mode: 'only_reductions'
      });

      expect(res.id).toBe('new-p');
      expect(mockInsert).toHaveBeenCalledWith(expect.objectContaining({
        user_id: 'usr-123',
        name: 'Nuova Fase',
        rules_mode: 'only_reductions'
      }));
    });

    it('createPhase lancia errore se date non valide', async () => {
      supabase.auth.getUser.mockResolvedValue({ data: { user: mockUser } });
      await expect(createPhase({
        name: 'Errata',
        start_date: '2026-12-01',
        end_date: '2026-11-01'
      })).rejects.toThrow('non può essere successiva');
    });

    it('deletePhase cancella la fase specificata', async () => {
      supabase.auth.getUser.mockResolvedValue({ data: { user: mockUser } });
      const mockDelete = vi.fn().mockReturnThis();
      const mockEq1 = vi.fn().mockReturnThis();
      const mockEq2 = vi.fn().mockResolvedValue({ error: null });

      supabase.from.mockReturnValue({
        delete: mockDelete,
        eq: mockEq1
      });
      mockEq1.mockReturnValue({ eq: mockEq2 });

      const ok = await deletePhase('p1');
      expect(ok).toBe(true);
    });
  });
});
