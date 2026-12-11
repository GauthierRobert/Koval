import { describe, expect, it } from 'vitest';
import { bannerAhead, rideStage, stageKind } from './workout-stage';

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
    });
    expect(rideStage(blocks, 2, 10)?.next).toBeNull();
    expect(rideStage([], 0, 0)).toBeNull();
    expect(rideStage([{ type: 'FREE' }], 0, 0)).toBeNull();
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
});
