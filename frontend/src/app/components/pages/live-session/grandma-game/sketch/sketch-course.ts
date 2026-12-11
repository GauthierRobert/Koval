/**
 * The road as the sketch draws it: a route of the game sampled every few metres (elevation,
 * heading, sideways drift), with what stands along it and the colours of its country.
 * sketch-route builds it on the page from the route; it is plain data, so it travels to the
 * drawing worker as it is. This file holds the lookups asked of it on every frame.
 */
import type { Look } from './sketch-looks';
import type { SpriteKind } from './sketch-sprites';

export const ROAD_HALF_M = 2.6;
export const POLE_EVERY_M = 45;
/** Metres between two samples of the road. */
export const SAMPLE_M = 5;
/** Metres between two terrain classes. */
export const TERRAIN_M = 48;
/** The road is sampled this far past the end of the lap: what the camera sees ahead. */
export const AHEAD_M = 1700;

/** Open fields, hillsides, bare rock, snow. */
export const enum Terrain {
  Open = 0,
  Slopes = 1,
  Rock = 2,
  Snow = 3,
}

export interface Placed {
  d: number;
  /** A drawing, or the start arch, or a climb's sign. */
  kind: SpriteKind | 'arch' | 'sign';
  size: number;
  /** Signed distance from the road centre, metres. */
  lateral: number;
  color?: string;
  /** Text written on it (kilometre stones, the arch, climb signs). */
  label?: string;
}

export interface Course {
  /** The route it draws: a new id means a new landscape. */
  id: string;
  /** Length of a lap, metres. */
  length: number;
  loop: boolean;
  /** Sampled every SAMPLE_M from 0 to length + AHEAD_M. */
  z: Float32Array;
  /** Direction of the road, radians, summed along it (never wrapped). */
  heading: Float64Array;
  /** Sideways drift: the sum of the headings, metres. */
  lateral: Float64Array;
  /** One `Terrain` per TERRAIN_M. */
  terrain: Uint8Array;
  /** Cobbled stretches: [from, to], metres. */
  cobbles: [number, number][];
  /** Sorted along the road. */
  scenery: Placed[];
  look: Look;
}

export const EMPTY_COURSE: Course = {
  id: '',
  length: 0,
  loop: false,
  z: new Float32Array(2),
  heading: new Float64Array(2),
  lateral: new Float64Array(2),
  terrain: new Uint8Array(1),
  cobbles: [],
  scenery: [],
  look: null as unknown as Look,
};

/**
 * The value at `d` of a table of samples, on a curve through them whose slope is `m0` at the
 * sample before and `m1` at the one after (per sample). Slopes that agree from one span to
 * the next give a curve without kinks: a road drawn from straight spans changes its turning
 * speed at every sample, which shows as a tick in every bend.
 */
function hermite(p0: number, p1: number, m0: number, m1: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * p1 + (t3 - t2) * m1
  );
}

/** A smooth curve through the samples; the slopes carry it on past both ends. */
function sample(
  table: Float32Array | Float64Array,
  d: number,
  slopeStart: number,
  slopeEnd: number,
): number {
  const last = table.length - 1;
  const at = d / SAMPLE_M;
  if (at <= 0) return table[0] + d * slopeStart;
  if (at >= last) return table[last] + (d - last * SAMPLE_M) * slopeEnd;
  const i = Math.floor(at);
  const before = table[Math.max(0, i - 1)];
  const after = table[Math.min(last, i + 2)];
  return hermite(
    table[i],
    table[i + 1],
    (table[i + 1] - before) / 2,
    (after - table[i]) / 2,
    at - i,
  );
}

/** Road elevation at `distance`, metres. */
export function elevationAt(course: Course, distance: number): number {
  return sample(course.z, distance, 0, 0);
}

/** Direction of the road at `distance`, radians (the sum of its bends so far). */
export function headingAt(course: Course, distance: number): number {
  return sample(course.heading, distance, 0, 0);
}

/**
 * Sideways drift of the road at `distance`, metres. Its place on screen comes from
 * differences of this function, so it depends on nothing but the two distances: summing the
 * bends strip by strip from the camera made the whole picture step sideways every time the
 * camera crossed a strip. Its slope at each sample is the road's direction there.
 */
export function lateralAt(course: Course, distance: number): number {
  const h = course.heading;
  const table = course.lateral;
  const last = table.length - 1;
  const at = distance / SAMPLE_M;
  if (at <= 0) return table[0] + distance * h[0];
  if (at >= last) return table[last] + (distance - last * SAMPLE_M) * h[last];
  const i = Math.floor(at);
  return hermite(table[i], table[i + 1], h[i] * SAMPLE_M, h[i + 1] * SAMPLE_M, at - i);
}

/** Change of heading per metre at `distance` (positive bends to the right of the screen). */
export function curvatureAt(course: Course, distance: number): number {
  return (
    (headingAt(course, distance + SAMPLE_M) - headingAt(course, distance - SAMPLE_M)) /
    (2 * SAMPLE_M)
  );
}

export function terrainAt(course: Course, distance: number): Terrain {
  const t = course.terrain;
  const i = Math.min(t.length - 1, Math.max(0, Math.floor(distance / TERRAIN_M)));
  return t[i] as Terrain;
}

export function cobbledAt(course: Course, distance: number): boolean {
  const d = course.loop && course.length > 0 ? distance % course.length : distance;
  return course.cobbles.some(([a, b]) => d >= a && d <= b);
}

/** Index of the first item farther than `d` (items sorted by distance). */
export function firstAfter(items: readonly Placed[], d: number): number {
  let lo = 0;
  let hi = items.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (items[mid].d <= d) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
