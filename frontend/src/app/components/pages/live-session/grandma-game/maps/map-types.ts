import { ElevationKey, PlanPoint } from '../engine/route-track';
import { EventKind } from '../engine/race-events';

export type MapId = 'polder' | 'alpine' | 'riviera' | 'ardennes' | 'fjord' | 'toscana' | 'mesa';

export type SceneryKind =
  | 'pine'
  | 'oak'
  | 'poplar'
  | 'palm'
  | 'cypress'
  | 'bush'
  | 'rock'
  | 'tulips'
  | 'house'
  | 'cabin'
  | 'cactus'
  | 'vines'
  | 'chalet'
  | 'villa'
  | 'farm'
  | 'cow'
  | 'sheep'
  | 'haybale'
  | 'umbrella'
  | 'fence';

export type LandmarkKind =
  'windmill' | 'lighthouse' | 'church' | 'skiLift' | 'castle' | 'peak' | 'boat' | 'bakery';

export interface SceneryRule {
  kind: SceneryKind;
  /** Objects per km of road, per side. */
  perKm: number;
  /** Lateral distance range from the road centre, metres. */
  lateral: readonly [number, number];
  /** Restrict to one side: -1 left, 1 right. Default both. */
  side?: -1 | 1;
  /** Scale range. */
  scale?: readonly [number, number];
}

export interface Landmark {
  kind: LandmarkKind;
  /** Position along the route as a fraction of the lap. */
  at: number;
  /** Signed lateral offset (negative = left of travel). */
  lateral: number;
  scale?: number;
}

export interface SurfaceSection {
  kind: 'cobbles';
  from: number;
  to: number;
}

export interface MapTheme {
  skyTop: number;
  skyHorizon: number;
  fog: number;
  fogNear: number;
  fogFar: number;
  sun: number;
  /** Terrain vertex colours. */
  grass: number;
  grassAlt: number;
  dirt: number;
  rock: number;
  snow: number;
  sand: number;
  /** Elevations (m) where rock and snow start; Infinity to disable. */
  rockLine: number;
  snowLine: number;
  road: number;
  roadEdge: number;
  roadLine: number;
  /** Distant horizon silhouettes: height range (m) and colour. */
  horizon: { min: number; max: number; color: number };
  /** Height above the water level that is coloured as beach. Default 2.5 m. */
  sandBand?: number;
  /** Global water plane (sea, polder canals). */
  water?: { level: number; color: number };
  /** Sun position in degrees (elevation above the horizon, azimuth from east, CCW). */
  sunElevation?: number;
  sunAzimuth?: number;
  /** 0 = clear blue sky, 1 = overcast. */
  cloudCover?: number;
  /** Crop colours for a patchwork of farm parcels on gentle ground (none = meadow). */
  fields?: number[];
  /** Tone-mapping exposure. */
  exposure?: number;
}

export interface TerrainShape {
  /** Lateral half-width (m) where the ground follows the road exactly. */
  nearWidth: number;
  /** Lateral distance (m) where the ground is fully natural. */
  farWidth: number;
  /** Max average slope of the ground away from the road (keeps valleys open). */
  maxSlope: number;
  /** Offset below the road surface near the road, by signed lateral distance. */
  near: (lateral: number) => number;
  /** Natural ground height far from the road. `noise` returns roughly [-1, 1]. */
  natural: (x: number, y: number, noise: (x: number, y: number) => number) => number;
}

export interface RouteMap {
  id: MapId;
  nameKey: string;
  descriptionKey: string;
  difficulty: 1 | 2 | 3;
  loop: boolean;
  /** Horizontal plan (x east, y north, metres), smoothed by a spline. */
  plan: readonly PlanPoint[];
  /** Elevation keyframes along the route. */
  elevation: readonly ElevationKey[];
  theme: MapTheme;
  terrain: TerrainShape;
  scenery: readonly SceneryRule[];
  landmarks: readonly Landmark[];
  sections: readonly SurfaceSection[];
  events: readonly EventKind[];
}
