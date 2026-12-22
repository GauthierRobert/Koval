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

  // Places have up to six roads: arriving by one of them leaves up to five to choose from.
  describe.each([
    ['four roads', 'P7'],
    ['five roads', 'O3'],
    ['five roads', 'A2'],
    ['six roads', 'L6'],
    ['six roads', 'T3'],
  ])('at a place with %s (%s)', (_, place) => {
    const roads = WORLD_INDEX.roadsAt(place);
    const arriving = roads[0];
    const from = WORLD_INDEX.otherEnd(arriving, place).id;
    const arrive = (seed: number) => new WorldRoute({ node: from, road: arriving.id }, seed);

    it('offers every other road once, left to right', () => {
      const j = arrive(1).junction;
      expect(j.node.id).toBe(place);
      expect(j.options).toHaveLength(roads.length - 1);
      expect(new Set(j.options.map((o) => o.road.id)).size).toBe(roads.length - 1);
      expect(j.options.some((o) => o.road.id === arriving.id)).toBe(false);
      for (let i = 1; i < j.options.length; i++)
        expect(j.options[i].angle).toBeLessThanOrEqual(j.options[i - 1].angle);
    });

    it('takes whichever road the rider picks, and ignores a pick that is not on the card', () => {
      const count = roads.length - 1;
      for (let pick = 0; pick < count; pick++) {
        const route = arrive(7);
        const j = route.junction;
        route.choose(pick);
        expect(route.junction.chosen).toBe(pick);
        expect(route.junction.byUser).toBe(true);
        route.choose(count);
        route.choose(-1);
        expect(route.junction.chosen).toBe(pick);
        route.update(j.at - LOCK_M);
        expect(route.legAt(j.at + 10).road.id).toBe(j.options[pick].road.id);
        expect(route.nextTurn(j.at - 100)?.to.id).toBe(j.options[pick].to.id);
      }
    });

    it('lets grandma pick any of them when the rider does not', () => {
      const picked = new Set<number>();
      for (let seed = 1; seed <= 200; seed++) {
        const j = arrive(seed).junction;
        expect(j.byUser).toBe(false);
        expect(j.chosen).toBeGreaterThanOrEqual(0);
        expect(j.chosen).toBeLessThan(j.options.length);
        picked.add(j.chosen);
      }
      expect(picked.size).toBe(roads.length - 1);
    });
  });

  it('goes round, left to itself: no road is ridden twice while a new one leaves the place', () => {
    let again = 0;
    let junctions = 0;
    // A start in each corner of the world: laying the roads out takes a while.
    for (const node of WORLD_INDEX.world.nodes.filter((_, i) => i % 12 === 0)) {
      const route = new WorldRoute({ node: node.id, road: null }, 7);
      const ridden = new Set([route.heldLegs[0].road.id]);
      for (let i = 0; i < 15; i++) {
        const j = route.junction;
        const road = j.options[j.chosen].road.id;
        if (ridden.has(road)) {
          again++;
          expect(j.options.every((o) => ridden.has(o.road.id))).toBe(true);
        }
        ridden.add(road);
        junctions++;
        route.update(j.at + 1);
      }
    }
    // Some 150 km a ride: hardly ever back over a road already taken.
    expect(again / junctions).toBeLessThan(0.02);
  });

  it('never calls two roads "straight on", nor another road a U-turn', () => {
    let crowded = 0;
    for (const road of WORLD_INDEX.world.roads)
      for (const from of [road.from, road.to]) {
        const j = new WorldRoute({ node: from, road: road.id }, 1).junction;
        const ahead = j.options.filter((o) => Math.abs(o.angle) < (28 * Math.PI) / 180);
        if (ahead.length > 1) crowded++;
        const label = `${road.id} from ${from}`;
        expect(j.options.filter((o) => o.turn === 'straight').length, label).toBe(
          ahead.length ? 1 : 0,
        );
        // Of two roads nearly dead ahead, the one to the left of the other says so.
        for (let i = 1; i < j.options.length; i++) {
          const order = ['left', 'straight', 'right', 'back'];
          const [a, b] = [j.options[i - 1], j.options[i]];
          if (a.turn !== 'back' && b.turn !== 'back')
            expect(order.indexOf(a.turn), label).toBeLessThanOrEqual(order.indexOf(b.turn));
        }
        const deadEnd = j.options.length === 1 && j.options[0].road.id === road.id;
        expect(
          j.options.some((o) => o.turn === 'back'),
          label,
        ).toBe(deadEnd);
      }
    // The case exists in this world: the rule is not tested on nothing.
    expect(crowded).toBeGreaterThan(5);
  });
});
