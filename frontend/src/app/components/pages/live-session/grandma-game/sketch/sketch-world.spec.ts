import { describe, expect, it } from 'vitest';
import { GameSession } from '../engine/game-session';
import { findMap } from '../maps/route-catalog';
import { curvatureAt, elevationAt } from './sketch-course';
import { buildCourse } from './sketch-route';
import { RideState, SketchWorld } from './sketch-world';

const map = findMap('ardennes');
const session = new GameSession(map, 75);
const course = buildCourse(map, session.track, session.climbs, { start: '' });

function state(over: Partial<RideState>): RideState {
  return {
    at: 0,
    riderD: 500,
    speed: 10,
    grandmaLead: 2,
    leadRate: 0,
    ghostGap: null,
    cadence: 90,
    effort: 1,
    boosting: false,
    paused: false,
    speech: null,
    banner: null,
    events: [],
    surface: 1,
    ...over,
  };
}

function world(first: RideState): SketchWorld {
  const w = new SketchWorld();
  w.setCourse(course);
  w.setState(first);
  return w;
}

describe('SketchWorld', () => {
  it('draws nothing before the ride has reported', () => {
    const w = new SketchWorld();
    w.setCourse(course);
    expect(w.view(0)).toBeNull();
  });

  it('carries the riders on at their speed between two reports', () => {
    const w = world(state({ at: 1000 }));
    expect(w.view(1000)!.riderD).toBeCloseTo(500, 6);
    expect(w.view(1016)!.riderD).toBeCloseTo(500.16, 6);
    expect(w.view(1100)!.riderD).toBeCloseTo(501, 6);
  });

  it('moves the same on every frame whatever the report rate', () => {
    // Reports every 100 ms, frames every 16.7 ms: no frame may jump or stand still.
    const w = world(state({ at: 0 }));
    let last = Number.NaN;
    for (let frame = 0; frame < 120; frame++) {
      const now = frame * (1000 / 60);
      const report = Math.floor(now / 100) * 100;
      w.setState(state({ at: report, riderD: 500 + report / 100 }));
      const d = w.view(now)!.riderD;
      if (frame) expect(d - last).toBeCloseTo(10 / 60, 6);
      last = d;
    }
  });

  it('stops carrying when the ride stalls or is paused', () => {
    const w = world(state({ at: 0 }));
    expect(w.view(5000)!.riderD).toBeCloseTo(503.5, 6);
    w.setState(state({ at: 6000, paused: true }));
    const v = w.view(6200)!;
    expect(v.riderD).toBe(500);
    expect(v.speed).toBe(0);
  });

  it('keeps the gap to grandma moving too', () => {
    const w = world(state({ at: 0, leadRate: -2 }));
    const v = w.view(200)!;
    expect(v.grandmaGap).toBeCloseTo(1.6, 6);
  });

  it('cuts to a new place instead of gliding there', () => {
    const w = world(state({ at: 0 }));
    w.view(0);
    w.view(16);
    w.setState(state({ at: 32, riderD: 4000 }));
    const a = w.view(32)!;
    const b = w.view(48)!;
    // The camera is at the new road's height at once: no sweep across the hills.
    expect(Math.abs(b.camY - a.camY)).toBeLessThan(0.5);
  });

  it('backs the camera off when grandma drops behind', () => {
    const w = world(state({ at: 0 }));
    const before = w.view(0)!.pose.back;
    let pose = before;
    for (let t = 16; t < 9000; t += 16) {
      w.setState(state({ at: t, grandmaLead: -6 }));
      pose = w.view(t)!.pose.back;
    }
    expect(pose).toBeCloseTo(before + 4, 1);
  });

  it('keeps the block banner standing on the road as the riders reach it', () => {
    const w = world(state({ at: 0, banner: { ahead: 200, label: 'CLIMB' } }));
    expect(w.view(0)!.banner).toEqual({ ahead: 200, label: 'CLIMB' });
    // Ten metres on, the ride reports it ten metres nearer.
    for (let t = 16; t < 1000; t += 16) w.view(t);
    w.setState(state({ at: 1000, riderD: 510, banner: { ahead: 190, label: 'CLIMB' } }));
    expect(w.view(1000)!.banner!.ahead).toBeCloseTo(190, 0);
    // The block is over: the banner stays behind, then goes.
    w.setState(state({ at: 1016, riderD: 510.16 }));
    expect(w.view(1016)!.banner).not.toBeNull();
    let t = 1016;
    for (let i = 0; i < 2000 && w.view(t)!.banner; i++) {
      t += 16;
      w.setState(state({ at: t, riderD: 510 + ((t - 1000) / 1000) * 10 }));
    }
    expect(w.view(t)!.banner).toBeNull();
  });
});
