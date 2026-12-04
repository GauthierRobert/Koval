import { describe, expect, it } from 'vitest';
import { RouteTrack } from '../engine/route-track';
import { findMap, ROUTE_MAPS } from '../maps/route-catalog';
import { miniMapGeometry, profileGeometry, summarize } from './map-geometry';

describe('map geometry', () => {
  const map = findMap('alpine');
  const track = RouteTrack.fromPlan(map.plan, map.elevation, map.loop);

  it('fits the route inside the mini-map', () => {
    const geo = miniMapGeometry(map, track);
    expect(geo.path.startsWith('M')).toBe(true);
    const nums = geo.path.match(/[\d.]+/g)!.map(Number);
    nums.forEach((n) => {
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(200);
    });
  });

  it('puts higher points higher on the profile', () => {
    const geo = profileGeometry(map, track);
    expect(geo.yAt(geo.maxZ)).toBeLessThan(geo.yAt(geo.minZ));
    expect(geo.xAt(track.length)).toBe(geo.width);
  });

  it('summarises every map', () => {
    ROUTE_MAPS.forEach((m) => {
      const s = summarize(m);
      expect(s.lengthKm).toBeGreaterThan(5);
      expect(s.sparkline).toContain('Z');
    });
  });
});
