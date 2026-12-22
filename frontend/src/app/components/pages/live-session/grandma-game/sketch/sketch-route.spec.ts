import { describe, expect, it } from 'vitest';
import { GameSession } from '../engine/game-session';
import { REGIONS } from '../maps/world/world-regions';
import { RegionId } from '../maps/world/world-types';
import { REGION_STARTS } from '../maps/world/world-starts';
import { WORLD_INDEX } from '../maps/world/world-map';
import {
  ROAD_HALF_M,
  curvatureAt,
  elevationAt,
  headingAt,
  lateralAt,
  lookAt,
  onSideRoad,
} from './sketch-course';
import { HANDOVER, LOOKS, blendLook } from './sketch-looks';
import { FOOT_M, blendLine, blendSteps, buildCourse } from './sketch-route';
import { ART_FILES } from './sketch-sprites';

function courseOf(region: RegionId, seed = 1) {
  const session = new GameSession({ node: REGION_STARTS[region] }, 75, undefined, seed);
  return { session, course: buildCourse('ride', session.track, 0, { start: 'GO' }) };
}

const regions = Object.keys(REGIONS) as RegionId[];

describe('buildCourse', () => {
  it.each(regions)('draws the road out of %s from its track', (id) => {
    const { session, course } = courseOf(id);
    const track = session.track;
    expect(course.length).toBeCloseTo(track.end, 5);
    expect(lookAt(course, 0)).toBe(LOOKS[id]);
    // The road climbs where the route climbs.
    for (const d of [0, track.end * 0.3, track.end * 0.7])
      expect(elevationAt(course, d)).toBeCloseTo(track.elevationAt(d), 0);
    // Scenery is sorted along the road and every drawing exists.
    const ds = course.scenery.map((p) => p.d);
    expect([...ds].sort((a, b) => a - b)).toEqual(ds);
    expect(course.scenery.length).toBeGreaterThan(30);
    for (const p of course.scenery)
      if (p.kind !== 'arch' && p.kind !== 'sign') expect(ART_FILES).toHaveProperty(p.kind);
    expect(course.scenery.some((p) => p.kind === 'arch' && p.label === 'GO')).toBe(true);
  });

  it('never puts scenery on the road, except what the road rides through', () => {
    const through = new Set(['arch', 'icearch', 'coralarch', 'rainbow', 'torii']);
    for (const id of regions) {
      const { course } = courseOf(id);
      for (const p of course.scenery)
        if (!through.has(p.kind))
          expect(Math.abs(p.lateral), `${id} ${p.kind}`).toBeGreaterThan(2.6);
    }
  });

  it('keeps the foot of wide drawings (kapok roots, ice blocks, firs, craters) off the road', () => {
    let wide = 0;
    for (const id of ['jungle', 'glacier', 'alpine', 'clouds', 'moon'] as RegionId[]) {
      const { course } = courseOf(id);
      for (const p of course.scenery) {
        const foot = FOOT_M[p.kind as keyof typeof FOOT_M];
        // Only what the regions scatter: landmarks and events are placed by hand, and the
        // trees on a tunnel's hill stand up on it, over the mouth.
        if (!foot || p.lift || Math.abs(p.lateral) > 59) continue;
        wide++;
        const edge = Math.abs(p.lateral) - foot * p.size;
        expect(edge, `${id} ${p.kind}`).toBeGreaterThanOrEqual(ROAD_HALF_M + 0.85);
      }
    }
    expect(wide).toBeGreaterThan(20);
  });

  it('has a continuous road: no kink in position or direction between samples', () => {
    const { course } = courseOf('alpine');
    for (let d = 10; d < course.length - 10; d += 3.7) {
      expect(Math.abs(lateralAt(course, d + 1) - lateralAt(course, d))).toBeLessThan(40);
      expect(Math.abs(curvatureAt(course, d))).toBeLessThan(0.2);
    }
  });

  it('moves on along the ride without turning the road under the rider', () => {
    const { session, course } = courseOf('polder', 3);
    const input = { powerW: 260, targetW: 260, paused: false };
    for (let t = 0; t < 600; t += 0.5) session.step(0.5, input);
    const d = session.race.riderDist;
    const next = buildCourse('ride', session.track, d, { start: 'GO' }, course);
    expect(next.origin).toBeGreaterThan(course.origin);
    expect(next.origin).toBeLessThanOrEqual(d);
    if (d < course.length) expect(headingAt(next, d)).toBeCloseTo(headingAt(course, d), 1);
    expect(next.length).toBeCloseTo(session.track.end, 5);
  });

  it('shows the roads not taken at a junction', () => {
    // A first road that ends where at least three roads meet.
    const road = WORLD_INDEX.roadsAt('P1').find(
      (r) => WORLD_INDEX.roadsAt(WORLD_INDEX.otherEnd(r, 'P1').id).length >= 3,
    )!;
    const session = new GameSession({ node: 'P1', road: road.id }, 75, undefined, 2);
    const course = buildCourse('ride', session.track, 0, { start: '' });
    expect(course.branches.length).toBeGreaterThan(0);
    expect(course.scenery.some((p) => p.kind === 'sign')).toBe(true);
  });

  it('marks every climb with a sign at its foot and a flag at its top', () => {
    const { session, course } = courseOf('alpine');
    for (const climb of session.climbs.filter((c) => c.end < course.length)) {
      expect(
        course.scenery.some((p) => p.kind === 'sign' && Math.abs(p.d - climb.start) < 30),
      ).toBe(true);
      expect(course.scenery.some((p) => p.kind === 'flag' && Math.abs(p.d - climb.end) < 30)).toBe(
        true,
      );
    }
  });

  it('dresses a famous climb for race day: its name at the foot and over the top', () => {
    const session = new GameSession({ node: 'A8', road: 'A8-A9' }, 75, undefined, 1);
    const course = buildCourse('ride', session.track, 0, { start: '' });
    const muur = session.climbs.find((c) => c.id === 'kapelmuur')!;
    const near = (d: number, within: number) => (p: { d: number }) => Math.abs(p.d - d) < within;
    const sign = course.scenery.find((p) => p.kind === 'sign' && near(muur.start, 5)(p));
    expect(sign?.label).toBe('Muur van Geraardsbergen  ↗ 1.1 km · 9.3% · max 20%');
    const banner = course.scenery.find((p) => p.kind === 'arch' && near(muur.end, 60)(p));
    expect(banner?.label).toBe('Muur van Geraardsbergen');
    // The chapel stands at the top, and the crowd lines the last 600 m.
    expect(course.scenery.some((p) => p.kind === 'church' && near(muur.end, 20)(p))).toBe(true);
    const fans = course.scenery.filter((p) => p.kind === 'fan' && p.d > muur.start);
    expect(fans.length).toBeGreaterThan(30);
    expect(Math.min(...fans.map((p) => p.d))).toBeLessThan(muur.end - 450);
    // A famous climb has its banner, not the flag of an ordinary one.
    expect(course.scenery.some((p) => p.kind === 'flag' && near(muur.end, 30)(p))).toBe(false);
  });

  it('writes the figures on the signs the way the rider reads them', () => {
    const session = new GameSession({ node: 'A8', road: 'A8-A9' }, 75, undefined, 1);
    const muur = session.climbs.find((c) => c.id === 'kapelmuur')!;
    const signIn = (lang: string) =>
      buildCourse('ride', session.track, 0, { start: '', lang }).scenery.find(
        (p) => p.kind === 'sign' && Math.abs(p.d - muur.start) < 5,
      )?.label;
    // French: decimal comma, a (non-breaking) space before the percent sign.
    expect(signIn('fr')).toBe('Muur van Geraardsbergen  ↗ 1,1 km · 9,3\u00a0% · max 20\u00a0%');
    // Asked again in English, the same road is not served from the French signs.
    expect(signIn('en')).toBe('Muur van Geraardsbergen  ↗ 1.1 km · 9.3% · max 20%');
  });

  it('plants nothing in the mouth of a side road', () => {
    let junctions = 0;
    for (const region of Object.keys(REGION_STARTS) as RegionId[]) {
      const { course } = courseOf(region);
      junctions += course.branches.length;
      for (const p of course.scenery)
        if (p.kind !== 'sign' && p.kind !== 'arch')
          expect(onSideRoad(course, p.d, p.lateral)).toBe(false);
    }
    expect(junctions).toBeGreaterThan(0);
  });
});

