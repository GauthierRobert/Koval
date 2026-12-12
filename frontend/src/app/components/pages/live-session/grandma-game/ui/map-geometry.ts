import type { Climb } from '../engine/climb-segments';
import type { WorldRoute } from '../engine/world-route';
import { designOf } from '../maps/world/road-design';
import { WORLD } from '../maps/world/world-map';
import { REGIONS } from '../maps/world/world-regions';
import { RegionId } from '../maps/world/world-types';

/** SVG-ready geometry for the mini-map, the elevation profile and the world map. */

export interface Point {
  x: number;
  y: number;
}

export interface MiniMapGeometry {
  viewBox: string;
  /** Width over height of the view box. */
  aspect: number;
  /** The road of the ride, as far as it is decided. */
  path: string;
  /** The road picked at the next junction, not yet final. */
  next: string;
  /** The other roads of the world around. */
  roads: string;
  places: { at: Point; name: string }[];
  start: Point | null;
  landmarks: { kind: string; at: Point }[];
  project(x: number, y: number): Point;
}

export interface ProfileGeometry {
  width: number;
  height: number;
  area: string;
  line: string;
  minZ: number;
  maxZ: number;
  /** Ride distances the chart spans. */
  from: number;
  length: number;
  cobbles: { x: number; width: number }[];
  /** The timed climbs in view, with their index among the ride's climbs. */
  climbs: { index: number; x: number; width: number }[];
  /** Junctions in view. */
  junctions: number[];
  xAt(distance: number): number;
  yAt(z: number): number;
}

const MAP_SIZE = 200;
/** The mini-map shows this far around the rider, metres. */
export const MINI_RADIUS_M = 2600;

export function miniMapGeometry(
  route: WorldRoute,
  centre: Point,
  radius = MINI_RADIUS_M,
): MiniMapGeometry {
  const scale = MAP_SIZE / (radius * 2);
  const project = (x: number, y: number): Point => ({
    x: round((x - centre.x + radius) * scale),
    y: round(MAP_SIZE - (y - centre.y + radius) * scale),
  });
  const legs = route.heldLegs;
  const line = (xs: ArrayLike<number>, ys: ArrayLike<number>, stride: number) => {
    const parts: string[] = [];
    for (let i = 0; i < xs.length; i += stride) {
      const p = project(xs[i], ys[i]);
      parts.push(`${parts.length ? 'L' : 'M'}${p.x} ${p.y}`);
    }
    const p = project(xs[xs.length - 1], ys[ys.length - 1]);
    parts.push(`L${p.x} ${p.y}`);
    return parts.join('');
  };
  const decided = legs.slice(0, -1);
  const near = (x: number, y: number) =>
    Math.abs(x - centre.x) < radius * 1.6 && Math.abs(y - centre.y) < radius * 1.6;
  const roads = WORLD.roads
    .map((road) => designOf(road).plan)
    .filter((plan) => plan.some(([x, y]) => near(x, y)))
    .map((plan) =>
      line(
        plan.map((p) => p[0]),
        plan.map((p) => p[1]),
        1,
      ),
    )
    .join('');
  const places = WORLD.nodes
    .filter((n) => near(n.x, n.y))
    .map((n) => ({ at: project(n.x, n.y), name: n.name }));
  const s = route.start;
  return {
    viewBox: `0 0 ${MAP_SIZE} ${MAP_SIZE}`,
    aspect: 1,
    path: decided.map((l) => line(l.xs, l.ys, 8)).join(''),
    next: line(legs[legs.length - 1].xs, legs[legs.length - 1].ys, 8),
    roads,
    places,
    start: near(s.x, s.y) ? project(s.x, s.y) : null,
    landmarks: [],
    project,
  };
}

