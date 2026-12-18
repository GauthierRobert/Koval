import { describe, expect, it } from 'vitest';
import { GameSession } from '../engine/game-session';
import { WORLD_INDEX } from '../maps/world/world-map';
import { curvatureAt } from './sketch-course';
import { Camera, focalPx, leanAt, placeOnRoad, projectRoad } from './sketch-projection';
import { buildCourse } from './sketch-route';

const L1 = WORLD_INDEX.node('L1')!;
const climbing = [...WORLD_INDEX.roadsAt('L1')].sort(
  (a, b) => WORLD_INDEX.otherEnd(b, L1.id).z - WORLD_INDEX.otherEnd(a, L1.id).z,
)[0];
const session = new GameSession({ node: 'L1', road: climbing.id }, 75, undefined, 1);
const course = buildCourse('ride', session.track, 0, { start: '' });
const pose = { back: 6.5, height: 2.3, horizon: 0.4 };

function camera(riderD: number): Camera {
  return { course, riderD, camY: 0, pose, width: 1280, height: 720, drawM: 1500 };
}

/** The sharpest bend of the route. */
function sharpestBend(): number {
  let best = 0;
  for (let d = 100; d < course.length - 100; d += 5)
    if (Math.abs(curvatureAt(course, d)) > Math.abs(curvatureAt(course, best))) best = d;
  return best;
}

describe('road projection', () => {
  it('keeps the rider in the middle of the screen', () => {
    const cam = camera(1234);
    expect(placeOnRoad(cam, 1234).x).toBeCloseTo(640, 6);
  });

  it('draws slices nearest first, each farther than the last', () => {
    const slices = projectRoad(camera(800));
    expect(slices.length).toBeGreaterThan(40);
    for (let i = 1; i < slices.length; i++) expect(slices[i].z).toBeGreaterThan(slices[i - 1].z);
    expect(slices[slices.length - 1].z).toBeLessThanOrEqual(1500 + 60);
  });

  it('moves smoothly through the sharpest bend: the picture never jerks between frames', () => {
    const bend = sharpestBend();
    // One frame at 12 m/s and 60 fps is 0.2 m. A point 40 m ahead sweeps across the screen
    // in a hairpin, but its speed across may only change a little from frame to frame.
    let worst = 0;
    let before = Number.NaN;
    for (let d = bend - 60; d < bend + 60; d += 0.2) {
      const a = placeOnRoad(camera(d), d + 40);
      const b = placeOnRoad(camera(d + 0.2), d + 40.2);
      const step = b.x - a.x;
      if (!Number.isNaN(before)) worst = Math.max(worst, Math.abs(step - before));
      before = step;
    }
    expect(worst).toBeLessThan(1.5);
  });

  it('leans the riders into the bend, more at speed, never when stopped', () => {
    const bend = sharpestBend();
    const side = Math.sign(curvatureAt(course, bend));
    expect(Math.sign(leanAt(course, bend, 10))).toBe(side);
    expect(Math.abs(leanAt(course, bend, 12))).toBeGreaterThan(Math.abs(leanAt(course, bend, 4)));
    expect(leanAt(course, bend, 0)).toBeCloseTo(0, 9);
    expect(Math.abs(leanAt(course, bend, 30))).toBeLessThanOrEqual(0.3);
  });
});

describe('zoom', () => {
  /** Where the rider's wheels touch the road, as a share of the screen's height. */
  const wheels = (width: number, height: number) =>
    pose.horizon + (pose.height * focalPx(width, height)) / pose.back / height;

  it('grows with the screen up to 16:9', () => {
    expect(focalPx(1280, 720)).toBeCloseTo(768, 6);
    expect(focalPx(390, 844)).toBeCloseTo(506.4, 6);
  });

  it('shows more country, not larger riders, on a wider screen', () => {
    expect(focalPx(2560, 1080)).toBeCloseTo(focalPx(1920, 1080), 6);
    expect(focalPx(844, 390)).toBeCloseTo(focalPx((390 * 16) / 9, 390), 6);
  });

  it('keeps the wheels above the dials on every screen', () => {
    for (const [w, h] of [
      [844, 390],
      [2560, 1080],
      [1920, 1080],
      [1024, 768],
      [390, 844],
    ])
      expect(wheels(w, h)).toBeLessThan(0.79);
  });
});
