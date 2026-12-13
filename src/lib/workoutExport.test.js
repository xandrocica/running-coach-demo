import { describe, it, expect } from 'vitest';
import {
  parseWorkoutBlocks,
  generateIntervalsWorkoutText,
  formatPaceString
} from './workoutExport';

describe('Workout Export & Parsing (Task 1)', () => {
  it('formatPaceString normalizza correttamente i passi al km', () => {
    expect(formatPaceString('4:30')).toBe('4:30/km');
    expect(formatPaceString('4:30 min/km')).toBe('4:30/km');
    expect(formatPaceString('4:30/km')).toBe('4:30/km');
    expect(formatPaceString(270)).toBe('4:30/km');
    expect(formatPaceString(null)).toBe(null);
  });

  it('analizza correttamente una corsa facile continua', () => {
    const session = {
      type: 'facile',
      target_km: 8,
      target_min: 44,
      target_pace: '5:30',
      description: 'Fondo lento rigenerante (8 km) a respirazione facile [Ritmo: 5:30 min/km]'
    };

    const blocks = parseWorkoutBlocks(session);
    expect(blocks.isInterval).toBe(false);
    expect(blocks.totalKm).toBe(8);
    expect(blocks.mainSet.workFraction).toBe('8.0 km');
    expect(blocks.mainSet.workPace).toBe('5:30/km');

    const intervalsText = generateIntervalsWorkoutText(session);
    expect(intervalsText).toContain('Run');
    expect(intervalsText).toContain('8.0km @ 5:30/km');
  });

  it('analizza correttamente ripetute strutturate con riscaldamento e defaticamento', () => {
    const session = {
      type: 'ripetute',
      target_km: 10,
      target_min: 50,
      target_pace: '4:20',
      description: '2km riscaldamento + 5x1000m @ 4:20/km (rec. 60s jog) + 2km defaticamento'
    };

    const blocks = parseWorkoutBlocks(session);
    expect(blocks.isInterval).toBe(true);
    expect(blocks.warmup.distanceKm).toBe(2);
    expect(blocks.cooldown.distanceKm).toBe(2);
    expect(blocks.mainSet.reps).toBe(5);
    expect(blocks.mainSet.workFraction).toBe('1000m');
    expect(blocks.mainSet.workPace).toBe('4:20/km');
    expect(blocks.mainSet.recoveryTime).toBe('60s');

    const intervalsText = generateIntervalsWorkoutText(session);
    expect(intervalsText).toContain('Warmup');
    expect(intervalsText).toContain('2.0km');
    expect(intervalsText).toContain('5x');
    expect(intervalsText).toContain('1000m @ 4:20/km');
    expect(intervalsText).toContain('60s');
    expect(intervalsText).toContain('Cooldown');
    expect(intervalsText).toContain('2.0km');
  });

  it('analizza correttamente sessione sub-soglia generata da archetipo', () => {
    const session = {
      type: 'soglia',
      target_km: 11,
      target_min: 52,
      target_pace: '4:35',
      description: '2km risc + 6x1km @ ritmo soglia (rec. 60s jog) + 1.5km def'
    };

    const blocks = parseWorkoutBlocks(session);
    expect(blocks.isInterval).toBe(true);
    expect(blocks.warmup.distanceKm).toBe(2);
    expect(blocks.mainSet.reps).toBe(6);
    expect(blocks.mainSet.workFraction).toBe('1km');
    expect(blocks.cooldown.distanceKm).toBe(1.5);
  });

  it('gestisce in modo resiliente descrizioni vuote o generiche', () => {
    const session = {
      type: 'lungo',
      target_km: 16,
      target_min: 96,
      description: ''
    };

    const blocks = parseWorkoutBlocks(session);
    expect(blocks.isInterval).toBe(false);
    expect(blocks.mainSet.workFraction).toBe('16.0 km');
    expect(blocks.mainSet.workPace).toBe('6:00/km'); // 96 min / 16 km = 6:00/km
  });
});
