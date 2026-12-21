/**
 * The geometry of a course for the GPU renderer, built once per course (a new stretch of
 * road comes every couple of kilometres), never per frame:
 * - the ground: a grid of rows across the road every ROW_M, each vertex holding its ride
 *   distance, the road's drift and elevation there, its lateral and the land's height
 *   (`landAt`), its look and terrain. The vertex shader projects it as `placeOnRoad` does;
 *   the depth buffer hides what is behind a crest;
 * - the scenery: one card per drawing along the road, sorted by distance, so a frame draws a
 *   contiguous range of them.
 * Pure: no GPU.
 */
import {
  Course,
  Placed,
  ROAD_HALF_M,
  elevationAt,
  lateralAt,
  lookAt,
  terrainAt,
} from '../sketch/sketch-course';
import type { Look } from '../sketch/sketch-looks';
import type { ArtCell } from './gl-art';
import { NO_PLACES, Places, SMOKE, groundAt, townStyle } from './gl-places';
import { hash2, lookIndexAt } from './gl-solids';
import { tunnelHill } from './gl-built';
import { Climate, MIRRORED, treeFor } from './gl-trees';
import { isAncient } from './gl-wonders';

export { lookIndexAt };

/** Metres between two rows of the ground grid. */
export const ROW_M = 3;
/** The ground starts this far behind the course's first sample (the camera rides behind). */
const BEHIND_M = 30;

/**
 * Laterals of the grid's columns, one side: exact at the road's edge and the verge's end,
 * dense where the land starts to rise, sparse far out.
 */
const HALF = [
  0,
  1.3,
  ROAD_HALF_M,
  3.4,
  3.6,
  5,
  5.6,
  7,
  9,
  12,
  16,
  21,
  28,
  37,
  48,
  62,
  80,
  104,
  135,
  175,
  230,
  300,
  400,
  540,
  720,
  960,
  1300,
  1800,
  2500,
];
export const LATERALS: readonly number[] = [
  ...HALF.slice(1)
    .reverse()
    .map((x) => -x),
  ...HALF,
];

/** Floats per ground vertex. */
export const GROUND_FLOATS = 12;

export interface GroundMesh {
  /**
   * Per vertex: d, drift, elevation, lateral | land height, look, terrain, distance over the
   * land from the road's middle | the road's
   * drift and elevation per metre along, the land's slope along and across (for a smooth
   * normal: the land is lit softly, not facet by facet).
   */
  vertices: Float32Array;
  indices: Uint32Array;
  rows: number;
  cols: number;
  /** Ride distance of the first row, from the course origin. */
  firstD: number;
  /** The drift subtracted from every vertex, to keep float32 precise far from the start. */
  driftOrigin: number;
}

