import { describe, it, expect } from 'vitest';
import {
  formatDate,
  formatDateTime,
  formatDateItalian,
  getLocalDateStr,
  getWeekBounds,
  addDays
} from './dateUtils';
import { formatWeekLabel } from './selfCoaching';

describe('Modulo Unificato Gestione e Formattazione Date (DD-MM-YYYY)', () => {
  describe('formatDate (Pipe unificata DD-MM-YYYY)', () => {
    it('formatta correttamente stringhe data YYYY-MM-DD in DD-MM-YYYY', () => {
      expect(formatDate('2026-10-08')).toBe('08-10-2026');
      expect(formatDate('2026-05-03')).toBe('03-05-2026');
      expect(formatDate('2025-12-31')).toBe('31-12-2025');
      expect(formatDate('2026-01-01')).toBe('01-01-2026');
    });

    it('mantiene invariate stringhe già formattate in DD-MM-YYYY', () => {
      expect(formatDate('08-10-2026')).toBe('08-10-2026');
      expect(formatDate('15-05-2024')).toBe('15-05-2024');
    });

    it('formatta correttamente oggetti Date nativi', () => {
      // 8 Ottobre 2026 a mezzogiorno UTC
      const d = new Date(Date.UTC(2026, 9, 8, 12, 0, 0));
      expect(formatDate(d)).toBe('08-10-2026');
    });

    it('formatta correttamente timestamp ISO completi rispettando il fuso Europe/Rome', () => {
      // 2026-10-08T10:30:00Z -> 08-10-2026 a Roma
      expect(formatDate('2026-10-08T10:30:00Z')).toBe('08-10-2026');

      // Tarda sera UTC: 2026-10-08T23:30:00Z corrisponde al 09-10-2026 ore 01:30 a Roma (CEST, UTC+2)
      expect(formatDate('2026-10-08T23:30:00Z')).toBe('09-10-2026');
    });

    it('gestisce valori null, undefined, stringa vuota o non valida senza errori', () => {
      expect(formatDate(null)).toBe('');
      expect(formatDate(undefined)).toBe('');
      expect(formatDate('')).toBe('');
      expect(formatDate('   ')).toBe('');
      expect(formatDate('data-non-valida')).toBe('');
    });
  });

  describe('formatDateTime (DD-MM-YYYY HH:mm)', () => {
    it('formatta data e orario nel formato DD-MM-YYYY HH:mm', () => {
      // 8 Ottobre 2026 ore 10:30 UTC -> ore 12:30 a Roma (ora legale UTC+2)
      const res = formatDateTime('2026-10-08T10:30:00Z');
      expect(res).toBe('08-10-2026 12:30');
    });

    it('gestisce valori vuoti o non validi', () => {
      expect(formatDateTime(null)).toBe('');
      expect(formatDateTime(undefined)).toBe('');
      expect(formatDateTime('invalid')).toBe('');
    });
  });

  describe('formatDateItalian', () => {
    it('restituisce sempre il formato standard DD-MM-YYYY', () => {
      expect(formatDateItalian('2026-10-08')).toBe('08-10-2026');
      expect(formatDateItalian('2026-03-15')).toBe('15-03-2026');
    });
  });

  describe('formatWeekLabel', () => {
    it('formatta l etichetta della settimana usando DD-MM-YYYY', () => {
      const label = formatWeekLabel('2026-10-05', '2026-10-11');
      expect(label).toBe('Lun 05-10-2026 – Dom 11-10-2026');
    });

    it('gestisce valori null o non definiti', () => {
      expect(formatWeekLabel(null, null)).toBe('');
      expect(formatWeekLabel('', '2026-10-11')).toBe('');
    });
  });

  describe('Funzioni ausiliarie dateUtils', () => {
    it('getLocalDateStr restituisce la data locale YYYY-MM-DD', () => {
      const d = new Date(Date.UTC(2026, 9, 8, 12, 0, 0));
      expect(getLocalDateStr(d)).toBe('2026-10-08');
    });

    it('addDays somma e sottrae giorni correttamente', () => {
      expect(addDays('2026-10-08', 3)).toBe('2026-10-11');
      expect(addDays('2026-10-08', -3)).toBe('2026-10-05');
    });

    it('getWeekBounds calcola l intervallo lunedì-domenica', () => {
      const bounds = getWeekBounds('2026-10-08');
      expect(bounds.week_start).toBe('2026-10-05');
      expect(bounds.week_end).toBe('2026-10-11');
    });
  });
});
