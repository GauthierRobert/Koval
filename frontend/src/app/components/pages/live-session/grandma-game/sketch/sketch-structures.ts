/**
 * The shapes of what the road goes through, under and over (see `RoadFeature`): a tunnel's
 * cross-section and the hill it goes into, a viaduct's arches, a town gate, the houses of a
 * village street. Each is given in metres about the road's middle (lateral to the right,
 * height above the road), seeded so that a tunnel or a village is the same on every ride.
 * Pure: no canvas (`sketch-built.ts` draws them).
 */
import { SeededRandom } from '../engine/seeded-random';
import type { TownStyle } from '../maps/world/world-types';
import { House, ROAD_HALF_M } from './sketch-course';

/** A point of a shape: metres to the right of the road's middle, metres above the road. */
export type ShapePoint = readonly [lateral: number, height: number];

/** A tunnel is this wide either side of the middle, its walls this tall, its crown this high. */
export const TUNNEL_HALF_M = ROAD_HALF_M + 1.5;
export const TUNNEL_WALL_M = 4.2;
export const TUNNEL_CROWN_M = 6.4;

/** The vault over an opening `half` wide, its walls `wall` high and its crown at `crown`. */
export function vault(half: number, wall: number, crown: number, steps = 8): ShapePoint[] {
  const out: ShapePoint[] = [
    [-half, 0],
    [-half, wall],
  ];
  for (let k = 1; k < steps; k++) {
    const a = Math.PI - (k * Math.PI) / steps;
    out.push([half * Math.cos(a), wall + (crown - wall) * Math.sin(a)]);
  }
  out.push([half, wall], [half, 0]);
  return out;
}

/** The tunnel's cross-section, from the left foot of its wall over the crown to the right. */
export const TUNNEL_ARCH: readonly ShapePoint[] = vault(
  TUNNEL_HALF_M,
  TUNNEL_WALL_M,
  TUNNEL_CROWN_M,
);
/** The stone ring around a tunnel's mouth. */
export const PORTAL_RING: readonly ShapePoint[] = vault(
  TUNNEL_HALF_M + 0.9,
  TUNNEL_WALL_M + 0.4,
  TUNNEL_CROWN_M + 1.1,
);

/** How far the hill a tunnel goes into reaches either side of the road, metres. */
export const HILL_HALF_M = 170;

/**
 * The hill a tunnel goes into, as seen from in front of its mouth: its outline from the far
 * left to the far right, on the ground at both ends. Taller over the mouth than at its sides,
 * and never lower over the mouth than the stone ring and a few metres of rock.
 */
export function portalHill(seed: number): ShapePoint[] {
  const rng = new SeededRandom(seed);
  const tall = 20 + rng.next() * 22;
  // Its top is off to one side, now and then: a shoulder of the mountain rather than a dome.
  const lean = (rng.next() - 0.5) * 0.7;
  const n = 18;
  const out: ShapePoint[] = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * 2 - 1;
    const x = t * HILL_HALF_M;
    const shape = Math.max(0, 1 - ((t - lean) / (1 + Math.abs(lean))) ** 2) ** 0.7;
    const rough = i === 0 || i === n ? 0 : 0.82 + rng.next() * 0.3;
    let h = tall * shape * rough;
    if (Math.abs(x) < TUNNEL_HALF_M + 6) h = Math.max(h, TUNNEL_CROWN_M + 5 + rng.next() * 2);
    out.push([x, i === 0 || i === n ? 0 : h]);
  }
  return out;
}

/** The height of an outline at `lateral` (between its points). */
export function heightOn(outline: readonly ShapePoint[], lateral: number): number {
  for (let i = 1; i < outline.length; i++) {
    const [x0, h0] = outline[i - 1];
    const [x1, h1] = outline[i];
    if (lateral <= x1) return x1 > x0 ? h0 + ((h1 - h0) * (lateral - x0)) / (x1 - x0) : h1;
  }
  return 0;
}

/** Where trees stand on the hill over a tunnel: metres to the right, metres up its face. */
export function hillTrees(seed: number, outline: readonly ShapePoint[]): ShapePoint[] {
  const rng = new SeededRandom(seed ^ 0x5bd1);
  const out: ShapePoint[] = [];
  for (let k = 0; k < 9; k++) {
    const side = k % 2 ? 1 : -1;
    const lateral = side * (10 + rng.next() * HILL_HALF_M * 0.7);
    const h = heightOn(outline, lateral);
    if (h > 4) out.push([lateral, h - 0.8]);
  }
  return out;
}

/** A viaduct: how tall, how deep, and its arches (the one over the road first). */
export interface Viaduct {
  height: number;
  depth: number;
  half: number;
  /** Each arch's middle (metres to the right) and its half-span. */
  arches: { at: number; half: number }[];
  /** The springing of the arches (where the round starts), metres. */
  spring: number;
}

