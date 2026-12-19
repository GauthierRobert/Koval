/**
 * The built landscape of the WebGL prototype, made once per course beside the ground grid
 * (gl-mesh.ts): what stands up out of the land and is not a drawing from art/.
 *
 * - The field layout: bands of fields out from the road, each its own width, cut along the
 *   road into fields of the band's own length. The ground shader colours the fields from the
 *   same layout (`BANDS_GLSL`), with the same integer hash, so the hedges below stand exactly
 *   on the field boundaries.
 * - Solids (`SolidMesh`): hedgerows on those boundaries (a bushy top, a tree in them now and
 *   then), the region's roadside (fence, dry-stone wall, crash barrier, snow poles) and the
 *   telegraph wires between the poles. Flat colour from the look's palette, inked by the
 *   style pass like everything else.
 * - Pencil tufts (`Cards` drawn into the ink layer only): grass, tall grass or pebbles along
 *   the verges and in the near fields.
 * Pure: no WebGL.
 */
import {
  Course,
  ROAD_HALF_M,
  Terrain,
  elevationAt,
  lateralAt,
  lookAt,
  onSideRoad,
  terrainAt,
} from '../../../src/app/components/pages/live-session/grandma-game/sketch/sketch-course';
import { landAt } from '../../../src/app/components/pages/live-session/grandma-game/sketch/sketch-land';
import type { Look } from '../../../src/app/components/pages/live-session/grandma-game/sketch/sketch-looks';
import { POLE_ARM } from '../../../src/app/components/pages/live-session/grandma-game/sketch/sketch-sprites';
import type { ArtCell } from './gl-art';
import { CARD_FLOATS, Cards, lookIndexAt } from './gl-mesh';

/** The palette's columns (one row per look), shared with the shaders (`PALETTE_GLSL`). */
export const PAL = {
  open: 0,
  slopes: 6,
  rock: 10,
  snow: 13,
  verge: 15,
  road: 16,
  haze: 17,
  water: 18,
  shore: 19,
  redTip: 20,
  wire: 21,
  paint: 22,
  hedge: 23,
  rows: 24,
  wood: 29,
  stone: 30,
  steel: 31,
  blooms: 32,
  cobble: 36,
  sky: 37,
  rut: 38,
  hedgeDark: 39,
  width: 40,
} as const;

export const PALETTE_GLSL = Object.entries(PAL)
  .map(([k, v]) => `const int PAL_${k.toUpperCase()} = ${v};`)
  .join('\n');

// --- The shared hash and field layout -------------------------------------------------------

function mixu(x: number): number {
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}

/** 0..1 from two integers, bit for bit as `hash2` in GLSL. */
export function hash2(a: number, b: number): number {
  return (
    (mixu((Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca77)) >>> 0) >>> 8) / 16777216
  );
}

export const HASH_GLSL = /* glsl */ `
uint mixu(uint x) {
  x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u;
  return x;
}
float hash2(int a, int b) {
  return float(mixu(uint(a) * 0x9e3779b1u ^ uint(b) * 0x85ebca77u) >> 8u) / 16777216.0;
}
`;

/** The fields start this far from the road's middle (the verge's end). */
export const FIELDS_FROM_M = 5;
const BANDS = 10;
const FAR_BAND_M = 60;

export interface Band {
  k: number;
  start: number;
  width: number;
}

/** The band of fields `u` metres out from the road's middle, on `side` (0 left, 1 right). */
export function bandAt(u: number, side: number): Band {
  let start = FIELDS_FROM_M;
  for (let k = 0; k < BANDS; k++) {
    const w = 24 + 40 * hash2(k, 11 + side * 2);
    if (u < start + w) return { k, start, width: w };
    start += w;
  }
  const k = Math.floor((u - start) / FAR_BAND_M);
  return { k: BANDS + k, start: start + k * FAR_BAND_M, width: FAR_BAND_M };
}

/** Where the bands start, one side: band k from `starts[k]` to `starts[k + 1]`. */
function bandStarts(side: number): number[] {
  const out = [FIELDS_FROM_M];
  for (let k = 0; k < BANDS; k++) out.push(out[k] + 24 + 40 * hash2(k, 11 + side * 2));
  return out;
}