describe('onSideRoad', () => {
  const junction = { branches: [{ d: 1000, angle: Math.PI / 2 }] };

  it('is true along a road leaving to the right, and nowhere else', () => {
    expect(onSideRoad(junction, 1000, 20)).toBe(true);
    expect(onSideRoad(junction, 1000, 69)).toBe(true);
    expect(onSideRoad(junction, 1000, 80)).toBe(false);
    expect(onSideRoad(junction, 1000, -20)).toBe(false);
    expect(onSideRoad(junction, 1012, 20)).toBe(false);
    expect(onSideRoad(junction, 1012, 20, 10)).toBe(true);
  });

  it('follows a road leaving at an angle', () => {
    const fork = { branches: [{ d: 500, angle: -Math.PI / 4 }] };
    expect(onSideRoad(fork, 520, -20)).toBe(true);
    expect(onSideRoad(fork, 520, 20)).toBe(false);
    expect(onSideRoad(fork, 480, -20)).toBe(false);
  });
});

describe('blendLine', () => {
  it("goes from one country's line to the next", () => {
    expect(blendLine(400, 400, 0.3)).toBe(400);
    expect(blendLine(400, 800, 0)).toBe(400);
    expect(blendLine(400, 800, 0.5)).toBe(600);
    expect(blendLine(400, 800, 1)).toBe(800);
  });

  it('brings a line down from the sky toward a country that has one', () => {
    expect(blendLine(Infinity, 300, 0)).toBe(Infinity);
    expect(blendLine(Infinity, 300, 0.25)).toBe(1200);
    expect(blendLine(Infinity, 300, 1)).toBe(300);
    expect(blendLine(Infinity, Infinity, 0.5)).toBe(Infinity);
  });

  it('lifts a line away when leaving the only country that has one', () => {
    expect(blendLine(300, Infinity, 0)).toBe(300);
    expect(blendLine(300, Infinity, 0.5)).toBe(600);
    expect(blendLine(300, Infinity, 1)).toBe(Infinity);
  });
});