export const VIADUCT_HALF_M = 280;

export function viaduct(seed: number): Viaduct {
  const rng = new SeededRandom(seed);
  const height = 15 + rng.next() * 12;
  const half = TUNNEL_HALF_M + 0.8;
  const pier = 2.6 + rng.next() * 1.6;
  const pitch = half * 2 + pier;
  const arches = [{ at: 0, half }];
  for (let at = pitch; at < VIADUCT_HALF_M - half; at += pitch)
    arches.push({ at, half }, { at: -at, half });
  return { height, depth: 7, half: VIADUCT_HALF_M, arches, spring: height - 4 - half };
}

/** A town gate: the gatehouse between two towers, in a wall either side. */
export interface Gate {
  /** The wall's half-length and height, the towers' height and where they stand. */
  wallHalf: number;
  wall: number;
  tower: number;
  towerAt: number;
  towerHalf: number;
  /** Merlons along the tops: their width, metres. */
  merlon: number;
  depth: number;
}

export const GATE_ARCH: readonly ShapePoint[] = vault(TUNNEL_HALF_M - 0.3, 4.6, 6.6);

export function gate(seed: number): Gate {
  const rng = new SeededRandom(seed);
  return {
    wallHalf: 40 + rng.next() * 40,
    wall: 7 + rng.next() * 2,
    tower: 12 + rng.next() * 5,
    towerAt: TUNNEL_HALF_M + 3.2,
    towerHalf: 2.6 + rng.next() * 0.8,
    merlon: 1.1,
    depth: 7,
  };
}

/** The outline of a crenellated top from `x0` to `x1` at height `h`, left to right. */
export function battlements(x0: number, x1: number, h: number, merlon: number): ShapePoint[] {
  const out: ShapePoint[] = [];
  const n = Math.max(1, Math.round((x1 - x0) / (merlon * 2)));
  const w = (x1 - x0) / (n * 2);
  for (let i = 0; i < n; i++) {
    const a = x0 + i * 2 * w;
    out.push([a, h + merlon * 0.9], [a + w, h + merlon * 0.9], [a + w, h], [a + 2 * w, h]);
  }
  out.push([x1, h + merlon * 0.9]);
  return out;
}

/** Storey heights: a taller ground floor (shops, a barn door), then the floors above. */
const GROUND_FLOOR_M = 3.4;
const FLOOR_M = 2.9;

/**
 * The houses of one side of a village street from `from` to `to` (ride distance): fronts of
 * a few metres to fifteen, now and then an alley, a little garden or a step back.
 */
export function layHouses(
  from: number,
  to: number,
  side: -1 | 1,
  style: TownStyle,
  rng: SeededRandom,
  keepClear: (d: number, out: number) => boolean,
): House[] {
  const out: House[] = [];
  let d = from + rng.next() * 6;
  // The street is narrow in old villages, wider in towns with tall houses.
  const street = ROAD_HALF_M + 2.2 + (style.floors[1] > 3 ? 1.2 : 0) + rng.next() * 0.8;
  while (d < to - 6) {
    const length = 6.5 + rng.next() * 9;
    const end = Math.min(to, d + length);
    const setback = rng.next() < 0.12 ? 1.5 + rng.next() * 3 : rng.next() * 0.5;
    const o = street + setback;
    if (keepClear(d, o) || keepClear(end, o) || keepClear((d + end) / 2, o)) {
      d = end + 4;
      continue;
    }
    const [lo, hi] = style.floors;
    const floors = lo + Math.floor(rng.next() * (hi - lo + 1));
    out.push({
      d,
      length: end - d,
      side,
      out: o,
      depth: 9 + rng.next() * 4,
      wall: GROUND_FLOOR_M + FLOOR_M * (floors - 1) + 0.4,
      rise: style.roof === 'flat' ? 0 : 2.6 + rng.next() * 2,
      roof: style.roof === 'step' && rng.next() < 0.3 ? 'gable' : style.roof,
      floors,
      colour: style.walls[Math.floor(rng.next() * style.walls.length)],
      roofColour: style.roofs[Math.floor(rng.next() * style.roofs.length)],
      door: rng.next() < 0.75 ? 0.15 + rng.next() * 0.7 : undefined,
    });
    // Most houses are joined; an alley, a garden or a yard between some.
    const r = rng.next();
    d = end + (r < 0.6 ? 0 : r < 0.85 ? 1.5 + rng.next() * 2 : 5 + rng.next() * 8);
  }
  return out;
}

export { GROUND_FLOOR_M, FLOOR_M };
