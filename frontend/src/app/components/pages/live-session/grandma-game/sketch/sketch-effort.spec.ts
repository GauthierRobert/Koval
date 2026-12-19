import { describe, expect, it } from 'vitest';
import { bladeLean, windNow } from './sketch-effort';

describe('windNow', () => {
  it('blows along the road with a wind event, strongest in its middle', () => {
    const calm = windNow([], 10);
    expect(calm.along).toBe(0);
    expect(calm.sway).toBeGreaterThan(0);
    expect(calm.sway).toBeLessThan(0.4);
    const tail = windNow([{ id: 1, kind: 'tailwind', progress: 0.5 }], 10);
    expect(tail.along).toBe(1);
    expect(tail.sway).toBeGreaterThan(calm.sway);
    expect(windNow([{ id: 1, kind: 'headwind', progress: 0.5 }], 10).along).toBe(-1);
    // It swells in and dies away.
    expect(windNow([{ id: 1, kind: 'tailwind', progress: 0.05 }], 10).along).toBeCloseTo(0.3);
    expect(windNow([{ id: 1, kind: 'rain', progress: 0.5 }], 10).along).toBe(0);
  });
});

describe('bladeLean', () => {
  it('bends the grass toward the road ahead with a tailwind, out with a headwind', () => {
    const tail = { along: 1, sway: 0 };
    expect(bladeLean(tail, -1, 0, 0, true)).toBeGreaterThan(0);
    expect(bladeLean(tail, 1, 0, 0, true)).toBeLessThan(0);
    expect(bladeLean({ along: -1, sway: 0 }, 1, 0, 0, true)).toBeGreaterThan(0);
  });

  it('only sways when motion is welcome', () => {
    const breeze = { along: 0, sway: 1 };
    expect(bladeLean(breeze, 1, 0.3, 2, true)).toBe(0);
    expect(bladeLean(breeze, 1, 0.3, 2, false)).not.toBe(0);
  });
});
