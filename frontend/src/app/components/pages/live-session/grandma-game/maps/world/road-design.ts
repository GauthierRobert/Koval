/**
 * Designs a road of the world from the two places it joins and the regions it crosses: its
 * bends, the hairpins a climb needs to stay rideable, its hills and its cobbles. Seeded by
 * the road's id: a road is the same on every ride and on every device. Cheap (a few dozen
 * points): only `roadTrack`, which densifies a road into a 5 m track, costs anything, and it
 * runs for the roads a ride takes, never for the whole world.
 */
import { ElevationKey, PlanPoint, RouteTrack, SURVEYED } from '../../engine/route-track';
import { SeededRandom, seedFrom } from '../../engine/seeded-random';
import { climbFigures, MonumentClimb, monumentClimb, MonumentClimbId } from './monument-climbs';
import { REGIONS } from './world-regions';
import { RoadStyle, WorldNode, WorldRoad } from './world-types';
import { WORLD_INDEX, WorldIndex } from './world-map';

export interface RoadDesign {
  plan: PlanPoint[];
  elevation: ElevationKey[];
  /** Cobbled stretch, as shares of the road (from `from` to `to`). */
  cobbles: [number, number][];
  /** The design's approximate length, metres. */
  length: number;
  /** The famous climb the road ends with, as shares of the road: the top is at its end. */
  climb?: { id: MonumentClimbId; from: number; to: number };
}

/** Straight-ish ends: a road leaves a junction before it starts bending. */
const CALM_ENDS_M = 260;
/** A climb is laid out for this share of the steepest gradient: hills come on top. */
const CLIMB_SHARE = 0.72;
const HAIRPIN_LEG_M = 1000;
/** A famous climb is reached by at least this much ordinary road. */
const APPROACH_M = 300;
/** How far a climb gets, as the crow flies, per metre of road: straight up, or in hairpins. */
const STRAIGHT_CLIMB = 0.97;
const HAIRPIN_CLIMB = 0.7;

export function styleOf(a: WorldNode, b: WorldNode): RoadStyle {
  const s = REGIONS[a.region].road;
  const t = REGIONS[b.region].road;
  const avg = (x: number, y: number) => (x + y) / 2;
  return {
    bends: avg(s.bends, t.bends),
    wavelength: avg(s.wavelength, t.wavelength),
    relief: avg(s.relief, t.relief),
    reliefWavelength: avg(s.reliefWavelength, t.reliefWavelength),
    maxGrade: avg(s.maxGrade, t.maxGrade),
    cobbles: Math.min(s.cobbles ?? 0, t.cobbles ?? 0),
  };
}

export function designRoad(road: WorldRoad, index: WorldIndex = WORLD_INDEX): RoadDesign {
  const a = index.node(road.from)!;
  const b = index.node(road.to)!;
  const style = styleOf(a, b);
  const rng = new SeededRandom(seedFrom(road.id));
  if (road.climb) return designClimbRoad(road, road.climb, a, b, style, rng);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const D = Math.hypot(dx, dy);
  const ux = dx / D;
  const uy = dy / D;
  const rise = Math.abs(b.z - a.z);
  const needed = rise / (style.maxGrade * CLIMB_SHARE);
  const plan =
    road.hairpins || needed > D * 1.12
      ? switchbacks(a, ux, uy, D, Math.max(needed, D * 1.3) * 1.06, rng)
      : meander(a, ux, uy, D, style, road.bends ?? 1, rng);
  const length = polyline(plan);
  const elevation = profile(a.z, b.z, length, style, road.relief ?? style.relief, rng);
  const cobbles: [number, number][] = [];
  if (style.cobbles && rng.next() < style.cobbles) {
    const from = 0.2 + rng.next() * 0.5;
    cobbles.push([from, Math.min(0.92, from + 400 / length + rng.next() * 0.06)]);
  }
  return { plan, elevation, cobbles, length };
}

/**
 * A road that ends with a famous climb: ordinary road from `a` to the foot, then the climb
 * as it is on the map (straight at the hill or in its hairpins) and as it is surveyed, its
 * gradients and cobbles to the metre, up to the top at `b`.
 */
