import { describe, expect, it } from 'vitest';
import { Training, WorkoutBlock } from '../models/training.model';
import { MetricsAccumulator, targetPercentAt, targetWattsAt } from './workout-session.util';

const block = (b: Partial<WorkoutBlock>): WorkoutBlock =>
  ({ type: 'STEADY', label: 'b', durationSeconds: 100, ...b }) as WorkoutBlock;

describe('targetPercentAt', () => {
  it('ramps RAMP blocks and progressive warm-ups', () => {
    expect(
      targetPercentAt(block({ type: 'RAMP', intensityStart: 50, intensityEnd: 100 }), 50),
    ).toBe(75);
    expect(
      targetPercentAt(block({ type: 'WARMUP', intensityStart: 45, intensityEnd: 70 }), 0),
    ).toBe(45);
    expect(
      targetPercentAt(block({ type: 'COOLDOWN', intensityStart: 70, intensityEnd: 40 }), 100),
    ).toBe(40);
  });

  it('uses the fixed target and returns null for free blocks', () => {
    expect(targetPercentAt(block({ intensityTarget: 90 }), 10)).toBe(90);
    expect(targetPercentAt(block({ type: 'FREE', intensityTarget: 90 }), 10)).toBeNull();
    expect(targetPercentAt(block({}), 10)).toBeNull();
  });
});

describe('targetWattsAt', () => {
  const cycling = { sportType: 'CYCLING' } as Training;
  it('converts to watts only for cycling with a known FTP', () => {
    expect(targetWattsAt(cycling, block({ intensityTarget: 88 }), 0, 250)).toBe(220);
    expect(targetWattsAt(cycling, block({ intensityTarget: 88 }), 0, null)).toBeNull();
    expect(
      targetWattsAt({ sportType: 'RUNNING' } as Training, block({ intensityTarget: 88 }), 0, 250),
    ).toBeNull();
  });
});

describe('MetricsAccumulator', () => {
  it('averages power over every second and cadence/HR over non-zero readings', () => {
    const acc = new MetricsAccumulator();
    const t = new Date();
    acc.add({ power: 200, cadence: 90, speed: 36, heartRate: 150, timestamp: t }, 200);
    acc.add({ power: 0, cadence: 0, speed: 0, timestamp: t }, 200);
    expect(acc.averages()).toEqual({ power: 100, cadence: 90, speed: 18, heartRate: 150 });
    expect(acc.averageTarget()).toBe(200);
    expect(acc.distanceMeters()).toBe(10);
  });
});
