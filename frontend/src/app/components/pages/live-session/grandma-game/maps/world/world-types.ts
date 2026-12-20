/**
 * The game's world: one big map made of regions (a country each, with its own colours,
 * scenery and events), places where roads meet, and the roads between them. It is plain
 * data, a few kilobytes: nothing of a road is built until a ride takes it (see
 * `engine/world-route.ts`), so the world can grow as large as wanted at no cost.
 */
import type { EventKind } from '../../engine/race-events';
import type { Look } from '../../sketch/sketch-looks';
import type { SpriteKind } from '../../sketch/sketch-sprites';
import type { MonumentClimbId } from './monument-climbs';

export type RegionId =
  | 'polder'
  | 'ardennes'
  | 'toscana'
  | 'riviera'
  | 'alpine'
  | 'fjord'
  | 'mesa'
  | 'jungle'
  | 'glacier'
  | 'icefield'
  | 'clouds'
  | 'reef'
  | 'flanders'
  | 'nord'
  | 'lario'
  | 'highlands'
  | 'sakura'
  | 'savanna'
  | 'dunes'
  | 'volcano'
  | 'moon';

/** Things standing along the road, in a region's own drawings. */
export interface RegionScenery {
  kind: SpriteKind;
  /** Drawings per km of road, per side. */
  perKm: number;
  /** Distance from the road centre, metres. */
  lateral: readonly [number, number];
  /** Only on one side: -1 left, 1 right. Default both. */
  side?: -1 | 1;
  scale?: readonly [number, number];
  /** Floating above the ground (jellyfish, balloons), metres. */
  lift?: readonly [number, number];
}

/** Rarer, bigger things (a windmill, a castle, a far peak), a few per road. */
export interface RegionLandmark {
  kind: SpriteKind;
  /** On average one every this many km. */
  everyKm: number;
  /** Distance from the road centre, metres (signed: negative is the left). */
  lateral: readonly [number, number];
  scale?: number;
  /** Floating above the ground, metres. */
  lift?: number;
}

/**
 * The pieces a road is laid out from: a straight, a long sweeping bend, a corner (two sharp
 * turns with a straight between them, a village dogleg), a run of esses.
 */
export type RoadMove = 'straight' | 'sweep' | 'corner' | 'esses';

/** How a region's roads are laid out. */
export interface RoadStyle {
  /** Sideways bends, metres, and their length, metres. */
  bends: number;
  wavelength: number;
  /** Hills on the way, metres high, and how far apart, metres. */
  relief: number;
  reliefWavelength: number;
  /** The steepest a road may be (average over 100 m), as a fraction. */
  maxGrade: number;
  /** Share of the roads with a cobbled stretch. */
  cobbles?: number;
  /** How often each piece of road comes (weights; unset: an even mix). */
  moves?: Partial<Record<RoadMove, number>>;
}

/** The houses of a region's villages, lining the street the road becomes there. */
export interface TownStyle {
  /** Share of the region's places that are villages (the rest: a crossroads in the open). */
  share: number;
  walls: readonly string[];
  roofs: readonly string[];
  /** A pitched roof, a flat one, or a stepped gable (the Low Countries). */
  roof: 'gable' | 'flat' | 'step';
  /** Storeys, fewest and most. */
  floors: readonly [number, number];
}

/** What a region builds along its roads (see `road-design.ts`, `RoadFeature`). */
export interface Built {
  /** Chance that a big hill on the way is tunnelled through rather than climbed. */
  tunnels?: number;
  /** Short tunnels through a rock spur, on average per road. */
  spurs?: number;
  /** Chance that a valley on the way has a river and a bridge at its bottom. */
  rivers?: number;
  /** Bridges over a canal or a river on the flat, on average per road. */
  bridges?: number;
  /** Share of the roads that pass under another road or a railway, and what it is. */
  overpasses?: number;
  overpass?: 'road' | 'viaduct';
  /** Share of the roads that cross over another road on a bridge. */
  flyovers?: number;
  /** Share of the villages with a gate in a wall at the road's way in. */
  gates?: number;
  /** Share of the roads with a stretch between two rows of trees, and the trees. */
  avenues?: number;
  avenue?: SpriteKind;
  town?: TownStyle;
}

/**
 * What the road goes through, under or over: a tunnel, a bridge over water, a bridge over
 * another road, a road or a railway over it, a village street, a gate in a town wall, an
 * avenue of trees. `from` and `to` are shares of the road (from its `from` end); a thing
 * that spans the road (an overpass, a gate) has `to` equal to `from`.
 */
export type FeatureKind =
  'tunnel' | 'bridge' | 'flyover' | 'overpass' | 'viaduct' | 'gate' | 'town' | 'avenue';

export interface RoadFeature {
  kind: FeatureKind;
  from: number;
  to: number;
}

/** The colours of the region's poster on the start screen. */
export interface Poster {
  sky: readonly [top: string, horizon: string];
  hills: string;
  ground: string;
  water?: string;
}

export interface Region {
  id: RegionId;
  nameKey: string;
  descriptionKey: string;
  difficulty: 1 | 2 | 3;
  /** A dream rather than a country: underwater, above the clouds... */
  fantastic?: boolean;
  look: Look;
  poster: Poster;
  /** Tunnels, bridges, villages... (none: open country all the way). */
  built?: Built;
  /** Elevations where the ground turns to bare rock and to snow (Infinity: never). */
  rockLine: number;
  snowLine: number;
  road: RoadStyle;
  scenery: readonly RegionScenery[];
  landmarks: readonly RegionLandmark[];
  /** Nods for the attentive rider, now and then by the road. */
  eggs: readonly { kind: SpriteKind; lateral: number; where?: 'sea' | 'beach' }[];
  events: readonly EventKind[];
}

/** A place where roads meet: a village, a pass, a harbour. */
export interface WorldNode {
  id: string;
  /** East and north, metres; elevation of the road there, metres. */
  x: number;
  y: number;
  z: number;
  region: RegionId;
  /** A proper name, the same in every language, written on the signposts. */
  name: string;
}

export interface WorldRoad {
  id: string;
  from: string;
  to: string;
  /** Extra hills on this road, metres (default: the regions' own). */
  relief?: number;
  /** Fewer or more bends than the region's (multiplier, default 1). */
  bends?: number;
  /** A road that looks for its way (switchbacks) even on gentle ground. */
  hairpins?: boolean;
  /** The famous climb the road ends with, its top at `to` (monument-climbs.ts). */
  climb?: MonumentClimbId;
}

export interface World {
  nodes: readonly WorldNode[];
  roads: readonly WorldRoad[];
}
