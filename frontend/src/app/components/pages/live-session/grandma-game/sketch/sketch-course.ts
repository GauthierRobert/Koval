/**
 * The road as the sketch draws it: a stretch of the ride sampled every few metres (elevation,
 * heading, sideways drift), with what stands along it and the colours of the countries it
 * crosses. sketch-route builds it on the page from the ride's road; it is plain data, so it
 * travels to the drawing worker as it is. A ride through the world sends a new stretch now
 * and then (the road ahead was chosen, the one behind is let go): it covers the same
 * distances with the same values, so the picture goes on without a jump. This file holds
 * the lookups asked of it on every frame. Distances are metres ridden since the start.
 */
import type { FeatureKind } from '../maps/world/world-types';
import type { Look } from './sketch-looks';
import type { SpriteKind } from './sketch-sprites';

export const ROAD_HALF_M = 2.6;
export const POLE_EVERY_M = 45;
/** Metres between two samples of the road. */
export const SAMPLE_M = 5;
/** Metres between two terrain classes. */
export const TERRAIN_M = 48;
/** The road must be known this far ahead of the rider: what the camera sees. */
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
  /** Floating above the ground, metres (jellyfish, balloons, islands in the sky). */
  lift?: number;
  /** Only drawn in the full landscape (the renderer's `Detail.rich`): copses far in the fields. */
  rich?: boolean;
}

/** A road leaving a junction, drawn as the start of it on the ground. */
export interface Branch {
  /** Ride distance of the junction. */
  d: number;
  /** Direction relative to the road there, radians (positive: to the right of the screen). */
  angle: number;
}

/**
 * What the road goes through, under or over on this stretch (see `RoadFeature`): ride
 * distances, `to` equal to `from` for what spans the road (an overpass, a gate).
 */
export interface CourseFeature {
  kind: FeatureKind;
  from: number;
  to: number;
  /** Makes each tunnel's hill, each viaduct and each gate its own. */
  seed: number;
  /** A gate's stone, a village street's: the colour of its walls. */
  stone?: string;
  /** A village street's middle (its junction), where the crowd and the bunting are. */
  centre?: number;
}

/**
 * A house of a village street, its front along the road: from `d` to `d + length` (ride
 * distance), `out` metres from the road's middle on `side`, `wall` metres to the eaves.
 */
export interface House {
  d: number;
  length: number;
  side: -1 | 1;
  out: number;
  /** Depth from the front to the back, metres (the end wall seen down the street). */
  depth: number;
  wall: number;
  /** How high the roof rises over the eaves, metres (0: flat). */
  rise: number;
  roof: 'gable' | 'flat' | 'step';
  floors: number;
  colour: string;
  roofColour: string;
  /** A door on the ground floor, at this share of the front (none: shop windows). */
  door?: number;
}

/** From `from` on (ride distance), the ground has the colours of `looks[look]`. */
export interface LookZone {
  from: number;
  look: number;
}

export interface Course {
  /** The ride it draws: a new id means a new landscape, the same id a further stretch. */
  id: string;
  /** Ride distance of the first sample, a multiple of SAMPLE_M. */
  origin: number;
  /** Ride distance where the known road ends. */
  length: number;
  loop: boolean;
  /** Sampled every SAMPLE_M from `origin`. */
  z: Float32Array;
  /** Direction of the road, radians, summed along it (never wrapped). */
  heading: Float64Array;
  /** Sideways drift: the sum of the headings, metres. */
  lateral: Float64Array;
  /** One `Terrain` per TERRAIN_M of ride distance, the first for `terrainFrom` × TERRAIN_M. */
  terrain: Uint8Array;
  terrainFrom: number;
  /** Cobbled stretches: [from, to], metres. */
  cobbles: [number, number][];
  /** Sorted along the road. */
  scenery: Placed[];
  /** Side roads at the junctions. */
  branches: Branch[];
  /** The colours along the road: `zones` sorted, each naming one of `looks`. */
  looks: Look[];
  zones: LookZone[];
  /** The first look (the start screen's). */
  look: Look;
  /** Tunnels, bridges, villages..., sorted by `from` (none: open road all the way). */
  features?: CourseFeature[];
  /** The houses of the villages, sorted by `d`. */
  houses?: House[];
}

/** The feature of one of `kinds` that covers ride distance `d`, if any. */
export function featureAt(
  course: Pick<Course, 'features'>,
  d: number,
  kinds: readonly FeatureKind[],
  margin = 0,
): CourseFeature | null {
  const list = course.features;
  if (!list) return null;
  for (const f of list) {
    if (f.from - margin > d) break;
    if (d <= f.to + margin && kinds.includes(f.kind)) return f;
  }
  return null;
}

/** How far a side road is drawn from its junction, metres. */
export const BRANCH_M = 70;

/**
 * True when a point `lateral` metres to the right of the road at distance `d` is on a side
 * road, or within `margin` metres of one: nothing is planted or fenced across its mouth.
 */
export function onSideRoad(
  course: Pick<Course, 'branches'>,
  d: number,
  lateral: number,
  margin = 0,
): boolean {
  for (const b of course.branches) {
    const forward = d - b.d;
    if (Math.abs(forward) > BRANCH_M + margin) continue;
    const cos = Math.cos(b.angle);
    const sin = Math.sin(b.angle);
    // Along the side road from the junction, and sideways from its middle.
    const along = forward * cos + lateral * sin;
    const off = lateral * cos - forward * sin;
    if (along >= 0 && along <= BRANCH_M && Math.abs(off) <= ROAD_HALF_M + margin) return true;
  }
  return false;
}

export const EMPTY_COURSE: Course = {
  id: '',
  origin: 0,
  length: 0,
  loop: false,
  z: new Float32Array(2),
  heading: new Float64Array(2),
  lateral: new Float64Array(2),
  terrain: new Uint8Array(1),
  terrainFrom: 0,
  cobbles: [],
  scenery: [],
  branches: [],
  looks: [],
  zones: [],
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
  return sample(course.z, distance - course.origin, 0, 0);
}

/** Direction of the road at `distance`, radians (the sum of its bends so far). */
export function headingAt(course: Course, distance: number): number {
  return sample(course.heading, distance - course.origin, 0, 0);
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
  const local = distance - course.origin;
  const at = local / SAMPLE_M;
  if (at <= 0) return table[0] + local * h[0];
  if (at >= last) return table[last] + (local - last * SAMPLE_M) * h[last];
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
  const i = Math.min(
    t.length - 1,
    Math.max(0, Math.floor(distance / TERRAIN_M) - course.terrainFrom),
  );
  return t[i] as Terrain;
}

export function cobbledAt(course: Course, distance: number): boolean {
  return course.cobbles.some(([a, b]) => distance >= a && distance <= b);
}

/** The colours of the land at `distance`. */
export function lookAt(course: Course, distance: number): Look {
  const zones = course.zones;
  if (!zones.length) return course.look;
  let lo = 0;
  let hi = zones.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (zones[mid].from <= distance) lo = mid;
    else hi = mid - 1;
  }
  return course.looks[zones[lo].look];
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
