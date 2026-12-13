import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./supabase', () => {
  const mockUser = { id: 'user-daily-789' };
  return {
    supabase: {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: mockUser } })
      },
      from: vi.fn()
    }
  };
});

import { supabase } from './supabase';
import { aggregateDailyFeed, getDailyLogFeed } from './selfCoaching';

describe('Aggregazione Feed Cronologico Diario (Task 1.3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const sampleDailyLogs = [
    {
      date: '2026-10-07',
      sleep_q: 4,
      legs: 3,
      energy: 4,
      pain_level: 2,
      pain_zone: 'tibiale',
      pain_alters_gait: false,
      note: 'Fastidio leggero appena sveglio, sparito dopo colazione.'
    },
    {
      date: '2026-10-06',
      sleep_q: 5,
      legs: 5,
      energy: 5,
      pain_level: 0,
      note: ''
    }
  ];

  const sampleDecisions = [
    {
      date: '2026-10-07',
      suggested_color: 'yellow',
      suggested_action: 'Riduci qualità',
      user_decision: 'Modifico a corsa facile',
      user_note: 'Preferisco non rischiare sul tibiale.',
      reasons_json: ['Sensazioni gambe medie', 'Dolore 2/10']
    }
  ];

  const sampleSessionLogs = [
    {
      id: 'sess-1',
      date: '2026-10-07',
      activity_id: 'act-101',
      session_type: 'facile',
      rpe: 4,
      warmup_ok: true,
      completed: true,
      shoe_id: 'shoe-1',
      note: 'Ottime sensazioni dopo il riscaldamento.'
    },
    {
      id: 'sess-2',
      date: '2026-10-05',
      session_type: 'ripetute',
      rpe: 8,
      warmup_ok: true,
      completed: true,
      shoe_id: 'shoe-2',
      note: 'Sessione dura ma chiusa nei target.'
    }
  ];

  const sampleActivities = [
    {
      id: 'act-101',
      distance_m: 8500,
      moving_s: 2600,
      avg_hr: 142,
      avg_pace_s_km: 305,
      load: 45
    }
  ];

  const sampleShoes = [
    { id: 'shoe-1', name: 'Nike Pegasus 40' },
    { id: 'shoe-2', name: 'Vaporfly 3' }
  ];

  it('aggregateDailyFeed raggruppa correttamente per data in ordine decrescente', () => {
    const feed = aggregateDailyFeed({
      dailyLogs: sampleDailyLogs,
      decisions: sampleDecisions,
      sessionLogs: sampleSessionLogs,
      activities: sampleActivities,
      shoes: sampleShoes,
      filter: 'all'
    });

    expect(feed.length).toBe(3); // 2026-10-07, 2026-10-06, 2026-10-05
    expect(feed[0].date).toBe('2026-10-07');
    expect(feed[1].date).toBe('2026-10-06');
    expect(feed[2].date).toBe('2026-10-05');

    // Verifica unione dati del 2026-10-07
    const oct7 = feed[0];
    expect(oct7.morning).toBeDefined();
    expect(oct7.morning.note).toContain('Fastidio leggero');
    expect(oct7.decision).toBeDefined();
    expect(oct7.decision.user_note).toContain('non rischiare sul tibiale');
    expect(oct7.sessions.length).toBe(1);
    expect(oct7.sessions[0].note).toContain('Ottime sensazioni');
    expect(oct7.sessions[0].shoe_name).toBe('Nike Pegasus 40');
    expect(oct7.sessions[0].activity.distance_km).toBe(8.5);
    expect(oct7.hasNotes).toBe(true);
  });

  it('identifica correttamente hasNotes e hasPain', () => {
    const feed = aggregateDailyFeed({
      dailyLogs: [
        { date: '2026-10-01', pain_level: 4, note: null }
      ],
      decisions: [],
      sessionLogs: []
    });

    expect(feed[0].hasPain).toBe(true);
    expect(feed[0].hasNotes).toBe(false);
  });

  it('filtra per solo note (filter = "notes")', () => {
    const feed = aggregateDailyFeed({
      dailyLogs: sampleDailyLogs,
      decisions: sampleDecisions,
      sessionLogs: sampleSessionLogs,
      filter: 'notes'
    });

    // 2026-10-06 non ha note, 2026-10-07 e 2026-10-05 ne hanno
    expect(feed.map(d => d.date)).toEqual(['2026-10-07', '2026-10-05']);
  });

  it('filtra per solo sessioni (filter = "sessions")', () => {
    const feed = aggregateDailyFeed({
      dailyLogs: sampleDailyLogs,
      decisions: sampleDecisions,
      sessionLogs: sampleSessionLogs,
      filter: 'sessions'
    });

    expect(feed.map(d => d.date)).toEqual(['2026-10-07', '2026-10-05']);
  });

  it('getDailyLogFeed effettua le query necessarie su Supabase', async () => {
    const mockQueryBuilder = (data) => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data, error: null })
    });

    supabase.from.mockImplementation((table) => {
      if (table === 'daily_log') return mockQueryBuilder(sampleDailyLogs);
      if (table === 'decisions') return mockQueryBuilder(sampleDecisions);
      if (table === 'session_log') return mockQueryBuilder(sampleSessionLogs);
      if (table === 'activities') return mockQueryBuilder(sampleActivities);
      if (table === 'shoes') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockResolvedValue({ data: sampleShoes, error: null })
        };
      }
      return {};
    });

    const feed = await getDailyLogFeed({ userId: 'user-daily-789', limit: 10 });

    expect(supabase.from).toHaveBeenCalledWith('daily_log');
    expect(supabase.from).toHaveBeenCalledWith('decisions');
    expect(supabase.from).toHaveBeenCalledWith('session_log');
    expect(supabase.from).toHaveBeenCalledWith('activities');
    expect(supabase.from).toHaveBeenCalledWith('shoes');
    expect(feed.length).toBeGreaterThan(0);
    expect(feed[0].date).toBe('2026-10-07');
  });
});