function designClimbRoad(
  road: WorldRoad,
  id: MonumentClimbId,
  a: WorldNode,
  b: WorldNode,
  style: RoadStyle,
  rng: SeededRandom,
): RoadDesign {
  const climb: MonumentClimb = monumentClimb(id);
  const figures = climbFigures(climb);
  const D = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / D;
  const uy = (b.y - a.y) / D;
  const reach = Math.min(
    figures.length * (climb.hairpins ? HAIRPIN_CLIMB : STRAIGHT_CLIMB),
    D - APPROACH_M,
  );
  const foot = { x: a.x + ux * (D - reach), y: a.y + uy * (D - reach) };
  const approach = meander(a, ux, uy, D - reach, style, road.bends ?? 1, rng);
  const ascent = climb.hairpins
    ? switchbacks(foot, ux, uy, reach, figures.length, rng, climb.hairpins + 1)
    : meander(foot, ux, uy, reach, { ...style, bends: style.bends * 0.3 }, 1, rng);
  const plan = [...approach, ...ascent.slice(1)];
  const length = RouteTrack.lengthOf(plan);
  // The climb is measured back from the top: whatever the bends add goes to the approach.
  const before = length - figures.length;
  const footZ = b.z - figures.gain;
  const elevation = profile(a.z, footZ, before, style, road.relief ?? style.relief, rng).map(
    ([f, z]): ElevationKey => [(f * before) / length, z],
  );
  let at = before;
  let z = footZ;
  for (const [metres, percent] of climb.profile) {
    at += metres;
    z += (metres * percent) / 100;
    elevation.push([at / length, z]);
  }
  const cobbles: [number, number][] = climb.cobbles
    ? [[(before + climb.cobbles[0]) / length, (before + climb.cobbles[1]) / length]]
    : [];
  return { plan, elevation, cobbles, length, climb: { id, from: before / length, to: 1 } };
}

/** A climb in zigzags: legs across the slope, joined by hairpins. */
function switchbacks(
  a: { x: number; y: number },
  ux: number,
  uy: number,
  D: number,
  wanted: number,
  rng: SeededRandom,
  legs = 0,
): PlanPoint[] {
  const n = legs || Math.max(2, Math.round(wanted / HAIRPIN_LEG_M));
  const advance = D / n;
  const width = Math.sqrt(Math.max(0, (wanted / n) ** 2 - advance ** 2));
  const plan: PlanPoint[] = [[a.x, a.y]];
  const side = rng.next() < 0.5 ? -1 : 1;
  for (let k = 0; k < n; k++) {
    const along = advance * (k + 0.5);
    const across = (k % 2 === 0 ? 1 : -1) * side * (width / 2) * (0.85 + rng.next() * 0.3);
    plan.push([a.x + ux * along - uy * across, a.y + uy * along + ux * across]);
  }
  plan.push([a.x + ux * D, a.y + uy * D]);
  return plan;
}

/** A country road: bends of the region's size, calm near both junctions. */
function meander(
  a: { x: number; y: number },
  ux: number,
  uy: number,
  D: number,
  style: RoadStyle,
  bends: number,
  rng: SeededRandom,
): PlanPoint[] {
  const phase1 = rng.next() * Math.PI * 2;
  const phase2 = rng.next() * Math.PI * 2;
  const amp = style.bends * bends;
  const wl = style.wavelength;
  const step = Math.min(140, wl / 3);
  const n = Math.max(2, Math.ceil(D / step));
  const plan: PlanPoint[] = [];
  for (let i = 0; i <= n; i++) {
    const along = (i / n) * D;
    const calm = Math.min(1, along / CALM_ENDS_M, (D - along) / CALM_ENDS_M);
    const across =
      amp *
      calm *
      (0.7 * Math.sin((along / wl) * Math.PI * 2 + phase1) +
        0.3 * Math.sin((along / (wl * 0.43)) * Math.PI * 2 + phase2));
    plan.push([a.x + ux * along - uy * across, a.y + uy * along + ux * across]);
  }
  return plan;
}

/**
 * The road's elevation by share of its length: a steady way from one end to the other plus
 * the region's hills, flattened wherever they would make the road steeper than the region
 * allows (which is where the Ardennes get their short walls).
 */
