import { describe, expect, it } from 'vitest';
import { LOCK_M, WorldRoute } from './world-route';
import { WORLD_INDEX } from '../maps/world/world-map';

describe('WorldRoute', () => {
  it('starts on the road asked for, from the place asked for', () => {
    const road = WORLD_INDEX.roadsAt('P1')[0];
    const route = new WorldRoute({ node: 'P1', road: road.id }, 1);
    const first = route.heldLegs[0];
    expect(first.road.id).toBe(road.id);
    expect(first.from.id).toBe('P1');
    expect(first.start).toBe(0);
    expect(route.elevationAt(0)).toBeCloseTo(WORLD_INDEX.node('P1')!.z, 0);
  });

  it('offers the roads of the junction ahead, left to right, one picked at random', () => {
    const route = new WorldRoute({ node: 'P1' }, 2);
    const j = route.junction;
    expect(j.at).toBe(route.heldLegs[0].length);
    expect(j.options.length).toBeGreaterThan(0);
    for (let i = 1; i < j.options.length; i++)
      expect(j.options[i].angle).toBeLessThanOrEqual(j.options[i - 1].angle);
    expect(j.byUser).toBe(false);
    expect(route.heldLegs[1].road.id).toBe(j.options[j.chosen].road.id);
  });

  it('lets the rider change the road until the junction is near, then makes it final', () => {
    const route = new WorldRoute({ node: 'P1' }, 3);
    const j = route.junction;
    const pick = (j.chosen + 1) % j.options.length;
    const version = route.version;
    route.choose(pick);
    expect(route.version).toBe(j.options.length > 1 ? version + 1 : version);
    expect(route.heldLegs[1].road.id).toBe(j.options[pick].road.id);
    expect(route.update(j.at - LOCK_M - 1)).toBe(false);
    expect(route.update(j.at - LOCK_M)).toBe(true);
    // The next junction is now the open one, and the road picked is ridden.
    expect(route.junction.at).toBeGreaterThan(j.at);
    expect(route.ridden.has(j.options[pick].road.id)).toBe(true);
  });

  it('keeps the road continuous across a junction', () => {
    const route = new WorldRoute({ node: 'A1' }, 4);
    const at = route.junction.at;
    const a = route.sample(at - 2.5);
    const b = route.sample(at + 2.5);
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThan(8);
    expect(Math.abs(b.z - a.z)).toBeLessThan(1.5);
  });

  it('rides on for ever and only holds the roads around the rider', () => {
    const route = new WorldRoute({ node: 'L1' }, 5);
    let d = 0;
    for (let i = 0; i < 400; i++) {
      d += 500;
      route.update(d);
      expect(route.end).toBeGreaterThan(d + LOCK_M - 1);
      expect(route.heldLegs.length).toBeLessThanOrEqual(6);
    }
    expect(route.ridden.size).toBeGreaterThan(8);
    expect(Number.isFinite(route.elevationAt(d))).toBe(true);
  });

  it('rides the same world for the same seed', () => {
    const roads = (seed: number) => {
      const route = new WorldRoute({ node: 'T1' }, seed);
      for (let d = 0; d < 60_000; d += 400) route.update(d);
      return [...route.ridden];
    };
    expect(roads(9)).toEqual(roads(9));
  });
});
