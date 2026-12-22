/**
 * The painted picture of the world (public/ride3d/world.webp, a diorama of the 21 regions built
 * and photographed by the Godot project: /godot/world_map.gd) and where each place lies on it.
 * The numbers are those of its camera: change them together.
 */
import { designOf } from '../../../maps/world/road-design';
import { WORLD, WORLD_INDEX } from '../../../maps/world/world-map';
import { REGIONS } from '../../../maps/world/world-regions';
import type { RegionId } from '../../../maps/world/world-types';
import { Point, smoothPath, WorldGeometry } from '../../map-geometry';

export const WORLD_PICTURE = 'ride3d/world.webp';
/** Diorama units a kilometre, the camera's tilt (radians) and what it covers, in units. */
const UNITS_PER_KM = 8.6;
const TILT = 0.96;
const SPAN = { width: 1244, height: 700 };
/** The kilometre in the middle of the picture, and how high a metre stands. */
const CENTRE = { x: 30, y: 20 };
const UNITS_PER_M = 0.0085;

let painted: WorldGeometry | null = null;

/** `x`, `y` and `z` in metres (east, north, up), as the world's places are given. */
export function onPicture(x: number, y: number, z = 0): Point {
  const east = (x / 1000 - CENTRE.x) * UNITS_PER_KM;
  const south = (CENTRE.y - y / 1000) * UNITS_PER_KM;
  const up = Math.max(0, z) * UNITS_PER_M * Math.cos(TILT) - south * Math.sin(TILT);
  return { x: round(east + SPAN.width / 2), y: round(SPAN.height / 2 - up) };
}

/** The world's places and roads laid on the picture (built once). */
export function paintedWorld(): WorldGeometry {
  if (painted) return painted;
  const roads = WORLD.roads.map((road) => {
    const from = WORLD_INDEX.node(road.from)!;
    const to = WORLD_INDEX.node(road.to)!;
    const plan = designOf(road).plan;
    const last = Math.max(1, plan.length - 1);
    return {
      id: road.id,
      d: smoothPath(
        plan.map(([x, y], i) => onPicture(x, y, from.z + ((to.z - from.z) * i) / last)),
      ),
    };
  });
  const places = WORLD.nodes.map((n) => ({
    id: n.id,
    name: n.name,
    region: n.region,
    at: onPicture(n.x, n.y, n.z),
    color: REGIONS[n.region].poster.ground,
  }));
  const regions = (Object.keys(REGIONS) as RegionId[]).map((id) => {
    const mine = places.filter((p) => p.region === id);
    return {
      id,
      nameKey: REGIONS[id].nameKey,
      at: {
        x: round(mine.reduce((sum, p) => sum + p.at.x, 0) / mine.length),
        y: round(mine.reduce((sum, p) => sum + p.at.y, 0) / mine.length),
      },
      color: REGIONS[id].poster.ground,
    };
  });
  painted = {
    viewBox: `0 0 ${SPAN.width} ${SPAN.height}`,
    aspect: SPAN.width / SPAN.height,
    width: SPAN.width,
    height: SPAN.height,
    unitsPerKm: UNITS_PER_KM,
    roads,
    places,
    regions,
    project: (x, y) => onPicture(x, y),
  };
  return painted;
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}
