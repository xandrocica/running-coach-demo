import { describe, it, expect, vi, beforeEach } from 'vitest';

// Creiamo il mock di supabase
vi.mock('./supabase', () => {
  const mockUser = { id: 'test-user-123', user_metadata: { strava_athlete_id: 999999 } };
  return {
    supabase: {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: mockUser } }),
        getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: 'fake-token' } } })
      },
      from: vi.fn()
    }
  };
});

import { supabase } from './supabase';
import {
  getV0Baseline,
  setManualV0Baseline,
  getAthleteProfile,
  updateAthleteProfile
} from './selfCoaching';

describe('Profilo Atleta & Baseline V0 (Task 1.1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('setManualV0Baseline rifiuta valori non validi o negativi', async () => {
    await expect(setManualV0Baseline(0, 'user-1')).rejects.toThrow();
    await expect(setManualV0Baseline(-15, 'user-1')).rejects.toThrow();
    await expect(setManualV0Baseline('abc', 'user-1')).rejects.toThrow();
  });

  it('setManualV0Baseline salva il valore in athlete_settings e in baseline', async () => {
    const upsertMock = vi.fn().mockResolvedValue({ error: null });
    const insertMock = vi.fn().mockResolvedValue({ error: null });

    supabase.from.mockImplementation((table) => {
      if (table === 'athlete_settings') {
        return { upsert: upsertMock };
      }
      if (table === 'baseline') {
        return { insert: insertMock };
      }
      return {};
    });

    const result = await setManualV0Baseline(42.5, 'user-123');

    expect(result).toBe(42.5);
    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-123',
        manual_baseline_km: 42.5
      }),
      { onConflict: 'user_id' }
    );
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-123',
        v0_km: 42.5,
        method_note: 'Impostazione manuale profilo atleta'
      })
    );
  });

  it('getV0Baseline restituisce manual_baseline_km da athlete_settings come fallback quando non ci sono 4 settimane calcolabili', async () => {
    supabase.from.mockImplementation((table) => {
      if (table === 'baseline') {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null })
                })
              })
            })
          })
        };
      }
      if (table === 'activities') {
        return {
          select: () => ({
            eq: () => ({
              gte: () => ({
                order: vi.fn().mockResolvedValue({ data: [], error: null })
              })
            })
          })
        };
      }
      if (table === 'weekly_review') {
        return {
          select: () => ({
            eq: () => ({
              gte: vi.fn().mockResolvedValue({ data: [], error: null })
            })
          })
        };
      }
      if (table === 'athlete_settings') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { manual_baseline_km: 38.0 },
                error: null
              })
            })
          })
        };
      }
      return {};
    });

    const v0 = await getV0Baseline('user-123');
    expect(v0).toBe(38.0);
  });

  it('getAthleteProfile recupera e unifica le impostazioni da athlete_settings', async () => {
    supabase.from.mockImplementation((table) => {
      if (table === 'athlete_settings') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  user_id: 'user-123',
                  intervals_athlete_id: 'i12345',
                  intervals_api_key: 'secret-key',
                  resting_hr: 52,
                  max_hr: 185,
                  threshold_hr: 168,
                  pace_min: '04:30',
                  pace_max: '05:00',
                  pb_half_marathon: '01:38:00',
                  weekly_sessions: 4,
                  manual_baseline_km: 45.0
                },
                error: null
              })
            })
          })
        };
      }
      if (table === 'user_profile') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null })
            })
          })
        };
      }
      return {};
    });

    const profile = await getAthleteProfile('user-123');
    expect(profile.intervals_athlete_id).toBe('i12345');
    expect(profile.resting_hr).toBe(52);
    expect(profile.threshold_hr).toBe(168);
    expect(profile.manual_baseline_km).toBe(45.0);
    expect(profile.weekly_sessions).toBe(4);
  });

  it('updateAthleteProfile salva su athlete_settings e sincronizza user_profile', async () => {
    const upsertSettingsMock = vi.fn().mockResolvedValue({ error: null });
    const upsertProfileMock = vi.fn().mockResolvedValue({ error: null });
    const insertBaselineMock = vi.fn().mockResolvedValue({ error: null });

    supabase.from.mockImplementation((table) => {
      if (table === 'athlete_settings') {
        return { upsert: upsertSettingsMock };
      }
      if (table === 'user_profile') {
        return { upsert: upsertProfileMock };
      }
      if (table === 'baseline') {
        return { insert: insertBaselineMock };
      }
      return {};
    });

    await updateAthleteProfile({
      resting_hr: 50,
      threshold_hr: 165,
      manual_baseline_km: 40.0
    }, 'user-123');

    expect(upsertSettingsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-123',
        resting_hr: 50,
        threshold_hr: 165,
        manual_baseline_km: 40.0
      }),
      { onConflict: 'user_id' }
    );
    expect(upsertProfileMock).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-123',
        resting_hr: 50,
        threshold_hr: 165
      }),
      { onConflict: 'user_id' }
    );
    expect(insertBaselineMock).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-123',
        v0_km: 40.0
      })
    );
  });
});
