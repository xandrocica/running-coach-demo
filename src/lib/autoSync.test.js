import { describe, it, expect, beforeEach, vi } from 'vitest';

// Setup mock storage and window for Node environment
const store = {};
const mockLocalStorage = {
  getItem: (key) => (key in store ? store[key] : null),
  setItem: (key, value) => { store[key] = String(value); },
  removeItem: (key) => { delete store[key]; },
  clear: () => { Object.keys(store).forEach(k => delete store[k]); },
};

globalThis.localStorage = mockLocalStorage;
globalThis.window = {
  localStorage: mockLocalStorage,
  dispatchEvent: vi.fn(),
};

import {
  getAutoSyncSettings,
  setAutoSyncEnabled,
  setAutoSyncInterval,
  saveSyncResult,
  shouldPerformAutoSync,
  formatRelativeSyncTime,
  formatExactSyncTime,
  STORAGE_KEYS,
  DEFAULT_SYNC_INTERVAL_MINUTES
} from './autoSync';

describe('autoSync library module', () => {
  beforeEach(() => {
    mockLocalStorage.clear();
    vi.restoreAllMocks();
  });

  it('provides default settings when localStorage is empty', () => {
    const settings = getAutoSyncSettings();
    expect(settings.enabled).toBe(true);
    expect(settings.intervalMinutes).toBe(DEFAULT_SYNC_INTERVAL_MINUTES);
    expect(settings.lastSyncTime).toBeNull();
    expect(settings.lastSyncResult).toBeNull();
  });

  it('persists enabled and interval preferences correctly', () => {
    setAutoSyncEnabled(false);
    expect(mockLocalStorage.getItem(STORAGE_KEYS.ENABLED)).toBe('false');
    expect(getAutoSyncSettings().enabled).toBe(false);

    setAutoSyncInterval(60);
    expect(mockLocalStorage.getItem(STORAGE_KEYS.INTERVAL)).toBe('60');
    expect(getAutoSyncSettings().intervalMinutes).toBe(60);
  });

  it('saves sync results and updates timestamp', () => {
    const result = {
      ok: true,
      synced_wellness: 7,
      synced_activities: 3,
      message: 'Completato con successo'
    };

    const saved = saveSyncResult(result);
    expect(saved.ok).toBe(true);
    expect(saved.synced_wellness).toBe(7);
    expect(saved.synced_activities).toBe(3);
    expect(saved.timestamp).toBeDefined();

    const stored = getAutoSyncSettings();
    expect(stored.lastSyncTime).toBe(saved.timestamp);
    expect(stored.lastSyncResult.synced_activities).toBe(3);
  });

  describe('shouldPerformAutoSync logic', () => {
    it('returns false when offline', () => {
      expect(shouldPerformAutoSync({ isOnline: false })).toBe(false);
    });

    it('returns false when disabled', () => {
      expect(shouldPerformAutoSync({ enabled: false })).toBe(false);
    });

    it('returns true when never synced before', () => {
      expect(shouldPerformAutoSync({ enabled: true, lastSyncTime: null })).toBe(true);
    });

    it('returns false when time elapsed is below threshold', () => {
      const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
      expect(shouldPerformAutoSync({
        enabled: true,
        intervalMinutes: 30,
        lastSyncTime: fiveMinutesAgo,
        isOnline: true
      })).toBe(false);
    });

    it('returns true when time elapsed has reached or exceeded threshold', () => {
      const thirtyFiveMinutesAgo = new Date(Date.now() - 35 * 60 * 1000).toISOString();
      expect(shouldPerformAutoSync({
        enabled: true,
        intervalMinutes: 30,
        lastSyncTime: thirtyFiveMinutesAgo,
        isOnline: true
      })).toBe(true);
    });
  });

  describe('formatRelativeSyncTime', () => {
    it('handles null / empty timestamp', () => {
      expect(formatRelativeSyncTime(null)).toBe('Non sincronizzato');
    });

    it('formats recent timestamps as "Adesso" or "Xm fa"', () => {
      const tenSecAgo = new Date(Date.now() - 10 * 1000);
      expect(formatRelativeSyncTime(tenSecAgo)).toBe('Adesso');

      const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000);
      expect(formatRelativeSyncTime(fiveMinAgo)).toBe('5m fa');
    });
  });

  describe('formatExactSyncTime', () => {
    it('returns fallback string when null', () => {
      expect(formatExactSyncTime(null)).toBe('Nessuna sincronizzazione recente');
    });

    it('formats valid date into Italian localized string', () => {
      const d = new Date('2026-10-07T14:30:00Z');
      const formatted = formatExactSyncTime(d);
      expect(formatted).toBeTruthy();
      expect(typeof formatted).toBe('string');
    });
  });
});
