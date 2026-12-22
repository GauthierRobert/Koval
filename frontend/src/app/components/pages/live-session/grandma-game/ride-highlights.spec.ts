import { describe, expect, it, vi } from 'vitest';
import type { PlayEvents } from './engine/session-types';
import type { TrackSample } from './engine/route-track';
import {
  HighlightRecorder,
  momentsOf,
  profileArea,
  profilePoint,
  traceLine,
  tracePoint,
  type RideHighlights,
} from './ride-highlights';

const quiet: PlayEvents = {
  attackStarted: false,
  attackCaught: false,
  attackEscaped: false,
  climbStarted: false,
  climbFinished: null,
  ghostPassed: false,
  ghostLost: false,
  ghostParted: false,
};

const sample = (d: number): TrackSample => ({
  distance: d,
  x: d,
  y: Math.sin(d / 500) * 200,
  z: 100 + d / 50,
  heading: 0,
  gradient: 0.02,
});

describe('momentsOf', () => {
  it('names the moments of a tick, the most telling first', () => {
    expect(momentsOf(quiet)).toEqual([]);
    const summit = { index: 0, seconds: 300, previousBest: 320, record: true };
    expect(momentsOf({ ...quiet, climbFinished: summit, attackCaught: true })).toEqual([
      'record',
      'caught',
    ]);
    expect(momentsOf({ ...quiet, attackEscaped: true, ghostPassed: true })).toEqual([
      'escaped',
      'ghost',
    ]);
  });
});

describe('HighlightRecorder', () => {
  it('keeps the ride line, coarser on a long ride, and its moments', () => {
    let last: RideHighlights | null = null;
    const recorder = new HighlightRecorder(
      () => Promise.resolve(null),
      (h) => (last = h),
    );
    for (let d = 0; d <= 50_000; d += 5) recorder.update(d, sample, quiet, d / 8, true);
    recorder.update(50_005, sample, { ...quiet, attackCaught: true }, 6000, true);
    const h = recorder.highlights;
    expect(h.points.length).toBeLessThanOrEqual(600);
    expect(h.points.length).toBeGreaterThan(200);
    expect(h.points[0].d).toBe(0);
    expect(h.moments).toEqual([{ kind: 'caught', d: 50_005 }]);
    expect(last).not.toBeNull();
    recorder.reset();
    expect(recorder.highlights.points).toEqual([]);
  });

  it('takes a picture at a moment worth one, not twice in a row, never on screen off', async () => {
    const frame = vi.fn(() => Promise.resolve(null));
    const recorder = new HighlightRecorder(frame, () => undefined);
    const caught = { ...quiet, attackCaught: true };
    recorder.update(100, sample, caught, 100, false);
    expect(frame).not.toHaveBeenCalled();
    recorder.update(200, sample, caught, 120, true);
    recorder.update(300, sample, caught, 130, true);
    expect(frame).toHaveBeenCalledTimes(1);
    recorder.update(400, sample, { ...quiet, attackEscaped: true }, 400, true);
    expect(frame).toHaveBeenCalledTimes(1);
  });
});

describe('the route and profile drawings', () => {
  const points = [0, 1000, 2000, 3000].map((d) => ({ d, x: d, y: d / 2, z: d / 10 }));

  it('fits the line in its box, north up', () => {
    const line = traceLine(points, 200, 120)
      .split(' ')
      .map((p) => p.split(',').map(Number));
    expect(line).toHaveLength(4);
    for (const [x, y] of line) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(200);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(120);
    }
    // Going north-east: the end is right of and above the start.
    expect(line[3][0]).toBeGreaterThan(line[0][0]);
    expect(line[3][1]).toBeLessThan(line[0][1]);
    expect(tracePoint(points, 2900, 200, 120)).toEqual({ x: line[3][0], y: line[3][1] });
  });

  it('closes the profile along the bottom and places moments on it', () => {
    const area = profileArea(points, 300, 56);
    expect(area.startsWith('M0,56')).toBe(true);
    expect(area.endsWith('Z')).toBe(true);
    const top = profilePoint(points, 3000, 300, 56)!;
    const foot = profilePoint(points, 0, 300, 56)!;
    expect(top.x).toBe(300);
    expect(top.y).toBeLessThan(foot.y);
    expect(traceLine(points.slice(0, 1), 200, 120)).toBe('');
  });
});
