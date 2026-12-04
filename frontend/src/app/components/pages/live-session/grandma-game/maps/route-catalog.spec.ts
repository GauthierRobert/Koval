import { describe, expect, it } from 'vitest';
import { RouteTrack } from '../engine/route-track';
import { EVENT_DEFS } from '../engine/race-events';
import { findMap, ROUTE_MAPS } from './route-catalog';

describe('route catalog', () => {
  for (const map of ROUTE_MAPS) {
    describe(map.id, () => {
      const track = RouteTrack.fromPlan(map.plan, map.elevation, map.loop);

      it('is a realistic length', () => {
        expect(track.length).toBeGreaterThan(5000);
        expect(track.length).toBeLessThan(20000);
      });

      it('has road-like gradients', () => {
        let max = 0;
        for (let d = 0; d < track.length; d += 25)
          max = Math.max(max, Math.abs(track.gradientAt(d)));
        expect(max).toBeLessThan(0.2);
      });

      it('closes the loop smoothly when it is a loop', () => {
        if (!map.loop) return;
        const a = track.sample(1);
        const b = track.sample(track.length - 1);
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(5);
        expect(Math.abs(a.z - b.z)).toBeLessThan(1);
      });

      it('only uses known events and valid sections', () => {
        map.events.forEach((e) => expect(EVENT_DEFS[e]).toBeDefined());
        map.sections.forEach((s) => expect(s.to).toBeGreaterThan(s.from));
      });
    });
  }

  it('climbs for real on the alpine col', () => {
    const map = findMap('alpine');
    const track = RouteTrack.fromPlan(map.plan, map.elevation, map.loop);
    expect(track.totalAscent).toBeGreaterThan(550);
  });

  it('falls back to the first map for unknown ids', () => {
    expect(findMap('atlantis').id).toBe(ROUTE_MAPS[0].id);
  });
});