export function buildGround(course: Course, places: Places = NO_PLACES): GroundMesh {
  const cols = LATERALS.length;
  const firstD = -BEHIND_M;
  const span = course.length - course.origin + BEHIND_M;
  const rows = Math.max(2, Math.ceil(span / ROW_M) + 1);
  const driftOrigin = lateralAt(course, course.origin);
  const vertices = new Float32Array(rows * cols * GROUND_FLOATS);
  let o = 0;
  for (let r = 0; r < rows; r++) {
    const local = firstD + r * ROW_M;
    const d = course.origin + local;
    const drift = lateralAt(course, d) - driftOrigin;
    const elev = elevationAt(course, d);
    const driftK = (lateralAt(course, d + 1) - lateralAt(course, d - 1)) / 2;
    const elevK = (elevationAt(course, d + 1) - elevationAt(course, d - 1)) / 2;
    const look = lookIndexAt(course, d);
    const terrain = terrainAt(course, d);
    for (let c = 0; c < cols; c++) {
      const lat = LATERALS[c];
      vertices[o++] = local;
      vertices[o++] = drift;
      vertices[o++] = elev;
      vertices[o++] = lat;
      vertices[o++] = groundAt(course, places, d, lat);
      vertices[o++] = look;
      // A tunnel's hill is a hillside, not fields.
      vertices[o++] = terrain === 0 && tunnelHill(course, d, lat) > 1 ? 1 : terrain;
      vertices[o++] = 0; // (the distance over the land, below, once every height is known)
      vertices[o++] = driftK;
      vertices[o++] = elevK;
      o += 2; // (the land's slopes, below, once every height is known)
    }
  }
  const h = (r: number, c: number) =>
    vertices[
      (Math.min(rows - 1, Math.max(0, r)) * cols + Math.min(cols - 1, Math.max(0, c))) *
        GROUND_FLOATS +
        4
    ];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const at = (r * cols + c) * GROUND_FLOATS;
      const r0 = Math.max(0, r - 1);
      const r1 = Math.min(rows - 1, r + 1);
      const c0 = Math.max(0, c - 1);
      const c1 = Math.min(cols - 1, c + 1);
      vertices[at + 10] = r1 > r0 ? (h(r1, c) - h(r0, c)) / ((r1 - r0) * ROW_M) : 0;
      vertices[at + 11] = c1 > c0 ? (h(r, c1) - h(r, c0)) / (LATERALS[c1] - LATERALS[c0]) : 0;
    }
  // How far each vertex is from the road's middle measured over the land, up and down its
  // slopes (signed as the lateral): the meadow is painted in it, so the grass on a steep
  // bank keeps its size instead of being drawn out up the screen. Level, it is the lateral.
  const mid = LATERALS.indexOf(0);
  for (let r = 0; r < rows; r++) {
    vertices[(r * cols + mid) * GROUND_FLOATS + 7] = 0;
    for (const step of [-1, 1])
      for (let c = mid + step; c >= 0 && c < cols; c += step) {
        const run = Math.abs(LATERALS[c] - LATERALS[c - step]);
        const rise = h(r, c) - h(r, c - step);
        const prev = vertices[(r * cols + c - step) * GROUND_FLOATS + 7];
        vertices[(r * cols + c) * GROUND_FLOATS + 7] = prev + step * Math.hypot(run, rise);
      }
  }
  const indices = new Uint32Array((rows - 1) * (cols - 1) * 6);
  let k = 0;
  for (let r = 0; r < rows - 1; r++)
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const n = a + cols;
      const m = n + 1;
      indices[k++] = a;
      indices[k++] = n;
      indices[k++] = b;
      indices[k++] = b;
      indices[k++] = n;
      indices[k++] = m;
    }
  return { vertices, indices, rows, cols, firstD, driftOrigin };
}

/** The index range of the ground's triangles between two ride distances (from the origin). */
export function groundRange(mesh: GroundMesh, from: number, to: number): [number, number] {
  const r0 = Math.max(0, Math.floor((from - mesh.firstD) / ROW_M));
  const r1 = Math.min(mesh.rows - 1, Math.ceil((to - mesh.firstD) / ROW_M));
  const per = (mesh.cols - 1) * 6;
  return [r0 * per, Math.max(0, r1 - r0) * per];
}

/** Added to a card's id when its drawing is a tree in blossom (see CARD_COMMON's `bloom`). */
export const BLOOM_ID = 10000;
/** The drawings whose crowns are blossom, not leaves. */
const BLOOMING = new Set(['cherry']);
/** Crowns of a warm colour of their own (a copper beech, one turning early), painted in clumps. */
export const WARM_ID = 30000;
const WARM_LEAVES = new Set(['t-copper', 't-turning']);
/**
 * Added to a card's id when its drawing paints its leaves one by one (a palm's fronds and
 * leaflets): the crown keeps its own drawing instead of being repainted in clumps of leaves.
 */
export const OWN_ID = 20000;
/** The drawings whose leaves are drawn one by one. */
const OWN_LEAVES = new Set(['palm', 'kelp', 'cypress']);

/** Floats per card: place (4), rect (4), uv (4), misc (4). */
export const CARD_FLOATS = 16;

/** Which trees a country grows, from its way of building. */
function climateOf(look: Look): Climate {
  const style = townStyle(look);
  return style === 'south' || style === 'adobe' || style === 'hut'
    ? 'south'
    : style === 'nordic' || style === 'chalet'
      ? 'north'
      : 'mid';
}

export interface Cards {
  data: Float32Array;
  /** Ride distance of each card, from the origin, in drawing order (sorted). */
  ds: Float32Array;
  count: number;
  /** The trees' crowns, for their shadows: d, lateral, crown height, crown radius (metres). */
  canopies?: number[];
}

/** Plants whose crown throws a shadow of its own (not the low ones, nor the rocks). */
const LOW = new Set(['bush', 'rock', 'flowers']);
/** Natural things with no right way round: turned and sized freely, one from the next. */
const WILD = new Set([
  'serac',
  'iceberg',
  'lavarock',
  'coral',
  'kelp',
  'cactus',
  'fern',
  'charred',
]);

/**
 * One card per drawing of the course. The arch, signs and windmill sails of the Canvas
 * renderer are left out of the prototype (they are lettered or animated).
 */
