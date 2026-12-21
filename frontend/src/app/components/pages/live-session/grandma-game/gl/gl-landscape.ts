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
} from '../sketch/sketch-course';
import type { Look } from '../sketch/sketch-looks';
import { POLE_ARM } from '../sketch/sketch-sprites';
import type { ArtCell } from './gl-art';
import { CARD_FLOATS, Cards } from './gl-mesh';
import { Places, buildBridges, buildTowns, builtOver, groundAt, onBridge } from './gl-places';
import {
  BLOSSOM,
  CREEPER_ID,
  FERN,
  PAL,
  SolidBuilder,
  SolidMesh,
  castCanopies,
  hash2,
} from './gl-solids';
import { buildFeatures } from './gl-built';

export { HASH_GLSL, PAL, PALETTE_GLSL, SOLID_FLOATS, hash2 } from './gl-solids';
export type { SolidMesh } from './gl-solids';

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

/** Ids of the solids in the aux target: one per kind, so a hedge is outlined against a wall. */
const ID = { hedge: 9001, fence: 9002, wall: 9003, barrier: 9004, poles: 9005, wire: 9006 };
/** The regions whose walls carry a flowering creeper (the warm lake's bougainvillea). */
const FLOWERING = new Set(['lario']);

/** True when lateral `lat` at `d` lies on the region's water (or its shore). */
export function wet(look: Look, lat: number): boolean {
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
function plantHedges(b: SolidBuilder, course: Course, places: Places): void {
  const from = course.origin - 20;
  // A hedge ends in a bush or two of falling height, never in a squared-off slab.
  const hedge = (pts: { d: number; lat: number; lo: number; hi: number }[], colour: number) => {
    const n = pts.length;
    const ends = pts.map((p, i) => {
      const k = Math.min(i, n - 1 - i);
      return k > 1 ? p : { ...p, hi: p.lo + (p.hi - p.lo) * (k === 0 ? 0.35 : 0.75) };
    });
    b.strip(ends, colour, ID.hedge);
  };
  const to = course.length;
  const usable = (d: number, lat: number) => {
    const look = lookAt(course, d);
    return (
      !!look.hedge &&
      !look.ditches &&
      terrainAt(course, d) === Terrain.Open &&
      !wet(look, lat) &&
      !onSideRoad(course, d, lat, 3) &&
      !builtOver(places, d, lat, 6)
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
            hedge(pts, PAL.hedge);
            pts.length = 0;
            continue;
          }
          pts.push({ d, lat, lo: -0.2, hi: height(d, lat, 11 + k) });
        }
        hedge(pts, PAL.hedge);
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
            hedge(pts, PAL.hedgeDark);
            pts.length = 0;
            continue;
          }
          pts.push({ d, lat, lo: -0.2, hi: height(d + u, lat, 41 + k) });
        }
        hedge(pts, PAL.hedgeDark);
      }
    }
  }
}

const ROADSIDE_M = ROAD_HALF_M + 1.8;
const POST_M = 3;

