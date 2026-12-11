import { describe, expect, it } from 'vitest';
import { AMBIANCES, mixHex, resolveAmbiance, withAmbiance } from './ambiance';
import { ROUTE_MAPS } from './route-catalog';

describe('ambiance', () => {
  it('leaves the route untouched by day', () => {
    expect(withAmbiance(ROUTE_MAPS[0], 'day')).toBe(ROUTE_MAPS[0]);
  });

  it('relights every route without touching its ground, road or shape', () => {
    for (const map of ROUTE_MAPS)
      for (const ambiance of AMBIANCES.filter((a) => a !== 'day')) {
        const lit = withAmbiance(map, ambiance);
        expect(lit.theme.skyTop).not.toBe(map.theme.skyTop);
        expect(lit.theme.grass).toBe(map.theme.grass);
        expect(lit.theme.road).toBe(map.theme.road);
        expect(lit.plan).toBe(map.plan);
        expect(lit.theme.fogFar).toBeGreaterThan(lit.theme.fogNear);
        expect(lit.theme.cloudCover ?? 0).toBeLessThanOrEqual(1);
      }
  });

  it('keeps the sun above the horizon', () => {
    for (const ambiance of AMBIANCES)
      expect(withAmbiance(ROUTE_MAPS[0], ambiance).theme.sunElevation ?? 36).toBeGreaterThan(0);
  });

  it('varies from ride to ride on auto and obeys an explicit choice', () => {
    const seen = new Set(Array.from({ length: 6 }, (_, i) => resolveAmbiance('auto', i)));
    expect(seen.size).toBe(AMBIANCES.length);
    expect(resolveAmbiance('dusk', 3)).toBe('dusk');
  });

  it('blends colours channel by channel', () => {
    expect(mixHex(0x000000, 0xffffff, 0.5)).toBe(0x808080);
    expect(mixHex(0x102030, 0xa0b0c0, 0)).toBe(0x102030);
    expect(mixHex(0x102030, 0xa0b0c0, 1)).toBe(0xa0b0c0);
  });
});
