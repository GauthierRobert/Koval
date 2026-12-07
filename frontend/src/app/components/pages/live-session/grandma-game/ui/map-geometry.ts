import { RouteTrack } from '../engine/route-track';
import { LandmarkKind, RouteMap } from '../maps/map-types';

/** SVG-ready geometry for the mini-map, the elevation profile and the route picker. */

export interface MiniMapGeometry {
  viewBox: string;
  path: string;
  start: Point;
  landmarks: { kind: LandmarkKind; at: Point }[];
  project(x: number, y: number): Point;
}

export interface ProfileGeometry {
  width: number;
  height: number;
  area: string;
  line: string;
  minZ: number;
  maxZ: number;
  length: number;
  cobbles: { x: number; width: number }[];
  xAt(distance: number): number;
  yAt(z: number): number;
}

export interface Point {
  x: number;
  y: number;
}

export interface RouteSummary {
  map: RouteMap;
  lengthKm: number;
  ascent: number;
  maxGradientPct: number;
  sparkline: string;
}

const MAP_SIZE = 200;
const MAP_PAD = 12;

/** Landmarks worth a marker on the mini-map (named in its tooltip). */
export const MAPPED_LANDMARKS: ReadonlySet<LandmarkKind> = new Set([
  'windmill',
  'lighthouse',
  'church',
  'castle',
  'skiLift',
  'bakery',
]);

export function miniMapGeometry(map: RouteMap, track: RouteTrack): MiniMapGeometry {
  const b = track.bounds;
  const span = Math.max(b.maxX - b.minX, b.maxY - b.minY);
  const scale = (MAP_SIZE - MAP_PAD * 2) / span;
  const offX = MAP_PAD + (MAP_SIZE - MAP_PAD * 2 - (b.maxX - b.minX) * scale) / 2;
  const offY = MAP_PAD + (MAP_SIZE - MAP_PAD * 2 - (b.maxY - b.minY) * scale) / 2;
  const project = (x: number, y: number): Point => ({
    x: round(offX + (x - b.minX) * scale),
    y: round(MAP_SIZE - (offY + (y - b.minY) * scale)),
  });
  const stride = Math.max(1, Math.floor(track.count / 300));
  const parts: string[] = [];
  for (let i = 0; i < track.count; i += stride) {
    const p = project(track.xs[i], track.ys[i]);
    parts.push(`${parts.length ? 'L' : 'M'}${p.x} ${p.y}`);
  }
  const end = project(track.xs[track.count - 1], track.ys[track.count - 1]);
  parts.push(`L${end.x} ${end.y}`);
  const landmarks = map.landmarks
    .filter((l) => MAPPED_LANDMARKS.has(l.kind) && Math.abs(l.lateral) < 400)
    .map((l) => {
      const s = track.sample(l.at * track.length);
      return {
        kind: l.kind,
        at: project(s.x + Math.sin(s.heading) * l.lateral, s.y - Math.cos(s.heading) * l.lateral),
      };
    });
  return {
    viewBox: `0 0 ${MAP_SIZE} ${MAP_SIZE}`,
    path: parts.join(''),
    start: project(track.xs[0], track.ys[0]),
    landmarks,
    project,
  };
}

export function profileGeometry(
  map: RouteMap,
  track: RouteTrack,
  width = 300,
  height = 64,
  points = 150,
): ProfileGeometry {
  const profile = track.profile(points);
  const zs = profile.map((p) => p.z);
  const rawMin = Math.min(...zs);
  const rawMax = Math.max(...zs);
  // Never exaggerate a flat route into fake mountains: at least 40 m of vertical range.
  const range = Math.max(40, rawMax - rawMin);
  const minZ = rawMin - range * 0.1;
  const maxZ = minZ + range * 1.25;
  const xAt = (d: number) => round((d / track.length) * width);
  const yAt = (z: number) => round(height - ((z - minZ) / (maxZ - minZ)) * height);
  const line = profile.map((p, i) => `${i ? 'L' : 'M'}${xAt(p.distance)} ${yAt(p.z)}`).join('');
  return {
    width,
    height,
    line,
    area: `${line}L${width} ${height}L0 ${height}Z`,
    minZ: rawMin,
    maxZ: rawMax,
    length: track.length,
    cobbles: map.sections.map((s) => ({
      x: round(s.from * width),
      width: round((s.to - s.from) * width),
    })),
    xAt,
    yAt,
  };
}

export function summarize(map: RouteMap): RouteSummary {
  const track = RouteTrack.fromPlan(map.plan, map.elevation, map.loop);
  let max = 0;
  for (let d = 0; d < track.length; d += 25) max = Math.max(max, track.gradientAt(d));
  return {
    map,
    lengthKm: track.length / 1000,
    ascent: track.totalAscent,
    maxGradientPct: max * 100,
    sparkline: profileGeometry(map, track, 120, 32, 60).area,
  };
}

function round(v: number): number {
  return Math.round(v * 10) / 10;
}
