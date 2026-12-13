import { describe, it, expect } from 'vitest';
import {
  detectMissedKeySession,
  resolveMissedSessionPlan
} from './missedSessionHelper';

describe('Missed Key Session Guardrail (Task 3)', () => {
  const todayStr = '2026-11-08';
  const yesterdayStr = '2026-11-07';

  it('rileva se ieri era programmata una seduta chiave non svolta', () => {
    const plannedSessions = [
      {
        id: 'sess-1',
        date: yesterdayStr,
        type: 'lungo',
        target_km: 18,
        is_key_session: true,
        description: 'Lungo 18 km'
      },
      {
        id: 'sess-2',
        date: todayStr,
        type: 'facile',
        target_km: 8,
        is_key_session: false,
        description: 'Corsa Facile 8 km'
      }
    ];

    const completedMap = {}; // Nessuna seduta completata ieri

    const detected = detectMissedKeySession(plannedSessions, completedMap, todayStr);
    expect(detected).not.toBeNull();
    expect(detected.id).toBe('sess-1');
    expect(detected.type).toBe('lungo');
  });

  it('non rileva nulla se la seduta chiave di ieri è stata completata', () => {
    const plannedSessions = [
      {
        id: 'sess-1',
        date: yesterdayStr,
        type: 'soglia',
        target_km: 10,
        is_key_session: true
      }
    ];

    const completedMap = {
      'sess-1': { id: 'act-100', distance: 10000 }
    };

    const detected = detectMissedKeySession(plannedSessions, completedMap, todayStr);
    expect(detected).toBeNull();
  });

  it('non segnala come seduta chiave una corsa facile o di riposo saltata', () => {
    const plannedSessions = [
      {
        id: 'sess-1',
        date: yesterdayStr,
        type: 'facile',
        target_km: 6,
        is_key_session: false
      }
    ];

    const completedMap = {};
    const detected = detectMissedKeySession(plannedSessions, completedMap, todayStr);
    expect(detected).toBeNull();
  });

  it('genera il piano di recupero corretto per RECOVER_TODAY', () => {
    const missed = {
      id: 'sess-1',
      date: yesterdayStr,
      type: 'lungo',
      target_km: 16
    };
    const todaySession = {
      id: 'sess-2',
      date: todayStr,
      type: 'facile',
      target_km: 7
    };

    const resolution = resolveMissedSessionPlan({
      action: 'RECOVER_TODAY',
      missedSession: missed,
      todaySession,
      todayDate: todayStr
    });

    expect(resolution.type).toBe('RECOVER_TODAY');
    expect(resolution.sessionToUpdate.id).toBe('sess-1');
    expect(resolution.sessionToUpdate.date).toBe(todayStr);
    expect(resolution.sessionToArchiveOrDeleteId).toBe('sess-2');
  });

  it('genera la risoluzione corretta per DROP (abbandona senza sovraccaricare)', () => {
    const missed = {
      id: 'sess-1',
      date: yesterdayStr,
      type: 'ripetute',
      target_km: 10
    };

    const resolution = resolveMissedSessionPlan({
      action: 'DROP',
      missedSession: missed,
      todayDate: todayStr
    });

    expect(resolution.type).toBe('DROP');
    expect(resolution.droppedSessionId).toBe('sess-1');
    expect(resolution.advice).toContain('Non rincorrere i km');
  });
});