/** The road from a little behind the rider to a few km ahead, junctions marked. */
export function profileGeometry(
  route: WorldRoute,
  climbs: readonly Climb[],
  from: number,
  to: number,
  width = 300,
  height = 64,
  points = 150,
): ProfileGeometry {
  const span = Math.max(1, to - from);
  const profile = Array.from({ length: points }, (_, i) => {
    const distance = from + (i / (points - 1)) * span;
    return { distance, z: route.elevationAt(distance) };
  });
  const zs = profile.map((p) => p.z);
  const rawMin = Math.min(...zs);
  const rawMax = Math.max(...zs);
  // Never exaggerate a flat road into fake mountains: at least 40 m of vertical range.
  const range = Math.max(40, rawMax - rawMin);
  const minZ = rawMin - range * 0.1;
  const maxZ = minZ + range * 1.25;
  const xAt = (d: number) => round(((d - from) / span) * width);
  const yAt = (z: number) => round(height - ((z - minZ) / (maxZ - minZ)) * height);
  const line = profile.map((p, i) => `${i ? 'L' : 'M'}${xAt(p.distance)} ${yAt(p.z)}`).join('');
  const clampX = (d: number) => Math.min(width, Math.max(0, xAt(d)));
  const inView = (a: number, b: number) => b > from && a < to;
  return {
    width,
    height,
    line,
    area: `${line}L${width} ${height}L0 ${height}Z`,
    minZ: rawMin,
    maxZ: rawMax,
    from,
    length: span,
    cobbles: route.heldLegs
      .flatMap((l) => l.cobbles.map(([a, b]) => [a + l.start, b + l.start]))
      .filter(([a, b]) => inView(a, b))
      .map(([a, b]) => ({ x: clampX(a), width: round(clampX(b) - clampX(a)) })),
    climbs: climbs
      .map((c, index) => ({ c, index }))
      .filter(({ c }) => inView(c.start, c.end))
      .map(({ c, index }) => ({
        index,
        x: clampX(c.start),
        width: round(clampX(c.end) - clampX(c.start)),
      })),
    junctions: route.heldLegs
      .map((l) => l.start)
      .filter((d) => d > from && d < to && d > 0)
      .map(xAt),
    xAt,
    yAt,
  };
}

export interface WorldGeometry {
  viewBox: string;
  aspect: number;
  roads: { id: string; d: string }[];
  places: { id: string; name: string; region: RegionId; at: Point; color: string }[];
  regions: { id: RegionId; nameKey: string; at: Point; color: string }[];
  project(x: number, y: number): Point;
}

let world: WorldGeometry | null = null;

/** The whole world, for the start screen (built once). */
export function worldGeometry(): WorldGeometry {
  if (world) return world;
  const pad = 3000;
  const xs = WORLD.nodes.map((n) => n.x);
  const ys = WORLD.nodes.map((n) => n.y);
  const minX = Math.min(...xs) - pad;
  const maxX = Math.max(...xs) + pad;
  const minY = Math.min(...ys) - pad;
  const maxY = Math.max(...ys) + pad;
  const W = 600;
  const scale = W / (maxX - minX);
  const H = round((maxY - minY) * scale);
  const project = (x: number, y: number): Point => ({
    x: round((x - minX) * scale),
    y: round(H - (y - minY) * scale),
  });
  const roads = WORLD.roads.map((road) => ({
    id: road.id,
    d: designOf(road)
      .plan.map(([x, y], i) => {
        const p = project(x, y);
        return `${i ? 'L' : 'M'}${p.x} ${p.y}`;
      })
      .join(''),
  }));
  const places = WORLD.nodes.map((n) => ({
    id: n.id,
    name: n.name,
    region: n.region,
    at: project(n.x, n.y),
    color: REGIONS[n.region].poster.ground,
  }));
  const regions = (Object.keys(REGIONS) as RegionId[]).map((id) => {
    const mine = WORLD.nodes.filter((n) => n.region === id);
    const x = mine.reduce((s, n) => s + n.x, 0) / mine.length;
    const y = Math.max(...mine.map((n) => n.y)) + 1800;
    return {
      id,
      nameKey: REGIONS[id].nameKey,
      at: project(x, y),
      color: REGIONS[id].poster.ground,
    };
  });
  world = { viewBox: `0 0 ${W} ${H}`, aspect: W / H, roads, places, regions, project };
  return world;
}

function round(v: number): number {
  return Math.round(v * 10) / 10;
}
