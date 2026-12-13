import { describe, it, expect, beforeEach, vi } from 'vitest';

// Setup mock storage and window
const store = {};
const mockLocalStorage = {
  getItem: (key) => (key in store ? store[key] : null),
  setItem: (key, value) => { store[key] = String(value); },
  removeItem: (key) => { delete store[key]; },
  clear: () => { Object.keys(store).forEach(k => delete store[k]); },
};

globalThis.localStorage = mockLocalStorage;

const mockNotification = vi.fn();
mockNotification.permission = 'granted';
mockNotification.requestPermission = vi.fn().mockResolvedValue('granted');

globalThis.Notification = mockNotification;
globalThis.window = {
  Notification: mockNotification,
  localStorage: mockLocalStorage,
};

if (!globalThis.navigator) {
  globalThis.navigator = {};
}
Object.defineProperty(globalThis.navigator, 'serviceWorker', {
  value: {
    ready: Promise.resolve({
      showNotification: vi.fn().mockResolvedValue(true)
    })
  },
  configurable: true,
  writable: true
});

import {
  isNotificationSupported,
  getNotificationPermission,
  requestNotificationPermission,
  getNotificationPreferences,
  saveNotificationPreferences,
  sendLocalNotification,
  sendTestNotification,
  checkScheduledRituals,
  DEFAULT_NOTIFICATION_PREFS
} from './notificationsService';

describe('Notifications & Rituals Service (PWA Local Notifications)', () => {
  beforeEach(() => {
    mockLocalStorage.clear();
    mockNotification.permission = 'granted';
    vi.restoreAllMocks();
  });

  describe('Verifica Supporto e Permessi', () => {
    it('rileva il supporto delle notifiche', () => {
      expect(isNotificationSupported()).toBe(true);
    });

    it('restituisce lo stato del permesso corrente', () => {
      mockNotification.permission = 'granted';
      expect(getNotificationPermission()).toBe('granted');

      mockNotification.permission = 'denied';
      expect(getNotificationPermission()).toBe('denied');

      mockNotification.permission = 'default';
      expect(getNotificationPermission()).toBe('default');
    });

    it('richiede i permessi tramite Notification.requestPermission', async () => {
      mockNotification.requestPermission = vi.fn().mockResolvedValue('granted');
      const result = await requestNotificationPermission();
      expect(result).toBe('granted');
      expect(mockNotification.requestPermission).toHaveBeenCalled();
    });
  });

  describe('Preferenze Rituali', () => {
    it('restituisce le preferenze di default se vuote', () => {
      const prefs = getNotificationPreferences();
      expect(prefs).toEqual(DEFAULT_NOTIFICATION_PREFS);
      expect(prefs.morningCheckinEnabled).toBe(true);
      expect(prefs.morningCheckinTime).toBe('07:30');
      expect(prefs.sundayReviewEnabled).toBe(true);
      expect(prefs.sundayReviewTime).toBe('19:30');
    });

    it('salva e recupera le preferenze aggiornate', () => {
      saveNotificationPreferences({
        morningCheckinTime: '08:00',
        sundayReviewEnabled: false
      });

      const updated = getNotificationPreferences();
      expect(updated.morningCheckinTime).toBe('08:00');
      expect(updated.sundayReviewEnabled).toBe(false);
      expect(updated.morningCheckinEnabled).toBe(true);
    });
  });

  describe('checkScheduledRituals (Schedulazione Deterministica Rituali)', () => {
    it('non invia nulla se i permessi non sono concessi (permission_not_granted)', async () => {
      mockNotification.permission = 'default';
      const result = await checkScheduledRituals(new Date('2026-10-20T08:00:00'));
      expect(result.triggered).toBeNull();
      expect(result.reason).toBe('permission_not_granted');
    });

    it('attiva il check-in mattutino se orario >= 07:30 e < 12:00', async () => {
      // Martedì alle 08:15
      const morningDate = new Date('2026-10-20T08:15:00');
      const result = await checkScheduledRituals(morningDate);

      expect(result.triggered).toBe('morning_checkin');
      expect(mockLocalStorage.getItem('athena_last_morning_notification_date')).toBe('2026-10-20');
    });

    it('non re-invia il check-in mattutino due volte nello stesso giorno', async () => {
      const morningDate = new Date('2026-10-20T08:15:00');
      await checkScheduledRituals(morningDate);

      // Secondo controllo alle 09:00
      const secondCheck = new Date('2026-10-20T09:00:00');
      const result = await checkScheduledRituals(secondCheck);

      expect(result.triggered).toBeNull();
    });

    it('non invia il check-in mattutino se è disabilitato nelle preferenze', async () => {
      saveNotificationPreferences({ morningCheckinEnabled: false });

      const morningDate = new Date('2026-10-20T08:15:00');
      const result = await checkScheduledRituals(morningDate);

      expect(result.triggered).toBeNull();
    });

    it('attiva la review domenicale di sera (domenica ore >= 19:30)', async () => {
      // 2026-10-25 è Domenica, ore 19:45
      const sundayEvening = new Date('2026-10-25T19:45:00');
      expect(sundayEvening.getDay()).toBe(0); // 0 = Domenica

      const result = await checkScheduledRituals(sundayEvening);

      expect(result.triggered).toBe('sunday_review');
      expect(mockLocalStorage.getItem('athena_last_sunday_notification_date')).toBe('2026-10-25');
    });

    it('non attiva la review domenicale se è lunedì', async () => {
      // 2026-10-26 è Lunedì, ore 20:00
      const mondayEvening = new Date('2026-10-26T20:00:00');
      expect(mondayEvening.getDay()).toBe(1); // 1 = Lunedì

      const result = await checkScheduledRituals(mondayEvening);
      expect(result.triggered).toBeNull();
    });

    it('non re-invia la review domenicale due volte nella stessa domenica', async () => {
      const sundayEvening1 = new Date('2026-10-25T19:45:00');
      await checkScheduledRituals(sundayEvening1);

      const sundayEvening2 = new Date('2026-10-25T21:00:00');
      const result = await checkScheduledRituals(sundayEvening2);

      expect(result.triggered).toBeNull();
    });
  });

  describe('Notifica di Prova', () => {
    it('invia una notifica di prova con successo quando concesso', async () => {
      const success = await sendTestNotification();
      expect(success).toBe(true);
    });
  });
});