/** The region's roadside along the right verge (snow poles on both). */
function buildRoadside(b: SolidBuilder, course: Course, places: Places): void {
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
    // Not in the towns (lamps and pavements there) nor on a bridge (its parapets).
    const blocked =
      wet(look, right) ||
      onSideRoad(course, d, right, 1.5) ||
      onBridge(places, d) ||
      builtOver(places, d, right, -1);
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
      const next = d + POST_M;
      const wobble1 = 0.06 * Math.sin(next * 1.7) + 0.04 * hash2(Math.round(next), 7);
      creeper(b, d, right, 0.75 + wobble, 0.75 + wobble1, FLOWERING.has(look.key));
      if (lush(look.verge)) ferns(b, d, right);
      b.top(
        d,
        d + POST_M,
        right,
        right + 0.5,
        b.ground(d, right) + 0.75 + wobble,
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

/**
 * A creeper fallen over a wall's road face for one post's length: swags of leaves from its
 * top, a tongue hanging lower here and there, and a mound of it standing over the top; in
 * runs of a few posts with bare stone between them.
 */
function creeper(
  b: SolidBuilder,
  d: number,
  lat: number,
  top0: number,
  top1: number,
  flowering: boolean,
): void {
  const run = Math.floor(d / (POST_M * 4));
  if (hash2(run, 71) > (flowering ? 0.8 : 0.4)) return;
  const seed = run * 13;
  // (the run starts and ends inside its posts, so the leaves never stop on a post's line)
  const k = Math.round(d / POST_M) - run * 4;
  const from = k === 0 ? 0.4 + 1.6 * hash2(run, 72) : 0;
  const to = k === 3 ? POST_M - 0.4 - 1.6 * hash2(run, 73) : POST_M;
  if (to - from < 0.3) return;
  const paint = {
    colour: PAL.hedge,
    id: CREEPER_ID,
    material: flowering ? BLOSSOM.bougainvillea : 0,
  };
  const step = 0.25;
  const n = Math.max(1, Math.round((to - from) / step));
  const face = lat - 0.05;
  for (let i = 0; i < n; i++) {
    const pts = [from + ((to - from) * i) / n, from + ((to - from) * (i + 1)) / n].map((x) => {
      const at = d + x;
      const ground = b.ground(at, lat);
      const top = ground + top0 + ((top1 - top0) * x) / POST_M;
      // (swags, and a tongue of leaves hanging lower about every metre; thin at the run's ends)
      const swag = 0.3 + 0.12 * Math.sin(at * 2.1 + seed) + 0.07 * Math.sin(at * 5.3 + seed);
      const t = Math.floor(at);
      const tx = (at - t - 0.3 - 0.4 * hash2(t, 74)) / (0.15 + 0.15 * hash2(t, 75));
      const tongue =
        hash2(t, 76) < 0.5 && Math.abs(tx) < 1
          ? (0.15 + 0.4 * hash2(t, 77)) * Math.sqrt(1 - tx * tx)
          : 0;
      const ends = Math.min(1, (x - from) / 0.5, (to - x) / 0.5);
      return {
        at,
        ground,
        top,
        drop: (swag + tongue) * (0.3 + 0.7 * ends),
        rise: 0.2 + 0.12 * ends,
      };
    });
    const [s, e] = pts;
    b.poly(
      [
        { d: s.at, lat: face, up: s.top - s.drop, u: s.at, v: 0, g: s.ground },
        { d: e.at, lat: face, up: e.top - e.drop, u: e.at, v: 0, g: e.ground },
        { d: e.at, lat: face, up: e.top + e.rise, u: e.at, v: 0.6, g: e.ground },
        { d: s.at, lat: face, up: s.top + s.rise, u: s.at, v: 0.6, g: s.ground },
      ],
      paint,
    );
  }
}

/** Whether a look's grass is green enough for ferns (judged on its own colour). */
function lush(verge: string): boolean {
  const n = Number.parseInt(verge.slice(1), 16);
  return ((n >> 8) & 255) - ((n >> 16) & 255) > 12;
}

/**
 * Ferns at the foot of a wall, in clumps here and there along it: fronds springing from the
 * damp shade at its base and arching out over the verge, each a long leaf of the creepers'
 * paint, lifted in the middle and drooping to its tip.
 */
function ferns(b: SolidBuilder, d: number, lat: number): void {
  const paint = { colour: PAL.hedge, id: CREEPER_ID, material: FERN };
  const face = lat - 0.06;
  for (let c = 0; c < 3; c++) {
    const key = Math.round(d / POST_M) * 3 + c;
    if (hash2(key, 81) > 0.32) continue;
    const at = d + (c + 0.2 + 0.6 * hash2(key, 82)) * (POST_M / 3);
    const size = 0.7 + 0.6 * hash2(key, 83);
    const n = 4 + Math.floor(hash2(key, 84) * 3);
    const ground = b.ground(at, face);
    for (let i = 0; i < n; i++) {
      // (fanned out from the wall, toward the road and along it both ways)
      const a = -1.1 + (2.2 * (i + 0.5)) / n + 0.25 * (hash2(key * 7 + i, 85) - 0.5);
      const len = (0.45 + 0.25 * hash2(key * 7 + i, 86)) * size;
      const dx = Math.sin(a) * len;
      const dl = -Math.cos(a) * len * 0.75;
      const w = 0.07 * size;
      const nx = Math.cos(a) * w;
      const nl = Math.sin(a) * w * 0.75;
      const lift = (0.38 + 0.16 * hash2(key * 7 + i, 87)) * size;
      b.poly(
        [
          { d: at, lat: face, up: ground + 0.02, u: 0, v: 0, g: ground },
          {
            d: at + dx * 0.5 - nx,
            lat: face + dl * 0.5 - nl,
            up: ground + lift,
            u: -1,
            v: 0.3,
            g: ground,
          },
          { d: at + dx, lat: face + dl, up: ground + lift * 0.45, u: 0, v: 0.6, g: ground },
          {
            d: at + dx * 0.5 + nx,
            lat: face + dl * 0.5 + nl,
            up: ground + lift * 0.9,
            u: 1,
            v: 0.3,
            g: ground,
          },
        ],
        paint,
      );
    }
  }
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
        const ground = b.ground(d, lat);
        // Heights are given over the land at each point: take it back out (wires hang from the poles).
        const groundA = b.ground(a.d, a.lateral);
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
  places: Places,
  /** Toward the sun (lateral, up, forward), for the shadows; null: no sun, no shadows. */
  sun: readonly [number, number, number] | null,
  /** The trees' crowns (Cards.canopies), for their shadows. */
  canopies: readonly number[] = [],
): { solids: SolidMesh; shadows: SolidMesh } {
  const ground = (d: number, lat: number) => groundAt(course, places, d, lat);
  const b = new SolidBuilder(course, driftOrigin, ground);
  const shadows = new SolidBuilder(course, driftOrigin, ground);
  if (sun) {
    b.shadow = shadows;
    b.sun = sun;
  }
  plantHedges(b, course, places);
  buildRoadside(b, course, places);
  stringWires(b, course, cells);
  buildTowns(b, places);
  buildBridges(b, places);
  buildFeatures(b);
  if (sun) castCanopies(shadows, canopies, sun);
  return { solids: b.build(), shadows: shadows.build() };
}

// --- Pencil tufts -----------------------------------------------------------------------------

/** The tufts' cells on the ink sheet (see `bakeTufts`), by kind: grass, tall grass, pebbles. */
export interface TuftCells {
  grass: ArtCell[];
  tall: ArtCell[];
  stones: ArtCell[];
  /** How big they are planted (the anime look paints lush clumps). */
  scale?: number;
}

/** Tufts are only planted this far from the road: farther, a pencil tick is under a pixel. */
const TUFTS_OUT_M = 16;

/**
 * Pencil tufts along both verges and in the near fields, as cards the ink pass draws: grass
 * ticks, tall grass, or pebbles, as the region's verge has them.
 */
export function plantTufts(
  course: Course,
  driftOrigin: number,
  tufts: TuftCells,
  places: Places,
): Cards {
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
      if (wet(look, lat) || onSideRoad(course, d, lat, 0.5) || builtOver(places, d, lat, 1))
        continue;
      const cell = list[Math.floor(hash2(step, side + 903) * list.length)];
      const size =
        (kind === 'tall' ? 0.7 : kind === 'stones' ? 0.18 : 0.38) *
        (0.7 + 0.6 * hash2(step, side + 904)) *
        (kind === 'stones' ? 1 : (tufts.scale ?? 1));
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
        groundAt(course, places, dd, lat),
        id++,
        0,
        // Grass in the wind (pebbles do not move): 8 × the sway, in tenths.
        kind === 'stones' ? 0 : 8 * (kind === 'tall' ? 14 : 10),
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
