import { describe, expect, it } from 'vitest';
import { SeededRandom } from '../engine/seeded-random';
import { ROAD_HALF_M } from './sketch-course';
import {
  GATE_ARCH,
  HILL_HALF_M,
  PORTAL_RING,
  TUNNEL_ARCH,
  TUNNEL_CROWN_M,
  TUNNEL_HALF_M,
  battlements,
  gate,
  heightOn,
  hillTrees,
  layHouses,
  portalHill,
  viaduct,
} from './sketch-structures';

describe('sketch structures', () => {
  it('opens a tunnel wider than the road, its ring around its vault', () => {
    expect(TUNNEL_HALF_M).toBeGreaterThan(ROAD_HALF_M);
    const top = (s: readonly (readonly [number, number])[]) => Math.max(...s.map((p) => p[1]));
    expect(top(TUNNEL_ARCH)).toBeCloseTo(TUNNEL_CROWN_M, 0);
    expect(top(PORTAL_RING)).toBeGreaterThan(top(TUNNEL_ARCH));
    expect(Math.max(...GATE_ARCH.map((p) => p[0]))).toBeGreaterThan(ROAD_HALF_M);
  });

  it('puts the mouth in a hill that stands over it and comes down to the ground', () => {
    for (let seed = 1; seed < 60; seed++) {
      const hill = portalHill(seed);
      expect(hill[0]).toEqual([-HILL_HALF_M, 0]);
      expect(hill[hill.length - 1]).toEqual([HILL_HALF_M, 0]);
      expect(heightOn(hill, 0)).toBeGreaterThan(TUNNEL_CROWN_M + 4);
      for (const [lateral, h] of hillTrees(seed, hill)) {
        expect(Math.abs(lateral)).toBeLessThan(HILL_HALF_M);
        expect(h).toBeLessThanOrEqual(heightOn(hill, lateral));
      }
    }
    expect(portalHill(7)).toEqual(portalHill(7));
  });

  it('spans the road with the middle arch of a viaduct', () => {
    const v = viaduct(3);
    expect(v.arches[0]).toEqual({ at: 0, half: v.arches[0].half });
    expect(v.arches[0].half).toBeGreaterThan(ROAD_HALF_M);
    expect(v.spring).toBeGreaterThan(4.5);
    expect(v.height).toBeGreaterThan(v.spring + v.arches[0].half);
  });

  it('builds a gate with towers either side of the arch and crenellations along the top', () => {
    const g = gate(5);
    expect(g.towerAt - g.towerHalf).toBeGreaterThan(ROAD_HALF_M);
    expect(g.tower).toBeGreaterThan(g.wall);
    const top = battlements(-10, 10, 8, 1.1);
    expect(top[0][0]).toBe(-10);
    expect(top[top.length - 1][0]).toBe(10);
    for (const [, h] of top) expect(h === 8 || h > 8).toBe(true);
  });

  it('lines a street with houses off the road, in order, none in a kept-clear spot', () => {
    const style = {
      share: 1,
      walls: ['#a33'],
      roofs: ['#444'],
      roof: 'step' as const,
      floors: [2, 4] as [number, number],
    };
    const clear = (d: number) => d > 100 && d < 130;
    const houses = layHouses(0, 300, 1, style, new SeededRandom(9), clear);
    expect(houses.length).toBeGreaterThan(10);
    let end = 0;
    for (const h of houses) {
      expect(h.d).toBeGreaterThanOrEqual(end - 1e-9);
      end = h.d + h.length;
      expect(end).toBeLessThanOrEqual(300);
      expect(h.out).toBeGreaterThan(ROAD_HALF_M + 2);
      expect(h.floors).toBeGreaterThanOrEqual(2);
      expect(h.floors).toBeLessThanOrEqual(4);
      expect(clear(h.d) || clear(h.d + h.length)).toBe(false);
    }
  });
});