/** A band's fields along the road: their length and where the first one starts. */
export function cellOf(k: number, side: number): { len: number; off: number } {
  return { len: 40 + 70 * hash2(k, 31 + side * 2), off: 200 * hash2(k, 37 + side * 2) };
}

const glslFloats = (xs: number[]) =>
  `float[${xs.length}](${xs.map((x) => x.toFixed(4)).join(', ')})`;
const cellTable = (side: number) => {
  const out: number[] = [];
  for (let k = 0; k < BANDS; k++) {
    const c = cellOf(k, side);
    out.push(c.len, c.off);
  }
  return out;
};

/**
 * The same layout in GLSL. The near bands are fixed numbers (they depend only on the band and
 * the side), so they are written out as tables: no hashing per pixel.
 */
export const BANDS_GLSL = /* glsl */ `
const float FIELDS_FROM = ${FIELDS_FROM_M.toFixed(1)};
const int BANDS = ${BANDS};
const float BAND_START[${2 * (BANDS + 1)}] = ${glslFloats([...bandStarts(0), ...bandStarts(1)])};
const float CELL[${4 * BANDS}] = ${glslFloats([...cellTable(0), ...cellTable(1)])};
vec3 bandAt(float u, int side) {
  int o = side * ${BANDS + 1};
  for (int k = 0; k < BANDS; k++) {
    float end = BAND_START[o + k + 1];
    if (u < end) return vec3(float(k), BAND_START[o + k], end - BAND_START[o + k]);
  }
  float start = BAND_START[o + BANDS];
  float k = floor((u - start) / ${FAR_BAND_M.toFixed(1)});
  return vec3(float(BANDS) + k, start + k * ${FAR_BAND_M.toFixed(1)}, ${FAR_BAND_M.toFixed(1)});
}
vec2 cellOf(int k, int side) {
  if (k < BANDS) {
    int i = (side * BANDS + k) * 2;
    return vec2(CELL[i], CELL[i + 1]);
  }
  return vec2(40.0 + 70.0 * hash2(k, 31 + side * 2), 200.0 * hash2(k, 37 + side * 2));
}
`;

// --- Solids -----------------------------------------------------------------------------------

/** Floats per solid vertex: d, drift, elevation, lateral | height, look, colour, id. */
export const SOLID_FLOATS = 8;

export interface SolidMesh {
  vertices: Float32Array;
  indices: Uint32Array;
}

/** Ids of the solids in the aux target: one per kind, so a hedge is outlined against a wall. */
const ID = { hedge: 9001, fence: 9002, wall: 9003, barrier: 9004, poles: 9005, wire: 9006 };

class SolidBuilder {
  private v: number[] = [];
  private i: number[] = [];
  constructor(
    private readonly course: Course,
    private readonly driftOrigin: number,
  ) {}

  private vertex(d: number, lateral: number, up: number, colour: number, id: number): number {
    const c = this.course;
    this.v.push(
      d - c.origin,
      lateralAt(c, d) - this.driftOrigin,
      elevationAt(c, d),
      lateral,
      up,
      lookIndexAt(c, d),
      colour,
      id,
    );
    return this.v.length / SOLID_FLOATS - 1;
  }

