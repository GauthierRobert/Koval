import { describe, expect, it } from 'vitest';
import { EVENT_DEFS } from '../../engine/race-events';
import { ART_FILES } from '../../sketch/sketch-sprites';
import { climbFigures, monumentClimb } from './monument-climbs';
import { roadTrack } from './road-design';
import { WORLD, WORLD_INDEX } from './world-map';
import { REGIONS, REGION_IDS } from './world-regions';
import type { WorldRoad } from './world-types';

describe('the world', () => {
  it('is much bigger than a route: close to two thousand kilometres of road', () => {
    const km = WORLD.roads.reduce((sum, r) => sum + roadTrack(r).length, 0) / 1000;
    expect(km).toBeGreaterThan(1800);
  });

  it('has unique places and roads between known places', () => {
    expect(new Set(WORLD.nodes.map((n) => n.id)).size).toBe(WORLD.nodes.length);
    expect(new Set(WORLD.roads.map((r) => r.id)).size).toBe(WORLD.roads.length);
    for (const r of WORLD.roads) {
      expect(WORLD_INDEX.node(r.from), r.id).toBeDefined();
      expect(WORLD_INDEX.node(r.to), r.id).toBeDefined();
    }
  });

  it('is one piece: every place can be reached from every other', () => {
    const seen = new Set([WORLD.nodes[0].id]);
    const queue = [WORLD.nodes[0].id];
    while (queue.length) {
      const id = queue.shift()!;
      for (const r of WORLD_INDEX.roadsAt(id)) {
        const next = WORLD_INDEX.otherEnd(r, id).id;
        if (!seen.has(next)) {
          queue.push(next);
          seen.add(next);
        }
      }
    }
    expect(seen.size).toBe(WORLD.nodes.length);
  });

  it('offers a choice at most places', () => {
    const forks = WORLD.nodes.filter((n) => WORLD_INDEX.roadsAt(n.id).length >= 3).length;
    expect(forks).toBeGreaterThan(WORLD.nodes.length * 0.5);
  });

  it('has a way round from every place: never the same road out and back', () => {
    for (const start of WORLD.nodes) {
      const roads = WORLD_INDEX.roadsAt(start.id);
      expect(roads.length, start.name).toBeGreaterThanOrEqual(2);
      const loops = roads.map((first) => shortestLoop(start.id, first));
      expect(Math.min(...loops) / 1000, start.name).toBeLessThan(45);
    }
  });

  it('offers every region once, the fantastic ones last', () => {
    expect([...REGION_IDS].sort()).toEqual(Object.keys(REGIONS).sort());
    const firstFantastic = REGION_IDS.findIndex((id) => REGIONS[id].fantastic);
    expect(REGION_IDS.slice(firstFantastic).every((id) => REGIONS[id].fantastic)).toBe(true);
  });

  it('has every region on the map', () => {
    for (const id of REGION_IDS)
      expect(
        WORLD.nodes.some((n) => n.region === id),
        id,
      ).toBe(true);
  });

  for (const road of WORLD.roads) {
    it(`${road.id} is a rideable road`, () => {
      const track = roadTrack(road);
      // Long enough to choose the next road before the junction comes into sight.
      expect(track.length).toBeGreaterThan(2600);
      expect(track.length).toBeLessThan(16000);
      let max = 0;
      for (let d = 0; d < track.length; d += 25) max = Math.max(max, Math.abs(track.gradientAt(d)));
      // Only a famous climb may be steeper: it is as steep as it really is.
      const steepest = road.climb ? climbFigures(monumentClimb(road.climb)).steepest + 0.005 : 0.15;
      expect(max).toBeLessThan(Math.max(0.15, steepest));
      const a = WORLD_INDEX.node(road.from)!;
      const b = WORLD_INDEX.node(road.to)!;
      expect(Math.hypot(track.xs[0] - a.x, track.ys[0] - a.y)).toBeLessThan(1);
      const n = track.count - 1;
      expect(Math.hypot(track.xs[n] - b.x, track.ys[n] - b.y)).toBeLessThan(1);
      expect(Math.abs(track.zs[0] - a.z)).toBeLessThan(0.01);
      expect(Math.abs(track.zs[n] - b.z)).toBeLessThan(0.01);
    });
  }

  it('only names known drawings and events', () => {
    for (const r of Object.values(REGIONS)) {
      r.events.forEach((e) => expect(EVENT_DEFS[e]).toBeDefined());
      [...r.scenery, ...r.landmarks, ...r.eggs].forEach((s) =>
        expect(ART_FILES[s.kind], `${r.id} ${s.kind}`).toBeDefined(),
      );
    }
  });
});

/** How long each road is, worked out once: laying a road out takes a while. */
const lengths = new Map<string, number>();
function lengthOf(road: WorldRoad): number {
  if (!lengths.has(road.id)) lengths.set(road.id, roadTrack(road).length);
  return lengths.get(road.id)!;
}

/** Metres of the shortest ride out of a place by `first` and back by another road. */
function shortestLoop(start: string, first: WorldRoad): number {
  const far = new Map([[WORLD_INDEX.otherEnd(first, start).id, lengthOf(first)]]);
  const open = [...far.keys()];
  while (open.length) {
    open.sort((a, b) => far.get(a)! - far.get(b)!);
    const here = open.shift()!;
    if (here === start) return far.get(start)!;
    for (const road of WORLD_INDEX.roadsAt(here)) {
      if (road === first) continue;
      const next = WORLD_INDEX.otherEnd(road, here).id;
      const d = far.get(here)! + lengthOf(road);
      if (d >= (far.get(next) ?? Infinity)) continue;
      far.set(next, d);
      if (!open.includes(next)) open.push(next);
    }
  }
  return Infinity;
}
