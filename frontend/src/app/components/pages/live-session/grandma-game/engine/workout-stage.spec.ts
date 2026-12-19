import { describe, expect, it } from 'vitest';
import {
  bannerAhead,
  BANNER_WITHIN_S,
  FINISH_BEAT_S,
  isHardEffort,
  rideStage,
  StageClock,
  stageKind,
  toBanner,
} from './workout-stage';

describe('workout stage', () => {
  it('names a block after the road it feels like', () => {
    expect(stageKind({ type: 'WARMUP', durationSeconds: 600 })).toBe('village');
    expect(stageKind({ type: 'COOLDOWN', durationSeconds: 600 })).toBe('home');
    expect(stageKind({ type: 'RAMP', intensityStart: 60, intensityEnd: 110 })).toBe('ramp');
    expect(stageKind({ type: 'STEADY', durationSeconds: 300, intensityTarget: 50 })).toBe(
      'descent',
    );
    expect(stageKind({ type: 'STEADY', durationSeconds: 1200, intensityTarget: 70 })).toBe('flat');
    expect(stageKind({ type: 'STEADY', durationSeconds: 1200, intensityTarget: 80 })).toBe(
      'rolling',
    );
    expect(stageKind({ type: 'INTERVAL', durationSeconds: 30, intensityTarget: 150 })).toBe(
      'sprint',
    );
    expect(stageKind({ type: 'INTERVAL', durationSeconds: 120, intensityTarget: 115 })).toBe(
      'wall',
    );
    expect(stageKind({ type: 'INTERVAL', durationSeconds: 300, intensityTarget: 100 })).toBe(
      'climb',
    );
    expect(stageKind({ type: 'INTERVAL', durationSeconds: 1200, intensityTarget: 92 })).toBe('col');
  });

  it('describes the stretch being ridden and the one after', () => {
    const blocks = [
      { type: 'WARMUP', durationSeconds: 600 },
      { type: 'INTERVAL', durationSeconds: 300, intensityTarget: 100 },
      { type: 'COOLDOWN', durationSeconds: 300 },
    ];
    expect(rideStage(blocks, 1, 42)).toEqual({
      index: 2,
      total: 3,
      kind: 'climb',
      next: 'home',
      remainingS: 42,
      target: { seconds: 300, percent: 100, from: null },
      nextTarget: { seconds: 300, percent: null, from: null },
    });
    expect(rideStage(blocks, 2, 10)?.next).toBeNull();
    expect(rideStage([], 0, 0)).toBeNull();
    expect(rideStage([{ type: 'FREE' }], 0, 0)).toBeNull();
  });

  it('tells what the next block asks for, and when a block is a hard effort', () => {
    const blocks = [
      { type: 'WARMUP', durationSeconds: 600, intensityTarget: 55.4 },
      { type: 'RAMP', durationSeconds: 120, intensityStart: 80, intensityEnd: 110 },
      { type: 'INTERVAL', durationSeconds: 180, intensityTarget: 112 },
      { type: 'FREE' },
    ];
    const warmup = rideStage(blocks, 0, 30)!;
    expect(warmup.target).toEqual({ seconds: 600, percent: 55, from: null });
    expect(warmup.nextTarget).toEqual({ seconds: 120, percent: 110, from: 80 });
    expect(isHardEffort(warmup)).toBe(false);
    expect(isHardEffort(rideStage(blocks, 2, 30))).toBe(true);
    expect(rideStage(blocks, 2, 30)!.nextTarget).toEqual({
      seconds: null,
      percent: null,
      from: null,
    });
    expect(isHardEffort(null)).toBe(false);
    // A ramp by its mean: 80→110% is no hard effort, 100→130% is.
    expect(isHardEffort(rideStage(blocks, 1, 30))).toBe(false);
    const hardRamp = [
      { type: 'RAMP', durationSeconds: 60, intensityStart: 100, intensityEnd: 130 },
    ];
    expect(isHardEffort(rideStage([...hardRamp, ...hardRamp], 0, 30))).toBe(true);
  });

  it('puts the banner where the block will end, once it is near', () => {
    const stage = rideStage(
      [
        { type: 'WARMUP', durationSeconds: 600 },
        { type: 'COOLDOWN', durationSeconds: 300 },
      ],
      0,
      20,
    );
    expect(bannerAhead(stage, 8)).toBe(160);
    expect(bannerAhead({ ...stage!, remainingS: 90 }, 8)).toBeNull();
    expect(bannerAhead(stage, 0)).toBeNull();
    expect(bannerAhead(null, 8)).toBeNull();
  });

  const blocks = [
    { type: 'WARMUP', durationSeconds: 600 },
    { type: 'INTERVAL', durationSeconds: 300, intensityTarget: 100 },
    { type: 'COOLDOWN', durationSeconds: 300 },
  ];

  it('has no banner for a block without a set length', () => {
    const open = rideStage([{ type: 'WARMUP', durationSeconds: 600 }, { type: 'FREE' }], 1, 0)!;
    expect(open.remainingS).toBe(Infinity);
    expect(bannerAhead(open, 8)).toBeNull();
    expect(toBanner(open)).toBe(Infinity);
  });

  it('stands the finish line a few seconds before the end of the last block', () => {
    const last = (remainingS: number) => rideStage(blocks, 2, remainingS)!;
    // Still far, then in sight: the line is where the rider will be six seconds before the end.
    expect(bannerAhead(last(BANNER_WITHIN_S + FINISH_BEAT_S + 1), 8)).toBeNull();
    expect(bannerAhead(last(26), 8)).toBe(160);
    expect(bannerAhead(last(FINISH_BEAT_S), 8)).toBe(0);
    // Crossed: nothing ahead any more, the rider rolls on to the end of the workout.
    expect(toBanner(last(FINISH_BEAT_S - 1))).toBeLessThan(0);
    expect(bannerAhead(last(FINISH_BEAT_S - 1), 8)).toBeNull();
    expect(bannerAhead(last(0), 8)).toBeNull();
    // A block in the middle keeps its banner where it ends.
    expect(bannerAhead(rideStage(blocks, 1, 3), 8)).toBe(24);
  });

  it('counts the seconds left to a fraction between two of the workout', () => {
    const clock = new StageClock();
    const stage = (remainingS: number) => rideStage(blocks, 1, remainingS)!;
    expect(clock.left(stage(10), 100)).toBe(10);
    expect(clock.left(stage(10), 100.25)).toBeCloseTo(9.75);
    expect(clock.left(stage(10), 100.9)).toBeCloseTo(9.1);
    // The workout is late with its next second (a throttled tab): never under the one before.
    expect(clock.left(stage(10), 103)).toBe(9);
    expect(clock.left(stage(9), 103)).toBe(9);
    expect(clock.left(stage(9), 103.5)).toBeCloseTo(8.5);
    // The next block starts: its own count.
    expect(clock.left(rideStage(blocks, 2, 300)!, 103.6)).toBe(300);
    // So the banner comes steadily nearer instead of standing still for a second.
    const steady = new StageClock();
    let before = Infinity;
    for (let t = 0; t < 5; t += 0.05) {
      const s = stage(5 - Math.floor(t));
      const ahead = bannerAhead(s, 8, steady.left(s, t))!;
      expect(ahead).toBeLessThanOrEqual(before);
      before = ahead;
    }
    expect(before).toBeLessThan(1);
  });
});
