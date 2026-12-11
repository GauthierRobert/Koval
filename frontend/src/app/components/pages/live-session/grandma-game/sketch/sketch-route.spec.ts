import { describe, expect, it } from 'vitest';
import { GameSession } from '../engine/game-session';
import { ROUTE_MAPS } from '../maps/route-catalog';
import { AHEAD_M, curvatureAt, elevationAt, headingAt, lateralAt } from './sketch-course';
import { LOOKS } from './sketch-looks';
import { buildCourse } from './sketch-route';
import { ART_FILES } from './sketch-sprites';

function courseOf(id: string) {
  const map = ROUTE_MAPS.find((m) => m.id === id)!;
  const session = new GameSession(map, 75);
  return { map, session, course: buildCourse(map, session.track, session.climbs, { start: 'GO' }) };
}

describe('buildCourse', () => {
  it.each(ROUTE_MAPS.map((m) => m.id))('draws %s from its track', (id) => {
    const { session, course } = courseOf(id);
    const track = session.track;
    expect(course.length).toBeCloseTo(track.length, 5);
    expect(course.look).toBe(LOOKS[id]);
    // The road climbs where the route climbs.
    for (const d of [0, track.length * 0.3, track.length * 0.7])
      expect(elevationAt(course, d)).toBeCloseTo(track.elevationAt(d), 0);
    // Scenery is sorted along the road and every drawing exists.
    const ds = course.scenery.map((p) => p.d);
    expect([...ds].sort((a, b) => a - b)).toEqual(ds);
    expect(course.scenery.length).toBeGreaterThan(50);
    for (const p of course.scenery)
      if (p.kind !== 'arch' && p.kind !== 'sign') expect(ART_FILES).toHaveProperty(p.kind);
    expect(course.scenery.some((p) => p.kind === 'arch' && p.label === 'GO')).toBe(true);
  });

  it('never puts scenery on the road', () => {
    for (const map of ROUTE_MAPS) {
      const { course } = courseOf(map.id);
      for (const p of course.scenery)
        if (p.kind !== 'arch')
          expect(Math.abs(p.lateral), `${map.id} ${p.kind}`).toBeGreaterThan(2.6);
    }
  });

  it('closes a loop: the road ahead of the line is the start of the lap again', () => {
    const { course } = courseOf('polder');
    expect(course.loop).toBe(true);
    const turn = headingAt(course, course.length + 200) - headingAt(course, 200);
    // One lap later the road points the same way, a whole number of turns on.
    expect(Math.abs(turn / (Math.PI * 2))).toBeCloseTo(1, 1);
    expect(course.scenery.some((p) => p.d > course.length && p.d < course.length + AHEAD_M)).toBe(
      true,
    );
  });

  it('has a continuous road: no kink in position or direction between samples', () => {
    const { course } = courseOf('alpine');
    for (let d = 10; d < course.length - 10; d += 3.7) {
      expect(Math.abs(lateralAt(course, d + 1) - lateralAt(course, d))).toBeLessThan(40);
      expect(Math.abs(curvatureAt(course, d))).toBeLessThan(0.2);
    }
  });

  it('marks every climb with a sign at its foot and a flag at its top', () => {
    const { session, course } = courseOf('alpine');
    expect(session.climbs.length).toBeGreaterThan(0);
    for (const climb of session.climbs) {
      expect(
        course.scenery.some((p) => p.kind === 'sign' && Math.abs(p.d - climb.start) < 30),
      ).toBe(true);
      expect(course.scenery.some((p) => p.kind === 'flag' && Math.abs(p.d - climb.end) < 30)).toBe(
        true,
      );
    }
  });
});