function profile(
  z0: number,
  z1: number,
  length: number,
  style: RoadStyle,
  relief: number,
  rng: SeededRandom,
): ElevationKey[] {
  const n = Math.max(4, Math.round(length / 100));
  const p1 = rng.next() * Math.PI * 2;
  const p2 = rng.next() * Math.PI * 2;
  const wl = style.reliefWavelength;
  const hills = (f: number) => {
    const d = f * length;
    return (
      Math.sin(f * Math.PI) *
      (0.75 * Math.sin((d / wl) * Math.PI * 2 + p1) +
        0.25 * Math.sin((d / (wl * 0.5)) * Math.PI * 2 + p2))
    );
  };
  const base = (f: number) => z0 + (z1 - z0) * f;
  const baseGrade = Math.abs(z1 - z0) / length;
  let steepest = 0;
  for (let i = 0; i < n; i++)
    steepest = Math.max(steepest, Math.abs(hills((i + 1) / n) - hills(i / n)) / (length / n));
  const room = Math.max(0, style.maxGrade * 0.95 - baseGrade);
  const amp = steepest > 0 ? Math.min(relief, room / steepest) : 0;
  return Array.from({ length: n + 1 }, (_, i): ElevationKey => {
    const f = i / n;
    return [f, base(f) + amp * hills(f)];
  });
}

function polyline(points: readonly PlanPoint[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++)
    total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  return total;
}

/** Heading (radians, 0 east, counter-clockwise) a road leaves `nodeId` with. */
export function departureHeading(road: WorldRoad, nodeId: string): number {
  const plan = designOf(road).plan;
  const [p, q] =
    road.from === nodeId ? [plan[0], plan[1]] : [plan[plan.length - 1], plan[plan.length - 2]];
  return Math.atan2(q[1] - p[1], q[0] - p[0]);
}

const designs = new Map<string, RoadDesign>();

/** The design of a road, remembered (it is small). */
export function designOf(road: WorldRoad): RoadDesign {
  let d = designs.get(road.id);
  if (!d) designs.set(road.id, (d = designRoad(road)));
  return d;
}

const TRACKS_KEPT = 12;
const tracks = new Map<string, RouteTrack>();

/**
 * The road as a 5 m track from `from` to `to`, its ends exactly on the two places. The last
 * few are remembered (a ride often comes back the way it went).
 */
export function roadTrack(road: WorldRoad, index: WorldIndex = WORLD_INDEX): RouteTrack {
  const cached = tracks.get(road.id);
  if (cached) {
    tracks.delete(road.id);
    tracks.set(road.id, cached);
    return cached;
  }
  const design = index === WORLD_INDEX ? designOf(road) : designRoad(road, index);
  const track = design.climb
    ? RouteTrack.fromPlan(design.plan, design.elevation, false, SURVEYED)
    : RouteTrack.fromPlan(design.plan, design.elevation, false);
  // Smoothing moves the ends a little: put them back on the places, where the next road
  // starts, and the foot of a famous climb back at its height, so it climbs what it climbs.
  const zs = track.zs;
  const last = zs.length - 1;
  const top = index.node(road.to)!.z;
  const pins: [at: number, z: number][] = [
    [0, index.node(road.from)!.z],
    [last, top],
  ];
  if (design.climb) {
    const gain = climbFigures(monumentClimb(design.climb.id)).gain;
    pins.splice(1, 0, [Math.round(design.climb.from * last), top - gain]);
  }
  const offsets = pins.map(([at, z]) => z - zs[at]);
  for (let p = 1; p < pins.length; p++) {
    const [i0, i1] = [pins[p - 1][0], pins[p][0]];
    // Each pin is moved once, by the stretch that ends at it (the first by the one it starts).
    for (let i = p === 1 ? i0 : i0 + 1; i <= i1; i++)
      zs[i] += offsets[p - 1] + (offsets[p] - offsets[p - 1]) * ((i - i0) / (i1 - i0));
  }
  tracks.set(road.id, track);
  if (tracks.size > TRACKS_KEPT) tracks.delete(tracks.keys().next().value!);
  return track;
}
