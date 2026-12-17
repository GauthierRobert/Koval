import type { Climb } from '../engine/climb-segments';
import type { WorldRoute } from '../engine/world-route';
import { designOf } from '../maps/world/road-design';
import { WORLD, WORLD_INDEX } from '../maps/world/world-map';
import { REGIONS } from '../maps/world/world-regions';
import { RegionId, WorldNode } from '../maps/world/world-types';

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
  /** `label`: where the name is written (null: no room for it among its neighbours'). */
  places: { at: Point; name: string; label: PlaceLabel | null }[];
  start: Point | null;
  landmarks: { kind: string; at: Point }[];
  project(x: number, y: number): Point;
}

/** Where a place's name is written: its start, middle or end (`anchor`) and its baseline. */
export interface PlaceLabel {
  x: number;
  y: number;
  anchor: 'start' | 'middle' | 'end';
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

/** The roads leaving a place are looked at this far out to tell which way they go, metres. */
const LABEL_CLEAR_M = 350;
/** A letter of a place's name is about this wide, and the name this high, in map units. */
const LETTER_W = 5;
const LABEL_H = 7;
/** Room kept between a name and the edge of the map: its outline and tall letters need it. */
const LABEL_EDGE = 3;

/**
 * Where to write a place's name: in the corner around its dot that the roads leaving it
 * keep clear of, so that the route never runs through the letters, and inside the map.
 */
export function placeLabel(
  node: WorldNode,
  project: (x: number, y: number) => Point,
  taken: readonly LabelBox[] = [],
): PlaceLabel {
  const at = project(node.x, node.y);
  const roads = WORLD_INDEX.roadsAt(node.id).map((road) => {
    const plan = designOf(road).plan;
    const out = road.from === node.id ? plan : [...plan].reverse();
    const away = (p: readonly [number, number]) => Math.hypot(p[0] - node.x, p[1] - node.y);
    const far = out.find((p) => away(p) > LABEL_CLEAR_M) ?? out[out.length - 1];
    const p = project(far[0], far[1]);
    return Math.atan2(p.y - at.y, p.x - at.x);
  });
  const width = node.name.length * LETTER_W;
  // Beside the dot on either side, above or below its line; or centred over or under it.
  const spots: PlaceLabel[] = [];
  for (const up of [-1, 1]) {
    const y = up < 0 ? at.y - 4 : at.y + 4 + LABEL_H;
    spots.push({ x: at.x + 5, y, anchor: 'start' }, { x: at.x - 5, y, anchor: 'end' });
    spots.push({ x: at.x, y: y + up * 3, anchor: 'middle' });
  }
  let best = spots[0];
  let bestScore = -Infinity;
  for (const label of spots) {
    const from = labelStart(label, width);
    // The middle of the name, seen from the dot: the roads should point elsewhere.
    const angle = Math.atan2(label.y - LABEL_H / 2 - at.y, from + width / 2 - at.x);
    let score = roads.reduce((least, road) => Math.min(least, turnBetween(angle, road)), Math.PI);
    if (from < 0 || from + width > MAP_SIZE || label.y < LABEL_H || label.y > MAP_SIZE)
      score -= Math.PI;
    // Never over a name already written, if another corner is free.
    const box = labelBox(label, node.name);
    if (taken.some((other) => overlap(box, other))) score -= Math.PI * 2;
    if (score > bestScore + 1e-6) [best, bestScore] = [label, score];
  }
  return best;
}

/** The room a name takes on the map. */
export interface LabelBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function labelBox(label: PlaceLabel, name: string): LabelBox {
  const width = name.length * LETTER_W;
  const left = labelStart(label, width);
  return { left, right: left + width, top: label.y - LABEL_H, bottom: label.y + 1 };
}

function overlap(a: LabelBox, b: LabelBox): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/**
 * Names for the places in view, the nearest to `centre` first: a name that would be written
 * over one already there moves to another corner of its dot, or is left out.
 */
function nameplaces(
  nodes: readonly WorldNode[],
  centre: Point,
  project: (x: number, y: number) => Point,
): MiniMapGeometry['places'] {
  const taken: LabelBox[] = [];
  return [...nodes]
    .sort(
      (a, b) =>
        Math.hypot(a.x - centre.x, a.y - centre.y) - Math.hypot(b.x - centre.x, b.y - centre.y),
    )
    .map((n) => {
      const label = placeLabel(n, project, taken);
      const box = labelBox(label, n.name);
      // A name cut by the edge of the map says nothing: it waits for its place to come in.
      const whole =
        box.left >= LABEL_EDGE &&
        box.right <= MAP_SIZE - LABEL_EDGE &&
        box.top >= LABEL_EDGE &&
        box.bottom <= MAP_SIZE - LABEL_EDGE;
      const free = whole && !taken.some((other) => overlap(box, other));
      if (free) taken.push(box);
      return { at: project(n.x, n.y), name: n.name, label: free ? label : null };
    });
}

/** Where a name `width` wide starts, from its anchor. */
export function labelStart(label: PlaceLabel, width: number): number {
  if (label.anchor === 'start') return label.x;
  return label.anchor === 'end' ? label.x - width : label.x - width / 2;
}

/** The angle between two directions, 0 to π. */
function turnBetween(a: number, b: number): number {
  const d = Math.abs(a - b) % (2 * Math.PI);
  return d > Math.PI ? 2 * Math.PI - d : d;
}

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
  const places = nameplaces(
    WORLD.nodes.filter((n) => near(n.x, n.y)),
    centre,
    project,
  );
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
