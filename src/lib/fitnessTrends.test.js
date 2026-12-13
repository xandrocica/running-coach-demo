import { describe, it, expect } from 'vitest';
import {
  interpretFormZone,
  calculateBanisterMetrics,
  generateFitnessSummary,
  getMockFitnessTrends
} from './fitnessTrends';

describe('Modulo Fitness Trends (CTL, ATL, TSB)', () => {
  describe('interpretFormZone', () => {
    it('dovrebbe classificare TSB > +15 come freshness', () => {
      const res = interpretFormZone(20);
      expect(res.zone).toBe('freshness');
      expect(res.label).toContain('Riposo');
    });

    it('dovrebbe classificare TSB tra -10 e +5 come optimal (forma gara)', () => {
      expect(interpretFormZone(0).zone).toBe('optimal');
      expect(interpretFormZone(-5).zone).toBe('optimal');
      expect(interpretFormZone(5).zone).toBe('optimal');
      expect(interpretFormZone(-10).zone).toBe('optimal');
    });

    it('dovrebbe classificare TSB tra -30 e -10 come productive (carico)', () => {
      expect(interpretFormZone(-15).zone).toBe('productive');
      expect(interpretFormZone(-28).zone).toBe('productive');
      expect(interpretFormZone(-30).zone).toBe('productive');
    });

    it('dovrebbe classificare TSB < -30 come risk (sovraccarico)', () => {
      expect(interpretFormZone(-35).zone).toBe('risk');
      expect(interpretFormZone(-50).zone).toBe('risk');
      expect(interpretFormZone(-31).zone).toBe('risk');
    });
  });

  describe('calculateBanisterMetrics', () => {
    it('dovrebbe calcolare correttamente il rolling average per un carico costante', () => {
      const dailyLoads = [
        { date: '2026-10-01', load: 50 },
        { date: '2026-10-02', load: 50 },
        { date: '2026-10-03', load: 50 }
      ];

      const res = calculateBanisterMetrics(dailyLoads, 50, 50);
      expect(res).toHaveLength(3);

      // Se partiamo da CTL 50 e ATL 50 con carico 50, rimangono stabili
      expect(res[0].ctl).toBe(50);
      expect(res[0].atl).toBe(50);
      expect(res[0].tsb).toBe(0);
      expect(res[0].formZone).toBe('optimal');
    });

    it('dovrebbe riflettere il picco di fatica acuta ATL quando il carico sale bruscamente', () => {
      const dailyLoads = [
        { date: '2026-10-01', load: 120 }
      ];

      const res = calculateBanisterMetrics(dailyLoads, 40, 40);
      // TSB iniziale = 40 - 40 = 0
      expect(res[0].tsb).toBe(0);
      // Nuovo CTL: 40 + (120 - 40) / 42 = 40 + 1.9 = 41.9
      expect(res[0].ctl).toBeCloseTo(41.9, 1);
      // Nuovo ATL: 40 + (120 - 40) / 7 = 40 + 11.4 = 51.4
      expect(res[0].atl).toBeCloseTo(51.4, 1);
    });
  });

  describe('generateFitnessSummary e getMockFitnessTrends', () => {
    it('dovrebbe generare una sintesi azionabile coerente da una serie', () => {
      const mock = getMockFitnessTrends(30);
      expect(mock.series.length).toBeGreaterThan(25);
      expect(mock.summary.currentCtl).toBeGreaterThan(0);
      expect(mock.summary.currentAtl).toBeGreaterThan(0);
      expect(mock.summary.actionableAdvice).toBeTruthy();
      expect(mock.summary.currentZone).toBeDefined();
    });
  });
});
