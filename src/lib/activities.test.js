import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./supabase', () => {
  const mockUser = { id: 'test-user-456' };
  return {
    supabase: {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: mockUser } }),
      },
      from: vi.fn()
    }
  };
});

import { supabase } from './supabase';
import { normalizeActivity, getUnifiedActivities } from './selfCoaching';

describe('Unificazione Attività (Task 1.2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('normalizeActivity mappa correttamente un record nativo da Intervals.icu', () => {
    const rawIntervals = {
      id: 'i987654',
      user_id: 'test-user-456',
      source: 'intervals',
      start_ts: '2026-10-06T07:15:00.000Z',
      type: 'Run',
      distance_m: 10500,
      moving_s: 3150,
      avg_hr: 148,
      avg_pace_s_km: 300,
      load: 65.5,
      raw_json: {
        name: 'Corsa Facile Z2',
        icu_aerobic_decoupling: 2.3,
        total_elevation_gain: 75,
        max_heartrate: 162
      },
      created_at: '2026-10-06T08:30:00.000Z'
    };

    const normalized = normalizeActivity(rawIntervals);

    expect(normalized).toBeDefined();
    expect(normalized.id).toBe('i987654');
    expect(normalized.source).toBe('intervals');
    expect(normalized.name).toBe('Corsa Facile Z2');
    expect(normalized.distance).toBe(10500);
    expect(normalized.distance_km).toBe(10.5);
    expect(normalized.moving_time).toBe(3150);
    expect(normalized.average_heartrate).toBe(148);
    expect(normalized.max_heartrate).toBe(162);
    expect(normalized.load).toBe(65.5);
    expect(normalized.icu_aerobic_decoupling).toBe(2.3);
    expect(normalized.elevation_gain).toBe(75);
    expect(normalized.average_speed).toBeCloseTo(3.33, 1);
  });

  it('normalizeActivity gestisce correttamente un record proveniente da Strava', () => {
    const rawStrava = {
      id: 1234567890,
      user_id: 'test-user-456',
      strava_athlete_id: 88888,
      name: 'Morning Tempo Run',
      distance: 8200,
      moving_time: 2400,
      elapsed_time: 2450,
      type: 'Run',
      start_date: '2026-10-05T06:30:00.000Z',
      average_speed: 3.416,
      max_speed: 4.8,
      average_heartrate: 156.4,
      max_heartrate: 174,
      raw_data: {
        name: 'Morning Tempo Run',
        total_elevation_gain: 45
      }
    };

    const normalized = normalizeActivity(rawStrava);

    expect(normalized).toBeDefined();
    expect(normalized.id).toBe('1234567890');
    expect(normalized.source).toBe('strava');
    expect(normalized.name).toBe('Morning Tempo Run');
    expect(normalized.distance).toBe(8200);
    expect(normalized.distance_km).toBe(8.2);
    expect(normalized.moving_time).toBe(2400);
    expect(normalized.average_heartrate).toBe(156);
    expect(normalized.max_heartrate).toBe(174);
    expect(normalized.average_speed).toBeCloseTo(3.416, 2);
  });

  it('getUnifiedActivities interroga la tabella activities ordinando per start_ts DESC', async () => {
    const mockActivities = [
      {
        id: 'act-1',
        user_id: 'test-user-456',
        source: 'intervals',
        start_ts: '2026-10-07T08:00:00Z',
        distance_m: 12000,
        moving_s: 3600,
        type: 'Run'
      }
    ];

    const rangeMock = vi.fn().mockResolvedValue({ data: mockActivities, error: null });
    const orderMock = vi.fn().mockReturnValue({ range: rangeMock });
    const eqMock = vi.fn().mockReturnValue({ order: orderMock });
    const selectMock = vi.fn().mockReturnValue({ eq: eqMock });

    supabase.from.mockImplementation((table) => {
      if (table === 'activities') {
        return { select: selectMock };
      }
      return {};
    });

    const result = await getUnifiedActivities({ limit: 10, offset: 0, userId: 'test-user-456' });

    expect(supabase.from).toHaveBeenCalledWith('activities');
    expect(selectMock).toHaveBeenCalledWith('*');
    expect(eqMock).toHaveBeenCalledWith('user_id', 'test-user-456');
    expect(orderMock).toHaveBeenCalledWith('start_ts', { ascending: false });
    expect(rangeMock).toHaveBeenCalledWith(0, 9);
    expect(result.length).toBe(1);
    expect(result[0].id).toBe('act-1');
    expect(result[0].distance_km).toBe(12.0);
  });

  it('getUnifiedActivities effettua fallback su strava_activities se activities è vuota', async () => {
    const mockStravaActivities = [
      {
        id: 99999,
        user_id: 'test-user-456',
        name: 'Corsa Parco',
        distance: 5000,
        moving_time: 1500,
        start_date: '2026-10-04T09:00:00Z',
        average_speed: 3.33
      }
    ];

    supabase.from.mockImplementation((table) => {
      if (table === 'activities') {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                range: vi.fn().mockResolvedValue({ data: [], error: null })
              })
            })
          })
        };
      }
      if (table === 'strava_activities') {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                range: vi.fn().mockResolvedValue({ data: mockStravaActivities, error: null })
              })
            })
          })
        };
      }
      return {};
    });

    const result = await getUnifiedActivities({ limit: 10, offset: 0, userId: 'test-user-456' });

    expect(result.length).toBe(1);
    expect(result[0].id).toBe('99999');
    expect(result[0].name).toBe('Corsa Parco');
    expect(result[0].distance_km).toBe(5.0);
  });
});
