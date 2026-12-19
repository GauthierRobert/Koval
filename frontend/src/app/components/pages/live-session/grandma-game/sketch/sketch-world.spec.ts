import { describe, expect, it } from 'vitest';
import { GameSession } from '../engine/game-session';
import { buildCourse } from './sketch-route';
import { elevationAt } from './sketch-course';
import {
  RELIEF,
  RideState,
  SketchWorld,
  backOff,
  cameraHeight,
  gradeAt,
  nextPose,
  tiltFor,
} from './sketch-world';

const session = new GameSession({ node: 'A1' }, 75, undefined, 1);
const course = buildCourse('ride', session.track, 0, { start: '' });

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
    // By as much as she is behind: she is never nearer to the lens than the riders ride.
    expect(pose).toBeCloseTo(before + 6, 1);
  });

  it('backs off for the ghost too, and comes home once a rider is long gone', () => {
    expect(backOff(-3)).toBe(0);
    expect(backOff(4)).toBe(4);
    expect(backOff(9)).toBe(9);
    // She dissolves over the next metre and a half: the camera holds until she has.
    expect(backOff(10.5)).toBe(9);
    expect(backOff(14)).toBeLessThan(6);
    expect(backOff(18)).toBe(0);
    expect(backOff(400)).toBe(0);
    const w = world(state({ at: 0 }));
    const before = w.view(0)!.pose.back;
    let pose = before;
    for (let t = 16; t < 9000; t += 16) {
      w.setState(state({ at: t, ghostGap: -5 }));
      pose = w.view(t)!.pose.back;
    }
    expect(pose).toBeCloseTo(before + 5, 1);
    for (let t = 9000; t < 18000; t += 16) {
      w.setState(state({ at: t, ghostGap: -5, grandmaLead: -60 }));
      pose = w.view(t)!.pose.back;
    }
    expect(pose).toBeCloseTo(before + 5, 1);
  });

  it('cuts after a spell out of sight instead of gliding from where the camera stood', () => {
    const w = world(state({ at: 0, riderD: 500 }));
    w.view(0);
    w.view(16);
    // The data view was up for two seconds; the ride went on 20 m, up or down the road.
    w.setState(state({ at: 2000, riderD: 520, grandmaLead: -5 }));
    const back = w.view(2016)!;
    const settled = w.view(2032)!;
    expect(back.camY).toBeCloseTo(settled.camY, 1);
    // The pose is there at once too: no second of the camera backing off for grandma.
    expect(back.pose.back).toBeCloseTo(6.5 + 5, 5);
    const ridersY = elevationAt(course, back.riderD) * RELIEF;
    expect(back.camY - ridersY).toBeGreaterThan(1.2);
    expect(back.camY - ridersY).toBeLessThan(2.5);
  });

  it('tips the camera up a wall, and only a wall', () => {
    expect(tiltFor(0)).toBe(0);
    expect(tiltFor(-0.2)).toBe(0);
    // An 8 % climb (drawn 12 %): the riders climb on the screen, the horizon stays.
    expect(tiltFor(0.08 * RELIEF)).toBe(0);
    // A 15 % wall tips it a little, a 25 % one as far as it goes.
    expect(tiltFor(0.15 * RELIEF)).toBeCloseTo(0.225 - 1.05 / 6.5, 5);
    expect(tiltFor(0.25 * RELIEF)).toBeCloseTo(1.05 / 6.5, 5);
    expect(tiltFor(0.4 * RELIEF)).toBeCloseTo(1.05 / 6.5, 5);
    // On an ordinary road the view carries none.
    expect(world(state({ at: 0 })).view(0)!.tilt).toBeLessThan(0.05);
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

  it('keeps the riders in the picture on a wall and down one', () => {
    const RIDERS = 6.5;
    const drop = (gradient: number) => {
      // Drawn heights: the camera stands `RIDERS` metres down the road from the riders.
      const ridersY = 100;
      const groundY = ridersY - RIDERS * gradient * RELIEF;
      return cameraHeight(groundY, ridersY, 2.3) - ridersY;
    };
    // On the flat and on ordinary slopes, the camera is simply above its own road.
    expect(drop(0)).toBeCloseTo(2.3, 5);
    expect(drop(0.05)).toBeCloseTo(2.3 - RIDERS * 0.05 * RELIEF, 5);
    // The Paterberg, the Muro di Sormano: the riders stay well under the horizon.
    expect(drop(0.2)).toBeCloseTo(1.25, 5);
    expect(drop(0.25)).toBeCloseTo(1.25, 5);
    // Down the same walls they stay above the bottom of the screen...
    expect(drop(-0.12)).toBeCloseTo(2.45, 5);
    // ...and the camera never goes under the road it stands on.
    const steep = -0.3;
    expect(drop(steep)).toBeCloseTo(RIDERS * 0.3 * RELIEF + 0.6, 5);
  });
});

describe('nextPose', () => {
  it('stands up a steep climb ridden slowly, and sits again near the top', () => {
    expect(nextPose('seated', 0.09, 5, 70)).toBe('standing');
    expect(nextPose('standing', 0.065, 5, 70)).toBe('standing');
    expect(nextPose('standing', 0.04, 5, 70)).toBe('seated');
  });

  it('stays seated on a climb ridden fast, or stopped', () => {
    expect(nextPose('seated', 0.09, 9, 90)).toBe('seated');
    expect(nextPose('seated', 0.09, 0, 0)).toBe('seated');
  });

  it('tucks down a fast descent', () => {
    expect(nextPose('seated', -0.05, 14, 0)).toBe('tuck');
    expect(nextPose('tuck', -0.02, 12, 0)).toBe('tuck');
    expect(nextPose('tuck', -0.005, 12, 0)).toBe('seated');
    expect(nextPose('seated', -0.05, 8, 80)).toBe('seated');
  });

  it('stands to sprint on any road, and sits again once the effort eases', () => {
    expect(nextPose('seated', 0, 12, 110, 1.6)).toBe('standing');
    expect(nextPose('tuck', -0.05, 14, 100, 1.6)).toBe('standing');
    expect(nextPose('standing', 0, 12, 110, 1.4)).toBe('standing');
    expect(nextPose('standing', 0, 12, 110, 1.1)).toBe('seated');
    expect(nextPose('seated', 0, 12, 110, 1.4)).toBe('seated');
    expect(nextPose('seated', 0, 0, 0, 2)).toBe('seated');
  });
});

describe('gradeAt', () => {
  it('reads the slope of the road as rise over run', () => {
    for (const d of [200, 900, 2000]) {
      const expected = (elevationAt(course, d + 15) - elevationAt(course, d - 15)) / 30;
      expect(gradeAt(course, d)).toBeCloseTo(expected);
    }
  });
});
