import { describe, expect, it } from 'vitest';
import { Terrain } from './sketch-course';
import { clipFor, fadeOut, visibleRuns } from './sketch-ground';
import { Slice } from './sketch-projection';

/** Slices near to far, at the given screen heights, with the crest bound worked out. */
function slices(ys: number[], height = 720): Slice[] {
  let clip = height;
  return ys.map((y, i) => {
    const sl: Slice = {
      d: i * 6,
      z: i * 6 + 1,
      s: 100 / (i + 1),
      x: 640,
      y,
      clip,
      terrain: Terrain.Open,
      cobbled: false,
    };
    clip = Math.min(clip, y);
    return sl;
  });
}

describe('road lines', () => {
  it('runs a flat road in one piece from the horizon to the bottom of the screen', () => {
    const runs = visibleRuns(slices([900, 600, 450, 380, 340]));
    expect(runs.length).toBe(1);
    expect(runs[0].map((sl) => sl.y)).toEqual([340, 380, 450, 600, 720]);
  });

  it('breaks the line behind a crest and stops it where the crest cuts it', () => {
    // Up to a crest at 400, the road dips out of sight, then rises again beyond it.
    const runs = visibleRuns(slices([900, 600, 400, 420, 410, 350, 300]));
    expect(runs.length).toBe(2);
    // The far stretch ends on the crest line, not below it.
    const far = runs[0];
    expect(far[0].y).toBe(300);
    expect(far[far.length - 1].y).toBe(400);
    // The near stretch stops at the bottom of the screen.
    expect(runs[1].map((sl) => sl.y)).toEqual([400, 600, 720]);
  });

  it('hides a point below nearer ground', () => {
    const sl = slices([900, 600, 400, 420, 410, 350]);
    expect(clipFor(sl, 3)).toBe(720);
    expect(clipFor(sl, 20)).toBe(400);
    // Past the last slice nothing shows.
    expect(clipFor(sl, 1000)).toBe(Number.NEGATIVE_INFINITY);
  });

  it('fades smoothly instead of stopping', () => {
    expect(fadeOut(100, 200, 300)).toBe(1);
    expect(fadeOut(250, 200, 300)).toBeCloseTo(0.5, 6);
    expect(fadeOut(300, 200, 300)).toBe(0);
    expect(fadeOut(240, 200, 300)).toBeGreaterThan(fadeOut(260, 200, 300));
  });
});
