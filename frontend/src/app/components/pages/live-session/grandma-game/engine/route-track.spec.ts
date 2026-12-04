import { describe, expect, it } from 'vitest';
import { RouteTrack } from './route-track';

describe('RouteTrack', () => {
  const straight = RouteTrack.fromPlan(
    [
      [0, 0],
      [1000, 0],
    ],
    [
      [0, 0],
      [1, 50],
    ],
    false,
  );

  it('resamples by arc length', () => {
    expect(straight.length).toBeCloseTo(1000, -1);
    const mid = straight.sample(500);
    expect(mid.x).toBeCloseTo(500, -1);
    expect(mid.y).toBeCloseTo(0, 1);
    expect(mid.heading).toBeCloseTo(0, 2);
  });

  it('computes gradients and ascent', () => {
    expect(straight.gradientAt(500)).toBeCloseTo(0.05, 2);
    expect(Math.abs(straight.totalAscent - 50)).toBeLessThan(3);
    expect(Math.abs(straight.ascentRemaining(500) - 25)).toBeLessThan(3);
  });

  it('clamps point-to-point routes and wraps loops', () => {
    expect(straight.wrap(1200)).toBe(straight.length);
    const loop = RouteTrack.fromPlan(
      [
        [0, 0],
        [500, 0],
        [500, 500],
        [0, 500],
      ],
      [
        [0, 10],
        [1, 10],
      ],
      true,
    );
    expect(loop.wrap(loop.length + 10)).toBeCloseTo(10, 5);
    expect(loop.wrap(-10)).toBeCloseTo(loop.length - 10, 5);
  });

  it('builds a profile for charts', () => {
    const profile = straight.profile(11);
    expect(profile).toHaveLength(11);
    expect(profile[10].z).toBeGreaterThan(profile[0].z);
  });
});
