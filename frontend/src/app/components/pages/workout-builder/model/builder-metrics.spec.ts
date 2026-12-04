import { describe, expect, it } from 'vitest';
import { WorkoutBlock } from '../../../../models/training.model';
import {
  buildTrainingSavePayload,
  computeMetrics,
  formatClock,
  parseClock,
} from './builder-metrics';
import { makeRepeat } from './builder-blocks';

describe('computeMetrics', () => {
  it('counts every round and the rest between rounds', () => {
    const set: WorkoutBlock = {
      ...makeRepeat(3, [
        { type: 'INTERVAL', label: 'Work', durationSeconds: 600, intensityTarget: 100 },
      ]),
      restDurationSeconds: 120,
      restIntensity: 0,
    };
    const m = computeMetrics([set]);
    expect(m.seconds).toBe(3 * 600 + 2 * 120);
    // 30 min at FTP = 50 TSS; passive rest adds a little.
    expect(m.tss).toBe(Math.round(50 + (240 * 0.25) / 36));
  });

  it('integrates a ramp exactly', () => {
    const ramp: WorkoutBlock = {
      type: 'RAMP',
      label: 'Ramp',
      durationSeconds: 3600,
      intensityStart: 0,
      intensityEnd: 100,
    };
    expect(computeMetrics([ramp]).tss).toBe(33);
  });

  it('estimates distance-only blocks with the given function', () => {
    const swim: WorkoutBlock = {
      type: 'STEADY',
      label: 'Steady',
      distanceMeters: 400,
      intensityTarget: 90,
    };
    expect(computeMetrics([swim], () => 360).seconds).toBe(360);
    expect(computeMetrics([swim]).seconds).toBe(0);
  });

  it('builds the save payload with trimmed text', () => {
    const p = buildTrainingSavePayload({
      title: '  Tempo ',
      description: ' ',
      sportType: 'CYCLING',
      trainingType: 'MIXED',
      blocks: [{ type: 'STEADY', label: 'Steady', durationSeconds: 3600, intensityTarget: 100 }],
    });
    expect(p).toMatchObject({
      title: 'Tempo',
      description: '',
      estimatedTss: 100,
      estimatedDurationSeconds: 3600,
    });
  });
});

describe('clock text', () => {
  it('formats and parses times', () => {
    expect(formatClock(75)).toBe('1:15');
    expect(formatClock(3725)).toBe('1:02:05');
    expect(parseClock('5')).toBe(300);
    expect(parseClock('4:30')).toBe(270);
    expect(parseClock('1:02:05')).toBe(3725);
    expect(parseClock('45s')).toBe(45);
    expect(parseClock('1.5h')).toBe(5400);
    expect(parseClock('abc')).toBeNull();
  });
});
