import { describe, it, expect } from 'vitest';
import {
  formatPace,
  formatSpeedToPace,
  formatDuration,
  normalizePaceInput,
  parseTimeToSeconds,
  formatPlannedSessionTitle
} from './formatters';

describe('formatters.js - Formattazione e Normalizzazione Ritmo & Tempo', () => {
  describe('normalizePaceInput', () => {
    it('accetta direttamente il formato 7:09', () => {
      expect(normalizePaceInput('7:09')).toBe('7:09');
      expect(normalizePaceInput('7:09', true)).toBe('7:09 min/km');
    });

    it('converte apici singoli e doppi 7\'09" in 7:09', () => {
      expect(normalizePaceInput('7\'09"')).toBe('7:09');
      expect(normalizePaceInput('7\'09')).toBe('7:09');
      expect(normalizePaceInput('7\'09"', true)).toBe('7:09 min/km');
    });

    it('converte apici tipografici unicode 7’09” in 7:09', () => {
      expect(normalizePaceInput('7’09”')).toBe('7:09');
      expect(normalizePaceInput('7’09”', true)).toBe('7:09 min/km');
    });

    it('converte punti e virgole (7.09, 7,09) in 7:09', () => {
      expect(normalizePaceInput('7.09')).toBe('7:09');
      expect(normalizePaceInput('7,09')).toBe('7:09');
      expect(normalizePaceInput('7.09', true)).toBe('7:09 min/km');
    });

    it('rimuove suffissi min/km o /km ridondanti', () => {
      expect(normalizePaceInput('7:09/km')).toBe('7:09');
      expect(normalizePaceInput('7:09 min/km')).toBe('7:09');
      expect(normalizePaceInput('7\'09" /km')).toBe('7:09');
    });

    it('gestisce stringhe vuote o non valide in modo sicuro', () => {
      expect(normalizePaceInput('')).toBe('');
      expect(normalizePaceInput(null)).toBe('');
      expect(normalizePaceInput(undefined)).toBe('');
      expect(normalizePaceInput('testo libero')).toBe('testo libero');
    });
  });

  describe('parseTimeToSeconds', () => {
    it('converte formati M:SS e MM:SS in secondi', () => {
      expect(parseTimeToSeconds('7:09')).toBe(429);
      expect(parseTimeToSeconds('5:00')).toBe(300);
      expect(parseTimeToSeconds('04:30')).toBe(270);
    });

    it('converte formati con apici 7\'09" in secondi', () => {
      expect(parseTimeToSeconds('7\'09"')).toBe(429);
      expect(parseTimeToSeconds('5\'12"')).toBe(312);
    });

    it('converte formati ore HH:MM:SS in secondi', () => {
      expect(parseTimeToSeconds('01:05:00')).toBe(3900);
      expect(parseTimeToSeconds('1:00:00')).toBe(3600);
    });

    it('restituisce numeri già espressi in secondi', () => {
      expect(parseTimeToSeconds(429)).toBe(429);
      expect(parseTimeToSeconds('429')).toBe(429);
    });

    it('restituisce null per valori non validi', () => {
      expect(parseTimeToSeconds('')).toBeNull();
      expect(parseTimeToSeconds(null)).toBeNull();
      expect(parseTimeToSeconds('abc')).toBeNull();
    });
  });

  describe('formatPace', () => {
    it('converte secondi al km in stringa M:SS', () => {
      expect(formatPace(429)).toBe('7:09');
      expect(formatPace(300)).toBe('5:00');
      expect(formatPace(256)).toBe('4:16');
    });

    it('gestisce valori invalidi', () => {
      expect(formatPace(0)).toBe('--:--');
      expect(formatPace(-10)).toBe('--:--');
      expect(formatPace(null)).toBe('--:--');
    });
  });

  describe('formatDuration', () => {
    it('converte secondi in MM:SS o HH:MM:SS', () => {
      expect(formatDuration(3300)).toBe('55:00');
      expect(formatDuration(3900)).toBe('01:05:00');
      expect(formatDuration(45)).toBe('0:45');
    });
  });

  describe('formatPlannedSessionTitle', () => {
    it('ripulisce i tag ritmo interni da una descrizione', () => {
      expect(formatPlannedSessionTitle({ type: 'facile', description: '[Ritmo: 7\'09"]' })).toBe('Corsa Facile');
      expect(formatPlannedSessionTitle({ type: 'facile', description: '[Ritmo: 7’09”]' })).toBe('Corsa Facile');
      expect(formatPlannedSessionTitle({ type: 'facile', description: '[Ritmo: 7:09 min/km] Fondo Lento Collinare' })).toBe('Fondo Lento Collinare');
    });

    it('utilizza il nome del tipo se la descrizione è vuota', () => {
      expect(formatPlannedSessionTitle({ type: 'ripetute', description: '' })).toBe('Ripetute / Intervalli');
      expect(formatPlannedSessionTitle({ type: 'lungo' })).toBe('Lungo Rigenerante');
      expect(formatPlannedSessionTitle(null)).toBe('');
    });
  });
});