describe('the road from one region to the next', () => {
  const roads = WORLD_INDEX.world.roads
    .map((r) => [WORLD_INDEX.node(r.from)!.region, WORLD_INDEX.node(r.to)!.region] as const)
    .filter(([a, b]) => a !== b);
  const channels = (c: string) => {
    const n = Number.parseInt(c.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const gap = (x: string, y: string) =>
    Math.max(...channels(x).map((v, i) => Math.abs(v - channels(y)[i])));

  it('changes colour in steps too small to see', () => {
    for (const [a, b] of roads) {
      const steps = blendSteps(LOOKS[a], LOOKS[b]);
      const looks = Array.from({ length: steps + 2 }, (_, k) =>
        blendLook(LOOKS[a], LOOKS[b], k / (steps + 1)),
      );
      for (let k = 1; k < looks.length; k++) {
        // The one region pair far apart enough to hit the cap may take a slightly bigger step.
        expect(gap(looks[k - 1].verge, looks[k].verge), `${a}>${b}`).toBeLessThanOrEqual(8);
        expect(gap(looks[k - 1].open[0], looks[k].open[0]), `${a}>${b}`).toBeLessThanOrEqual(8);
      }
    }
  });

  it('hands over what cannot blend one thing at a time, far to near', () => {
    const shares = Object.values(HANDOVER);
    expect([...shares].sort()).toEqual(shares);
    for (const [a, b] of roads) {
      const steps = blendSteps(LOOKS[a], LOOKS[b]);
      // The first step at or past each share: a different one for each.
      const at = shares.map((s) => Math.ceil(s * (steps + 1)));
      expect(new Set(at).size, `${a}>${b}`).toBe(shares.length);
    }
    const a = LOOKS.polder;
    const b = LOOKS.icefield;
    const before = blendLook(a, b, HANDOVER.road - 0.01);
    const after = blendLook(a, b, HANDOVER.road + 0.01);
    expect(before.surface).toBe(a.surface);
    expect(after.surface).toBe(b.surface);
    expect(blendLook(a, b, HANDOVER.birds + 0.01).birds).toBe(b.birds);
    expect(blendLook(a, b, HANDOVER.land - 0.01).land).toBe(a);
    expect(blendLook(a, b, HANDOVER.land + 0.01).land).toBe(b);
  });
});
