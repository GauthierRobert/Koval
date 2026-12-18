import { describe, expect, it } from 'vitest';

import { SeededRandom } from '../engine/seeded-random';
import { REGIONS } from '../maps/world/world-regions';
import { Placed, Terrain } from './sketch-course';
import { FAR_FROM_M, FAR_TO_M, plantFarScenery } from './sketch-far-scenery';

function plant(region: keyof typeof REGIONS, terrain = Terrain.Open, seed = 7): Placed[] {
  const out: Placed[] = [];
  plantFarScenery(
    { length: 4000, regionAt: () => REGIONS[region], terrainAt: () => terrain },
    new SeededRandom(seed),
    (p) => out.push(p),
  );
  return out;
}

describe('plantFarScenery', () => {
  it('plants every region, far from the road and on the road it was given', () => {
    for (const id of Object.keys(REGIONS) as (keyof typeof REGIONS)[]) {
      const items = plant(id);
      expect(items.length, id).toBeGreaterThan(20);
      for (const p of items) {
        expect(p.rich).toBe(true);
        expect(Math.abs(p.lateral), `${id} ${p.kind}`).toBeGreaterThanOrEqual(FAR_FROM_M);
        expect(Math.abs(p.lateral), `${id} ${p.kind}`).toBeLessThanOrEqual(FAR_TO_M + 80);
        expect(p.d).toBeGreaterThanOrEqual(0);
        expect(p.d).toBeLessThanOrEqual(4000);
      }
    }
  });

  it('is the same every time for the same dice', () => {
    expect(plant('flanders')).toEqual(plant('flanders'));
    expect(plant('flanders', Terrain.Open, 8)).not.toEqual(plant('flanders'));
  });

  it('mixes many kinds of drawings where the region has them', () => {
    const kinds = new Set(plant('flanders').map((p) => p.kind));
    expect(kinds.size).toBeGreaterThanOrEqual(10);
    // Things that only stand out in the fields: a village church, a hedge, an orchard.
    expect(kinds.has('church')).toBe(true);
    expect(kinds.has('hedge')).toBe(true);
    expect(kinds.has('apple')).toBe(true);
  });

  it('leaves open ground between its compositions', () => {
    const ds = plant('flanders')
      .filter((p) => p.lateral > 0)
      .map((p) => p.d)
      .sort((a, b) => a - b);
    let widest = 0;
    for (let i = 1; i < ds.length; i++) widest = Math.max(widest, ds[i] - ds[i - 1]);
    expect(widest).toBeGreaterThan(80);
  });

  it('keeps trees, houses and herds below the rock line', () => {
    const kinds = new Set(plant('alpine', Terrain.Rock).map((p) => p.kind));
    expect([...kinds]).toEqual(['rock']);
  });

  it('builds no hamlet on a hillside', () => {
    const kinds = new Set(plant('alpine', Terrain.Slopes).map((p) => p.kind));
    expect(kinds.has('chalet')).toBe(false);
    expect(kinds.has('church')).toBe(false);
    expect(kinds.has('pine')).toBe(true);
  });
});