export function buildScenery(
  course: Course,
  cells: ReadonlyMap<string, ArtCell>,
  driftOrigin: number,
  rich: boolean,
  places: Places = NO_PLACES,
  scenery: Placed[] = course.scenery,
  /** The sun is on the right: plants are turned to be lit from there. */
  mirror = false,
): Cards {
  const items = scenery.filter((p) => cells.has(p.kind) && (rich || !p.rich));
  const data = new Float32Array(items.length * CARD_FLOATS);
  const ds = new Float32Array(items.length);
  const has = (k: string) => cells.has(k);
  const canopies: number[] = [];
  items.forEach((p, i) => {
    const key = treeFor(p.kind, p.d, p.lateral, has, climateOf(lookAt(course, p.d)));
    const cell = cells.get(key)!;
    // Plants vary a little in size, one from the next.
    // (ice and rock vary more: a row of one drawing at one size reads as stamped)
    const wild = WILD.has(p.kind);
    const pick = hash2(Math.round(p.d * 3.1), Math.round(p.lateral * 5.3) + 77);
    const grow = MIRRORED.has(p.kind) ? 0.86 + 0.28 * pick : wild ? 0.62 + 0.76 * pick : 1;
    const mpu = (cell.heightM * p.size * grow) / 100;
    const flip =
      (mirror && MIRRORED.has(p.kind)) ||
      (wild && hash2(Math.round(p.d * 1.7), Math.round(p.lateral * 2.9) + 13) < 0.5);
    const o = i * CARD_FLOATS;
    const local = p.d - course.origin;
    const top = -cell.box[1] * mpu;
    if ((MIRRORED.has(p.kind) || isAncient(p.kind)) && !LOW.has(p.kind) && top > 2.5) {
      const width = (cell.box[2] - cell.box[0]) * mpu;
      const slim = p.kind === 'cypress' || p.kind === 'poplar' || key.startsWith('t-poplar');
      canopies.push(p.d, p.lateral, top * (slim ? 0.55 : 0.64), width * (slim ? 0.3 : 0.4));
    }
    ds[i] = local;
    data.set(
      [
        local,
        lateralAt(course, p.d) - driftOrigin,
        elevationAt(course, p.d),
        p.lateral,
        (flip ? -cell.box[2] : cell.box[0]) * mpu,
        -cell.box[3] * mpu,
        (flip ? -cell.box[0] : cell.box[2]) * mpu,
        -cell.box[1] * mpu,
        flip ? cell.u1 : cell.u0,
        cell.v0,
        flip ? cell.u0 : cell.u1,
        cell.v1,
        groundAt(course, places, p.d, p.lateral) +
          // (a tree on a tunnel's hill stands on it: the hill is in the land here)
          (tunnelHill(course, p.d, p.lateral) > 0 ? 0 : (p.lift ?? 0)),
        // (+ BLOOM_ID: a tree in blossom, its crown painted in clumps of flowers; + OWN_ID:
        // leaves drawn one by one, kept as drawn)
        10 +
          (i % 8000) +
          (BLOOMING.has(key) ? BLOOM_ID : 0) +
          (OWN_LEAVES.has(key) ? OWN_ID : 0) +
          (WARM_LEAVES.has(key) ? WARM_ID : 0),
        0,
        // Never fades (1) + 2 × the sheet's page + 8 × how much the wind moves it.
        2 * cell.page + 8 * swayOf(p.kind, key),
      ],
      o,
    );
  });
  return { data, ds, count: items.length, canopies };
}

/**
 * How much the wind moves a drawing, in tenths (0: not at all): willows and birches most,
 * conifers least; only plants.
 */
export function swayOf(kind: string, key: string): number {
  if (isAncient(kind)) return 3;
  if (kind === SMOKE) return 9;
  if (!MIRRORED.has(kind) || kind === 'rock') return 0;
  if (key.startsWith('t-willow') || kind === 'willow') return 14;
  if (key.startsWith('t-birch') || kind === 'birch') return 12;
  if (key.startsWith('t-poplar') || kind === 'poplar') return 10;
  if (/^t-(spruce|scots|stone)/.test(key) || kind === 'cypress' || kind === 'pine') return 4;
  if (kind === 'palm') return 9;
  if (kind === 'flowers' || kind === 'bush') return 11;
  return 8;
}

/** First index whose distance is past `d` (binary search over sorted distances). */
export function firstPast(ds: Float32Array, d: number): number {
  let lo = 0;
  let hi = ds.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ds[mid] <= d) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
