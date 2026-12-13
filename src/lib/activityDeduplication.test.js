import { describe, it, expect } from 'vitest';
import {
  getTimestampMs,
  getDistanceMeters,
  areActivitiesDuplicate,
  findDuplicateActivity,
  deduplicateActivitiesList
} from './activityDeduplication';

describe('Algoritmo di Deduplicazione Attività Multi-Fonte (Task 9.2 - Intervals vs Strava)', () => {
  describe('Parsing di Base & Normalizzazione', () => {
    it('getTimestampMs converte correttamente stringhe ISO, oggetti Date ed epoch', () => {
      const iso = '2026-10-20T07:15:00.000Z';
      const expected = new Date(iso).getTime();

      expect(getTimestampMs(iso)).toBe(expected);
      expect(getTimestampMs(new Date(iso))).toBe(expected);
      expect(getTimestampMs(expected)).toBe(expected);
      expect(getTimestampMs(null)).toBe(0);
      expect(getTimestampMs('invalid-date')).toBe(0);
    });

    it('getDistanceMeters estrae correttamente i metri da varie proprietà', () => {
      expect(getDistanceMeters({ distance_m: 10450 })).toBe(10450);
      expect(getDistanceMeters({ distance: 10450 })).toBe(10450);
      expect(getDistanceMeters({ distance_km: 10.45 })).toBe(10450);
      expect(getDistanceMeters(null)).toBe(0);
      expect(getDistanceMeters({})).toBe(0);
    });
  });

  describe('areActivitiesDuplicate (Finestra Temporale ±5 min e Distanza ±100m)', () => {
    const baseAct = {
      id: 'i100',
      source: 'intervals',
      start_ts: '2026-10-20T07:00:00.000Z',
      distance_m: 10000
    };

    it('riconosce come duplicata un\'attività con orario e distanza identici', () => {
      const match = {
        id: 'strava_200',
        source: 'strava',
        start_date: '2026-10-20T07:00:00.000Z',
        distance: 10000
      };
      expect(areActivitiesDuplicate(baseAct, match)).toBe(true);
    });

    it('riconosce come duplicata un\'attività entro ±5 minuti (es. 2 minuti dopo) e ±100m (es. 30m di scarto)', () => {
      const match = {
        id: 'strava_201',
        source: 'strava',
        start_date: '2026-10-20T07:02:00.000Z', // +120 secondi
        distance: 10030                         // +30 metri
      };
      expect(areActivitiesDuplicate(baseAct, match)).toBe(true);
    });

    it('rifiuta come duplicata un\'attività che dista più di 5 minuti (es. 6 minuti dopo)', () => {
      const nonMatchTime = {
        id: 'strava_202',
        source: 'strava',
        start_date: '2026-10-20T07:06:00.000Z', // +360 secondi > 300s
        distance: 10000
      };
      expect(areActivitiesDuplicate(baseAct, nonMatchTime)).toBe(false);
    });

    it('rifiuta come duplicata un\'attività con differenza di distanza oltre i 100 metri (es. 200m di differenza)', () => {
      const nonMatchDist = {
        id: 'strava_203',
        source: 'strava',
        start_date: '2026-10-20T07:01:00.000Z', // +60s (ok)
        distance: 10250                         // +250m (> 100m)
      };
      expect(areActivitiesDuplicate(baseAct, nonMatchDist)).toBe(false);
    });
  });

  describe('findDuplicateActivity', () => {
    it('trova la corrispondenza corretta ed esclude il confronto con se stessa tramite ID', () => {
      const target = {
        id: 'strava_999',
        source: 'strava',
        start_ts: '2026-10-20T07:00:00.000Z',
        distance_m: 8000
      };

      const candidates = [
        { id: 'strava_999', start_ts: '2026-10-20T07:00:00.000Z', distance_m: 8000 }, // Stessa id
        { id: 'i_888', source: 'intervals', start_ts: '2026-10-20T07:01:00.000Z', distance_m: 8020 } // Match duplicato
      ];

      const res = findDuplicateActivity(target, candidates);
      expect(res.isDuplicate).toBe(true);
      expect(res.matchedActivity.id).toBe('i_888');
      expect(res.diffTimeSec).toBe(60);
      expect(res.diffDistanceM).toBe(20);
    });
  });

  describe('deduplicateActivitiesList (Riconciliazione & Priorità ADR-05)', () => {
    it('scarta attività Strava se esiste già la stessa corsa registrata da Intervals.icu', () => {
      const existing = [
        {
          id: 'i_001',
          source: 'intervals',
          start_ts: '2026-10-20T07:00:00.000Z',
          distance_m: 12000,
          load: 85
        }
      ];

      const incoming = [
        {
          id: 'strava_001',
          source: 'strava',
          start_ts: '2026-10-20T07:01:30.000Z',
          distance_m: 12040
        }
      ];

      const result = deduplicateActivitiesList(incoming, existing);

      expect(result.toInsert).toHaveLength(0);
      expect(result.toUpgrade).toHaveLength(0);
      expect(result.toSkip).toHaveLength(1);
      expect(result.toSkip[0].reason).toBe('intervals_priority');
      expect(result.toSkip[0].matchedWith.id).toBe('i_001');
    });

    it('effettua l\'upgrade da Strava a Intervals quando arriva una nuova corsa Intervals per cui esisteva solo Strava', () => {
      const existing = [
        {
          id: 'strava_legacy_001',
          source: 'strava',
          start_ts: '2026-10-20T07:00:00.000Z',
          distance_m: 12000
        }
      ];

      const incoming = [
        {
          id: 'i_new_001',
          source: 'intervals',
          start_ts: '2026-10-20T07:00:20.000Z',
          distance_m: 12010,
          load: 92,
          raw_json: { icu_aerobic_decoupling: 2.1 }
        }
      ];

      const result = deduplicateActivitiesList(incoming, existing);

      expect(result.toInsert).toHaveLength(0);
      expect(result.toUpgrade).toHaveLength(1);
      expect(result.toUpgrade[0].existingId).toBe('strava_legacy_001');
      expect(result.toUpgrade[0].upgradedActivity.id).toBe('i_new_001');
      expect(result.toSkip).toHaveLength(0);
    });

    it('inserisce normalmente attività non duplicate e scarta duplicati nello stesso batch', () => {
      const existing = [];
      const incoming = [
        {
          id: 'i_first',
          source: 'intervals',
          start_ts: '2026-10-20T07:00:00.000Z',
          distance_m: 10000
        },
        {
          id: 'strava_same_batch',
          source: 'strava',
          start_ts: '2026-10-20T07:00:30.000Z',
          distance_m: 10020
        },
        {
          id: 'i_second_different',
          source: 'intervals',
          start_ts: '2026-10-21T07:00:00.000Z',
          distance_m: 8000
        }
      ];

      const result = deduplicateActivitiesList(incoming, existing);

      expect(result.toInsert).toHaveLength(2);
      expect(result.toInsert[0].id).toBe('i_first');
      expect(result.toInsert[1].id).toBe('i_second_different');
      expect(result.toSkip).toHaveLength(1);
      expect(result.toSkip[0].activity.id).toBe('strava_same_batch');
    });
  });
});
