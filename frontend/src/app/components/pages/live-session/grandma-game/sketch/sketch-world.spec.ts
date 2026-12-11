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
    cookies: [],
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

  it('keeps the gap to grandma moving too, and shifts the cookies with the rider', () => {
    const w = world(
      state({
        at: 0,
        leadRate: -2,
        cookies: [{ id: 1, ahead: 30, lateral: 0, state: 'ahead', age: 0 }],
      }),
    );
    const v = w.view(200)!;
    expect(v.grandmaGap).toBeCloseTo(1.6, 6);
    expect(v.cookieShift).toBeCloseTo(2, 6);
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

  it('moves the camera to another pose smoothly', () => {
    const w = world(state({ at: 0 }));
    const before = w.view(0)!.pose.back;
    w.setCamera('drone');
    const soon = w.view(16)!.pose.back;
    expect(soon).toBeGreaterThan(before);
    expect(soon).toBeLessThan(before + 1);
    let pose = soon;
    for (let t = 32; t < 9000; t += 16) {
      w.setState(state({ at: t }));
      pose = w.view(t)!.pose.back;
    }
    expect(pose).toBeCloseTo(13, 1);
  });

  it('shows the riders from the front on the road ridden the other way', () => {
    const w = world(state({ at: 1000, grandmaLead: 3, ghostGap: -5 }));
    w.setCamera('front');
    const v = w.view(1000)!;
    expect(v.front).toBe(true);
    expect(v.riderD).toBeCloseTo(course.length - 500, 6);
    // Who is ahead is nearer the camera, and the road bends the other way.
    expect(v.grandmaGap).toBeCloseTo(-3, 6);
    expect(v.ghostGap).toBeCloseTo(5, 6);
    expect(elevationAt(v.course, v.riderD)).toBeCloseTo(elevationAt(course, 500), 3);
    expect(curvatureAt(v.course, v.riderD)).toBeCloseTo(-curvatureAt(course, 500), 4);
    const mirrored = v.course.scenery.find((item) => item.kind === 'arch')!;
    expect(mirrored.d).toBeCloseTo(course.length - 32, 6);
  });

  it('stands to the side of the riders on the side camera', () => {
    const w = world(state({ at: 0 }));
    w.setCamera('side');
    expect(w.view(0)!.pose.side).toBeGreaterThan(3);
    expect(w.view(0)!.front).toBe(false);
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
