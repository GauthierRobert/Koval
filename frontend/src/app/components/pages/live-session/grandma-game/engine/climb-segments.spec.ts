import { describe, expect, it } from 'vitest';
import { ClimbTimer, findClimbs } from './climb-segments';
import { roadTrack } from '../maps/world/road-design';
import { WORLD } from '../maps/world/world-map';

/** Flat for 1 km, 60 m up over the next kilometre, flat again. */
const hill = {
  length: 3000,
  elevationAt: (d: number) => Math.min(60, Math.max(0, (d - 1000) * 0.06)),
};

describe('findClimbs', () => {
  it('finds a hill and where it starts and tops out', () => {
    const climbs = findClimbs(hill);
    expect(climbs).toHaveLength(1);
    expect(climbs[0].start).toBeGreaterThanOrEqual(950);
    expect(climbs[0].start).toBeLessThanOrEqual(1050);
    expect(climbs[0].end).toBeCloseTo(2000, -2);
    expect(climbs[0].gain).toBeGreaterThan(55);
    expect(climbs[0].gradient).toBeCloseTo(0.06, 2);
  });

  it('ignores flat roads and small bumps', () => {
    expect(findClimbs({ length: 5000, elevationAt: () => 12 })).toEqual([]);
    expect(findClimbs({ length: 5000, elevationAt: (d) => Math.sin(d / 40) * 3 })).toEqual([]);
  });

  it('times the hilly roads of the world and leaves climbs inside the road, in order', () => {
    for (const road of WORLD.roads) {
      const track = roadTrack(road);
      const climbs = findClimbs(track);
      if (track.zs[track.zs.length - 1] - track.zs[0] > 150)
        expect(climbs.length, road.id).toBeGreaterThan(0);
      let last = 0;
      for (const c of climbs) {
        expect(c.start).toBeGreaterThanOrEqual(last);
        expect(c.end).toBeGreaterThan(c.start);
        expect(c.end).toBeLessThanOrEqual(track.length);
        last = c.end;
      }
    }
  });
});

describe('ClimbTimer', () => {
  const climbs = findClimbs(hill);

  /** Rides the hill at `speed` m/s from `from` seconds; returns the result and the end time. */
  function climb(timer: ClimbTimer, speed: number, from: number) {
    const events: unknown[] = [];
    let t = from;
    for (let d = 900; d < 2100; d += speed * 0.5, t += 0.5) {
      const e = timer.update(t, d);
      if (e) events.push(e);
    }
    return events;
  }

  it('starts at the foot and reports the time at the top', () => {
    const timer = new ClimbTimer(climbs);
    const [started, done] = climb(timer, 5, 0) as ['started', { seconds: number; record: boolean }];
    expect(started).toBe('started');
    expect(done.seconds).toBeCloseTo((climbs[0].end - climbs[0].start) / 5, -1);
    expect(done.record).toBe(true);
    expect(timer.best[0]).toBeGreaterThan(0);
  });

  it('keeps the best time: a slower lap is no record, a faster one is', () => {
    const best: (number | null)[] = [];
    const timer = new ClimbTimer(climbs, best);
    climb(timer, 5, 0);
    const first = best[0]!;
    const slower = climb(timer, 4, 1000)[1] as { record: boolean; previousBest: number };
    expect(slower.record).toBe(false);
    expect(slower.previousBest).toBe(first);
    expect(best[0]).toBe(first);
    const faster = climb(timer, 8, 2000)[1] as { record: boolean };
    expect(faster.record).toBe(true);
    expect(best[0]!).toBeLessThan(first);
  });

  it('shows the stopwatch while climbing only', () => {
    const timer = new ClimbTimer(climbs);
    expect(timer.status(0, 500)).toBeNull();
    timer.update(10, climbs[0].start + 5);
    const status = timer.status(40, climbs[0].start + 300)!;
    expect(status.elapsed).toBe(30);
    expect(status.toTop).toBeCloseTo(climbs[0].end - climbs[0].start - 300, 0);
  });

  it('drops an attempt cut short by a new lap', () => {
    const timer = new ClimbTimer(climbs);
    timer.update(0, climbs[0].start + 5);
    expect(timer.update(20, 10)).toBeNull();
    expect(timer.status(20, 10)).toBeNull();
  });
});
