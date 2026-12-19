/**
 * The geometry of a course for the WebGL prototype, built once per course (a new stretch of
 * road comes every couple of kilometres), never per frame:
 * - the ground: a grid of rows across the road every ROW_M, each vertex holding its ride
 *   distance, the road's drift and elevation there, its lateral and the land's height
 *   (`landAt`), its look and terrain. The vertex shader projects it as `placeOnRoad` does;
 *   the depth buffer hides what is behind a crest;
 * - the scenery: one card per drawing along the road, sorted by distance, so a frame draws a
 *   contiguous range of them.
 * Pure: no WebGL.
 */
import {
  Course,
  ROAD_HALF_M,
  elevationAt,
  lateralAt,
  terrainAt,
} from '../../../src/app/components/pages/live-session/grandma-game/sketch/sketch-course';
import { landAt } from '../../../src/app/components/pages/live-session/grandma-game/sketch/sketch-land';
import type { ArtCell } from './gl-art';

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

export interface GroundMesh {
  /** Per vertex: d, drift, elevation, lateral | land height, look, terrain, 0. */
  vertices: Float32Array;
  indices: Uint32Array;
  rows: number;
  cols: number;
  /** Ride distance of the first row, from the course origin. */
  firstD: number;
  /** The drift subtracted from every vertex, to keep float32 precise far from the start. */
  driftOrigin: number;
}

/** Index into `course.looks` at ride distance `d`. */
export function lookIndexAt(course: Course, d: number): number {
  const zones = course.zones;
  if (!zones.length) return 0;
  let lo = 0;
  let hi = zones.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (zones[mid].from <= d) lo = mid;
    else hi = mid - 1;
  }
  return zones[lo].look;
}

export function buildGround(course: Course): GroundMesh {
  const cols = LATERALS.length;
  const firstD = -BEHIND_M;
  const span = course.length - course.origin + BEHIND_M;
  const rows = Math.max(2, Math.ceil(span / ROW_M) + 1);
  const driftOrigin = lateralAt(course, course.origin);
  const vertices = new Float32Array(rows * cols * 8);
  let o = 0;
  for (let r = 0; r < rows; r++) {
    const local = firstD + r * ROW_M;
    const d = course.origin + local;
    const drift = lateralAt(course, d) - driftOrigin;
    const elev = elevationAt(course, d);
    const look = lookIndexAt(course, d);
    const terrain = terrainAt(course, d);
    for (let c = 0; c < cols; c++) {
      const lat = LATERALS[c];
      vertices[o++] = local;
      vertices[o++] = drift;
      vertices[o++] = elev;
      vertices[o++] = lat;
      vertices[o++] = landAt(course, d, lat);
      vertices[o++] = look;
      vertices[o++] = terrain;
      vertices[o++] = 0;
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

/** Floats per card: place (4), rect (4), uv (4), misc (4). */
export const CARD_FLOATS = 16;

export interface Cards {
  data: Float32Array;
  /** Ride distance of each card, from the origin, in drawing order (sorted). */
  ds: Float32Array;
  count: number;
}

/**
 * One card per drawing of the course. The arch, signs and windmill sails of the Canvas
 * renderer are left out of the prototype (they are lettered or animated).
 */
export function buildScenery(
  course: Course,
  cells: ReadonlyMap<string, ArtCell>,
  driftOrigin: number,
  rich: boolean,
): Cards {
  const items = course.scenery.filter((p) => cells.has(p.kind) && (rich || !p.rich));
  const data = new Float32Array(items.length * CARD_FLOATS);
  const ds = new Float32Array(items.length);
  items.forEach((p, i) => {
    const cell = cells.get(p.kind)!;
    const mpu = (cell.heightM * p.size) / 100;
    const o = i * CARD_FLOATS;
    const local = p.d - course.origin;
    ds[i] = local;
    data.set(
      [
        local,
        lateralAt(course, p.d) - driftOrigin,
        elevationAt(course, p.d),
        p.lateral,
        cell.box[0] * mpu,
        -cell.box[3] * mpu,
        cell.box[2] * mpu,
        -cell.box[1] * mpu,
        cell.u0,
        cell.v0,
        cell.u1,
        cell.v1,
        landAt(course, p.d, p.lateral) + (p.lift ?? 0),
        10 + (i % 60000),
        0,
        0,
      ],
      o,
    );
  });
  return { data, ds, count: items.length };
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
