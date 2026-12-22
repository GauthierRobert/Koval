import { describe, expect, it } from 'vitest';
import { SeededRandom } from '../../engine/seeded-random';
import { designOf, layPieces, roadTrack, townAt } from './road-design';
import { WORLD, WORLD_INDEX } from './world-map';
import { REGIONS } from './world-regions';
import type { FeatureKind } from './world-types';

/** The sharpest change of heading over 60 m of a road's track, degrees. */
function sharpestTurn(roadId: string): number {
  const road = WORLD.roads.find((r) => r.id === roadId)!;
  const t = roadTrack(road);
  let sharp = 0;
  for (let i = 12; i < t.count - 12; i += 4) {
    const h1 = Math.atan2(t.ys[i] - t.ys[i - 12], t.xs[i] - t.xs[i - 12]);
    const h2 = Math.atan2(t.ys[i + 12] - t.ys[i], t.xs[i + 12] - t.xs[i]);
    let dh = Math.abs(h2 - h1);
    if (dh > Math.PI) dh = 2 * Math.PI - dh;
    sharp = Math.max(sharp, (dh * 180) / Math.PI);
  }
  return sharp;
}

describe('road design', () => {
  it('builds every kind of structure somewhere in the world', () => {
    const counts = new Map<FeatureKind, number>();
    for (const r of WORLD.roads)
      for (const f of designOf(r).features) counts.set(f.kind, (counts.get(f.kind) ?? 0) + 1);
    const kinds: FeatureKind[] = [
      'tunnel',
      'bridge',
      'flyover',
      'overpass',
      'viaduct',
      'gate',
      'town',
      'avenue',
    ];
    for (const k of kinds) expect(counts.get(k) ?? 0, k).toBeGreaterThanOrEqual(10);
    // A good part of the roads go through a village, and many through a tunnel.
    expect(counts.get('town')!).toBeGreaterThan(WORLD.roads.length * 0.4);
    expect(counts.get('tunnel')!).toBeGreaterThan(100);
  });

  it('lays structures along the road in order, apart, inside the road', () => {
    for (const r of WORLD.roads) {
      const { features } = designOf(r);
      let end = -1;
      for (const f of features) {
        expect(f.from, r.id).toBeGreaterThanOrEqual(0);
        expect(f.to, r.id).toBeLessThanOrEqual(1);
        expect(f.to, r.id).toBeGreaterThanOrEqual(f.from);
        // A gate stands at a village's edge; nothing else overlaps.
        if (f.kind !== 'gate') expect(f.from, `${r.id} ${f.kind}`).toBeGreaterThanOrEqual(end);
        if (f.kind !== 'gate') end = Math.max(end, f.to);
      }
    }
  });

  it('keeps the climb of a famous climb as it is: built only on its approach', () => {
    for (const r of WORLD.roads) {
      const design = designOf(r);
      if (!design.climb) continue;
      for (const f of design.features)
        expect(f.to, `${r.id} ${f.kind}`).toBeLessThanOrEqual(design.climb.from + 1e-9);
    }
  });

  it('gives a village the same streets from every road into it', () => {
    for (const n of WORLD.nodes) {
      const town = townAt(n);
      if (!town) continue;
      for (const r of WORLD_INDEX.roadsAt(n.id)) {
        if (r.climb && r.to === n.id) continue;
        const { features, length } = designOf(r);
        const atStart = r.from === n.id;
        const street = features.find(
          (f) => f.kind === 'town' && (atStart ? f.from === 0 : f.to === 1),
        );
        if (!street) continue;
        const metres = (street.to - street.from) * length;
        // Capped on a short road, else the village's own length.
        expect(metres, `${r.id} at ${n.id}`).toBeLessThanOrEqual(town.metres + 1);
      }
    }
  });

  it('makes roads that differ: few dead straight, many with real corners', () => {
    const turns = WORLD.roads.map((r) => sharpestTurn(r.id));
    const straight = turns.filter((t) => t < 10).length / turns.length;
    const cornered = turns.filter((t) => t > 45).length / turns.length;
    expect(straight).toBeLessThan(0.15);
    expect(cornered).toBeGreaterThan(0.35);
  });

  it('mixes the pieces of a road: straights, sweeps, corners and esses', () => {
    const kinds = new Set<string>();
    const style = { ...REGIONS.ardennes.road, moves: {} };
    for (let seed = 1; seed <= 40; seed++)
      for (const p of layPieces(9000, style, 1, new SeededRandom(seed))) {
        kinds.add(p.move);
        expect(p.length, p.move).toBeGreaterThan(0);
      }
    expect([...kinds].sort()).toEqual(['corner', 'esses', 'straight', 'sweep']);
  });
});