  /**
   * A standing strip through points (d, lateral), each with a bottom and a top height over
   * the land: a hedge, a rail, a wall's face.
   */
  strip(
    pts: { d: number; lat: number; lo: number; hi: number }[],
    colour: number,
    id: number,
  ): void {
    if (pts.length < 2) return;
    const first = this.v.length / SOLID_FLOATS;
    for (const p of pts) {
      const ground = landAt(this.course, p.d, p.lat);
      this.vertex(p.d, p.lat, ground + p.lo, colour, id);
      this.vertex(p.d, p.lat, ground + p.hi, colour, id);
    }
    for (let n = 0; n < pts.length - 1; n++) {
      const a = first + n * 2;
      this.i.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  }

  /** A flat band lying at height `up` between two laterals: a wall's top. */
  top(
    d0: number,
    d1: number,
    lat0: number,
    lat1: number,
    up: number,
    colour: number,
    id: number,
  ): void {
    const a = this.vertex(d0, lat0, up, colour, id);
    this.vertex(d0, lat1, up, colour, id);
    this.vertex(d1, lat0, up, colour, id);
    this.vertex(d1, lat1, up, colour, id);
    this.i.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
  }

  build(): SolidMesh {
    return { vertices: new Float32Array(this.v), indices: new Uint32Array(this.i) };
  }
}

/** True when lateral `lat` at `d` lies on the region's water (or its shore). */
function wet(look: Look, lat: number): boolean {
  const w = look.water;
  if (!w || Math.sign(lat) !== w.side) return false;
  const out = Math.abs(lat);
  return out >= w.from - 2 && (w.to === null || out <= w.to + 2);
}

const HEDGE_STEP_M = 1.5;
/** Hedges are planted this far out at most: farther, they are a line of haze. */
const HEDGE_BANDS = 8;

/**
 * Hedgerows on the field boundaries: along the road on a band's edge (in 60 m stretches),
 * and across a band at the start of a field, with a lumpy top.
 */
function plantHedges(b: SolidBuilder, course: Course): void {
  const from = course.origin - 20;
  const to = course.length;
  const usable = (d: number, lat: number) => {
    const look = lookAt(course, d);
    return (
      !!look.hedge &&
      !look.ditches &&
      terrainAt(course, d) === Terrain.Open &&
      !wet(look, lat) &&
      !onSideRoad(course, d, lat, 3)
    );
  };
  const height = (d: number, lat: number, seed: number) => {
    const n = Math.floor(d / HEDGE_STEP_M) + Math.floor(lat / HEDGE_STEP_M) * 7919;
    // Bushes of their own heights, a step apart: the top is lumpy, never a ruled line.
    const bush = 1.2 + 0.9 * hash2(n, seed) + 0.35 * Math.sin(d * 0.37 + lat * 0.29);
    return bush;
  };
  for (const side of [0, 1]) {
    const sign = side ? 1 : -1;
    const starts = bandStarts(side);
    // Along the road, on the edge between band k-1 and band k.
    for (let k = 0; k < HEDGE_BANDS; k++) {
      const lat = sign * starts[k];
      const odds = k === 0 ? 0.15 : 0.5;
      for (let seg = Math.floor(from / 60); seg * 60 < to; seg++) {
        if (hash2(seg, 300 + k * 2 + side) >= odds) continue;
        const pts = [];
        for (let d = seg * 60; d <= seg * 60 + 60; d += HEDGE_STEP_M) {
          if (d < from || d > to || !usable(d, lat)) {
            b.strip(pts, PAL.hedge, ID.hedge);
            pts.length = 0;
            continue;
          }
          pts.push({ d, lat, lo: -0.2, hi: height(d, lat, 11 + k) });
        }
        b.strip(pts, PAL.hedge, ID.hedge);
      }
    }
    // Across band k, at the start of each of its fields.
    for (let k = 0; k < HEDGE_BANDS; k++) {
      const { len, off } = cellOf(k, side);
      const lat0 = starts[k];
      const lat1 = starts[k + 1];
      for (let cell = Math.floor((from + off) / len); cell * len - off < to; cell++) {
        if (hash2(cell, 500 + k * 2 + side) >= 0.35) continue;
        const d = cell * len - off;
        if (d < from) continue;
        const pts = [];
        for (let u = lat0; u <= lat1 + 0.01; u += HEDGE_STEP_M) {
          const lat = sign * Math.min(u, lat1);
          if (!usable(d, lat)) {
            b.strip(pts, PAL.hedgeDark, ID.hedge);
            pts.length = 0;
            continue;
          }
          pts.push({ d, lat, lo: -0.2, hi: height(d + u, lat, 41 + k) });
        }
        b.strip(pts, PAL.hedgeDark, ID.hedge);
      }
    }
  }
}

const ROADSIDE_M = ROAD_HALF_M + 1.8;
const POST_M = 3;

/** The region's roadside along the right verge (snow poles on both). */
function buildRoadside(b: SolidBuilder, course: Course): void {
  const kindAt = (d: number) => {
    const look = lookAt(course, d);
    return look.roadside ?? (look.fence ? 'fence' : null);
  };
  let rails: { d: number; lat: number; lo: number; hi: number }[][] = [];
  let kind: string | null = null;
  const flush = () => {
    const colour = kind === 'barrier' ? PAL.steel : kind === 'wall' ? PAL.stone : PAL.wood;
    const id = kind === 'barrier' ? ID.barrier : kind === 'wall' ? ID.wall : ID.fence;
    for (const r of rails) b.strip(r, colour, id);
    rails = [];
  };
  for (let d = Math.ceil(course.origin / POST_M) * POST_M; d < course.length; d += POST_M) {
    const here = kindAt(d);
    const look = lookAt(course, d);
    const right = ROADSIDE_M;
    const blocked = wet(look, right) || onSideRoad(course, d, right, 1.5);
    if (here !== kind || blocked) flush();
    kind = here;
    if (!here || blocked) continue;
    if (here === 'snowpoles') {
      if (Math.round(d / POST_M) % 8) continue;
      for (const lat of [right, -right]) {
        if (wet(look, lat) || onSideRoad(course, d, lat, 1.5)) continue;
        b.strip(
          [
            { d, lat: lat - 0.04, lo: 0, hi: 1.35 },
            { d, lat: lat + 0.04, lo: 0, hi: 1.35 },
          ],
          PAL.wood,
          ID.poles,
        );
        b.strip(
          [
            { d, lat: lat - 0.04, lo: 1.35, hi: 1.75 },
            { d, lat: lat + 0.04, lo: 1.35, hi: 1.75 },
          ],
          PAL.redTip,
          ID.poles,
        );
      }
      continue;
    }
    if (here === 'wall') {
      const wobble = 0.06 * Math.sin(d * 1.7) + 0.04 * hash2(Math.round(d), 7);
      if (!rails.length) rails = [[]];
      rails[0].push({ d, lat: right, lo: -0.1, hi: 0.75 + wobble });
      b.top(
        d,
        d + POST_M,
        right,
        right + 0.5,
        landAt(course, d, right) + 0.75 + wobble,
        PAL.stone,
        ID.wall,
      );
      continue;
    }
    const post = here === 'barrier' ? [0, 0.62] : [0, 1.1];
    if (here === 'fence' || Math.round(d / POST_M) % 2 === 0)
      b.strip(
        [
          { d, lat: right - 0.06, lo: post[0], hi: post[1] },
          { d, lat: right + 0.06, lo: post[0], hi: post[1] },
        ],
        here === 'barrier' ? PAL.steel : PAL.wood,
        here === 'barrier' ? ID.barrier : ID.fence,
      );
    const levels =
      here === 'barrier'
        ? [[0.42, 0.72]]
        : [
            [0.5, 0.58],
            [0.9, 0.98],
          ];
    if (!rails.length) rails = levels.map(() => []);
    levels.forEach(([lo, hi], n) => rails[n].push({ d, lat: right, lo, hi }));
  }
  flush();
}

/** Two wires sagging between each pair of telegraph poles. */
function stringWires(b: SolidBuilder, course: Course, cells: ReadonlyMap<string, ArtCell>): void {
  const pole = cells.get('pole');
  if (!pole) return;
  const poles = course.scenery.filter((p) => p.kind === 'pole');
  for (let n = 0; n < poles.length - 1; n++) {
    const a = poles[n];
    const z = poles[n + 1];
    if (z.d - a.d > 80 || Math.sign(a.lateral) !== Math.sign(z.lateral)) continue;
    const mpuA = (pole.heightM * a.size) / 100;
    const mpuZ = (pole.heightM * z.size) / 100;
    for (const arm of [-1, 1]) {
      const pts = [];
      for (let s = 0; s <= 8; s++) {
        const t = s / 8;
        const d = a.d + (z.d - a.d) * t;
        const lat =
          a.lateral + (z.lateral - a.lateral) * t + arm * POLE_ARM.x * (mpuA + (mpuZ - mpuA) * t);
        const h = -POLE_ARM.y * (mpuA + (mpuZ - mpuA) * t) - 0.9 * Math.sin(Math.PI * t);
        const ground = landAt(course, d, lat);
        // Heights are given over the land at each point: take it back out (wires hang from the poles).
        const groundA = landAt(course, a.d, a.lateral);
        pts.push({ d, lat, lo: h + groundA - ground, hi: h + groundA - ground + 0.05 });
      }
      b.strip(pts, PAL.wire, ID.wire);
    }
  }
}

export function buildSolids(
  course: Course,
  driftOrigin: number,
  cells: ReadonlyMap<string, ArtCell>,
): SolidMesh {
  const b = new SolidBuilder(course, driftOrigin);
  plantHedges(b, course);
  buildRoadside(b, course);
  stringWires(b, course, cells);
  return b.build();
}

// --- Pencil tufts -----------------------------------------------------------------------------

/** The tufts' cells on the ink sheet (see `bakeTufts`), by kind: grass, tall grass, pebbles. */
export interface TuftCells {
  grass: ArtCell[];
  tall: ArtCell[];
  stones: ArtCell[];
}

/** Tufts are only planted this far from the road: farther, a pencil tick is under a pixel. */
const TUFTS_OUT_M = 16;

/**
 * Pencil tufts along both verges and in the near fields, as cards the ink pass draws: grass
 * ticks, tall grass, or pebbles, as the region's verge has them.
 */
export function plantTufts(course: Course, driftOrigin: number, tufts: TuftCells): Cards {
  const out: number[] = [];
  const ds: number[] = [];
  let id = 0;
  for (let d = Math.ceil(course.origin); d < course.length; d += 0.9) {
    const look = lookAt(course, d);
    const kind = look.tufts ?? 'grass';
    if (kind === 'none' || look.airless) continue;
    const terrain = terrainAt(course, d);
    if (kind !== 'stones' && terrain >= Terrain.Rock) continue;
    const list = kind === 'stones' ? tufts.stones : kind === 'tall' ? tufts.tall : tufts.grass;
    const step = Math.round(d / 0.9);
    for (const side of [-1, 1]) {
      const h = hash2(step, side + 900);
      // On the verge most steps, in the fields now and then.
      const inField = h > 0.62;
      if (!inField && h > 0.45) continue;
      const out0 = inField
        ? 5.2 + (TUFTS_OUT_M - 5.2) * hash2(step, side + 901)
        : 2.9 + 2 * hash2(step, side + 902);
      const lat = side * out0;
      if (wet(look, lat) || onSideRoad(course, d, lat, 0.5)) continue;
      const cell = list[Math.floor(hash2(step, side + 903) * list.length)];
      const size =
        (kind === 'tall' ? 0.7 : kind === 'stones' ? 0.18 : 0.38) *
        (0.7 + 0.6 * hash2(step, side + 904));
      const mpu = (cell.heightM * size) / 100;
      const dd = d + hash2(step, side + 905) * 0.8;
      ds.push(dd - course.origin);
      out.push(
        dd - course.origin,
        lateralAt(course, dd) - driftOrigin,
        elevationAt(course, dd),
        lat,
        cell.box[0] * mpu,
        -cell.box[3] * mpu,
        cell.box[2] * mpu,
        -cell.box[1] * mpu,
        cell.u0,
        cell.v0,
        cell.u1,
        cell.v1,
        landAt(course, dd, lat),
        id++,
        0,
        0,
      );
    }
  }
  // Sorted by distance, for the draw range (the two sides interleave a little).
  const order = ds.map((_, i) => i).sort((a, b) => ds[a] - ds[b]);
  const data = new Float32Array(order.length * CARD_FLOATS);
  const sorted = new Float32Array(order.length);
  order.forEach((from, to) => {
    data.set(out.slice(from * CARD_FLOATS, (from + 1) * CARD_FLOATS), to * CARD_FLOATS);
    sorted[to] = ds[from];
  });
  return { data, ds: sorted, count: order.length };
}
