/**
 * The colours of each route's country and of each time of day. A look only names colours
 * and a few switches (is there water, do fields have furrows): the renderer paints them.
 */
import type { Ambiance } from '../maps/ambiance';
import type { RegionId } from '../maps/world/world-types';
import type { Landmark } from './sketch-landmarks';

/**
 * Silhouettes on the nearest panorama hills: windmills over the polder, cypress lines and a
 * hill town in Tuscany, dark forests in the mountains, flat-topped buttes in the desert,
 * giant trees over the jungle, ice spires over the glacier.
 */
export type Skyline =
  | 'windmills'
  | 'cypresses'
  | 'forest'
  | 'pines'
  | 'villages'
  | 'buttes'
  | 'jungle'
  | 'seracs'
  | 'none';

/** What floats in the air (or the water) of a region, drawn over the whole picture. */
export type Particle = 'bubbles' | 'snow' | 'sparkles' | 'leaves' | 'petals' | 'embers';

/**
 * What the road is made of: tarmac (worn lanes, sandy shoulders, inked edges), a track of
 * earth or gravel (two ruts, a crown of grass, soft edges), packed snow (two blue ruts, soft
 * edges) or concrete slabs (a joint across the road every few metres).
 */
export type Surface = 'paved' | 'track' | 'snow' | 'slabs';

/**
 * The paint on the road: the centre line (dashes, a double solid line, or none: a lane too
 * narrow for one) and its colour; `edges`, a solid line of that colour along both edges.
 */
export interface Markings {
  centre: 'dashes' | 'double' | 'none';
  paint: string;
  edges?: boolean;
}

/**
 * What lines the right verge: a wooden fence on the open stretches, a low wall of dry
 * stones, snow poles on both sides (a red tip on each), a steel crash barrier.
 */
export type Roadside = 'fence' | 'wall' | 'snowpoles' | 'barrier';

/** What the verges sprout: grass ticks, tall grass, pebbles, or nothing. */
export type Tufts = 'grass' | 'tall' | 'stones' | 'none';

/** The birds of a region: a flock flapping by, or big birds wheeling high on still wings. */
export type Birds = 'flock' | 'soaring' | 'none';

export interface Look {
  /** Names the look for the caches: equal keys, equal colours. */
  key: string;
  /** For the country between two regions: the nearer one, whose sky and hills it keeps. */
  land?: Look;
  /** Field colours on open ground, on hillsides, on bare rock and on snow. */
  open: string[];
  slopes: string[];
  rock: string[];
  snow: string[];
  verge: string;
  road: string;
  cobble: string;
  /** What every colour fades to with distance. */
  haze: string;
  /** The ranges on the horizon, far to near, and how tall they stand (0 flat to 1 alpine). */
  hills: { far: string; mid: string; near: string; height: number; snow: boolean };
  /** What stands on the nearest hills of the panorama, small against the sky. */
  skyline: Skyline;
  /** Water beside the road: from `from` metres out to `to` (null: to the horizon). */
  water?: { side: -1 | 1; from: number; to: number | null; color: string; shore: string };
  /**
   * Fields planted in rows running away from the road's side (tulip bulbs, vines, lavender):
   * the share of open fields that have them, and the colours of the rows. The rows alternate
   * with the field's own colour.
   */
  rows?: { share: number; colors: string[] };
  /** Hedges between the fields, a darker green. Null: open country. */
  hedge: string | null;
  /** The fields are parted by ditches of water (in `hedge`'s colour), not by bushes. */
  ditches?: boolean;
  /** A gutter of water runs along the road beyond its shoulder (a concrete channel). */
  gutter?: boolean;
  /** Ploughed fields with furrows, a fence and telegraph poles along the open stretches. */
  furrows: boolean;
  fence: boolean;
  poles: boolean;
  /** A sky of the region's own (under the sea, above the clouds), laid over the hour's by `amount`. */
  sky?: { colors: [string, string, string]; amount: number };
  /** No air: neither clouds nor birds, and a sky with no wash of cloud in it (the Moon). */
  airless?: boolean;
  /** Under the sea: the land is rippled sand and sea grass, not a meadow. */
  seabed?: boolean;
  /** A desert: the land is wind-rippled sand, not a meadow. */
  sand?: boolean;
  /** A volcano: the land is cooled lava and ash, not a meadow, and its water is molten lava. */
  lava?: boolean;
  /** How much the sun is hidden (0: not at all, 1: gone). */
  sunVeil?: number;
  /** Shafts of light from above (under the sea), 0 to 1. */
  rays?: number;
  /** What drifts in the air (or the water), and how thick, 0 to 1. */
  particles?: Partial<Record<Particle, number>>;
  /** Wild flowers dotted over the meadows of the full landscape (`Detail.rich`): their colours. */
  blooms?: string[];
  /**
   * How high the open country rolls beside the road, metres (see `sketch-land`): 0 for land
   * as flat as the polder. Hillsides and bare rock stand taller, in proportion.
   */
  rolling?: number;
  /**
   * The road's own character, so two countries differ by more than their colours (see
   * `Surface`, `Markings`, `Roadside`, `Tufts`). Unset: tarmac, white dashes, a wooden fence
   * where `fence` is on, grass ticks.
   */
  surface?: Surface;
  markings?: Markings;
  roadside?: Roadside;
  tufts?: Tufts;
  /** How cloudy the region is against the hour's clouds: 0 a bare sky, 2 twice as many. */
  cloudiness?: number;
  birds?: Birds;
  /** The country's great landmark on the horizon (see `sketch-landmarks`). */
  landmark?: Landmark;
}

/** White dashes on the middle of the road: the default paint. */
export const WHITE_DASHES: Markings = { centre: 'dashes', paint: '#fffdf6' };
const NO_LINES: Markings = { centre: 'none', paint: '#fffdf6' };
const WHITE_EDGES: Markings = { centre: 'none', paint: '#fffdf6', edges: true };

/** Daisies, buttercups and poppies. */
const BLOOMS = ['#fffaf0', '#f6d860', '#fffaf0', '#e8695e'];

const MEADOW = ['#a9cf8f', '#9cc487', '#b7d6a0', '#bcc9a6'];
const ROCK = ['#bdb9ae', '#aeb0a8', '#c7c2b4'];
const SNOW = ['#f1f4f6', '#e4eaee', '#f7f8f8'];
const ROAD = '#ece2cd';

const BASE: Look = {
  key: 'base',
  open: ['#b9d18a', '#e6d591', '#a8c98a', '#dccb9c', '#c6dc9a'],
  slopes: MEADOW,
  rock: ROCK,
  snow: SNOW,
  verge: '#a6c67c',
  road: ROAD,
  cobble: '#cfc8ba',
  haze: '#dde7da',
  hills: { far: '#bccddd', mid: '#abc4b4', near: '#c3d6a6', height: 0.5, snow: false },
  skyline: 'villages',
  hedge: '#7fa463',
  furrows: true,
  fence: true,
  poles: true,
  rolling: 5,
};

export const LOOKS: Record<RegionId, Look> = {
  polder: {
    ...BASE,
    key: 'polder',
    landmark: 'windmill',
    // A red-asphalt cycle path between the bulb fields, geese going over.
    road: '#d9a593',
    birds: 'flock',
    rolling: 0,
    blooms: BLOOMS,
    open: ['#a9d27f', '#b7dc8c', '#9fcf86', '#c6e09a', '#e2d58e'],
    hills: { far: '#c9dbe6', mid: '#b9d3bd', near: '#bcd9a0', height: 0.12, snow: false },
    skyline: 'windmills',
    water: { side: -1, from: 9, to: 22, color: '#8fc3dc', shore: '#9cc487' },
    // The bulb fields: long stripes of red, yellow, pink and orange.
    rows: { share: 0.6, colors: ['#e2574a', '#f2c94c', '#ec9fbe', '#f08a3c', '#f7f1e3'] },
    hedge: '#7db3cb',
    ditches: true,
    gutter: true,
    furrows: false,
    fence: false,
  },
  alpine: {
    ...BASE,
    key: 'alpine',
    landmark: 'horn',
    // Snow poles with red tips along the pass, an eagle wheeling, few clouds.
    roadside: 'snowpoles',
    birds: 'soaring',
    cloudiness: 0.7,
    rolling: 10,
    blooms: BLOOMS,
    open: ['#a9d48c', '#b9dc98', '#9ccb85', '#c9e0a6'],
    slopes: ['#9fcb88', '#8fbf7c', '#b0d49a', '#a7b9a0'],
    haze: '#dfe8ea',
    hills: { far: '#b7c6da', mid: '#9fb4c4', near: '#a9c8a2', height: 1, snow: true },
    skyline: 'pines',
    hedge: null,
    furrows: false,
    poles: false,
  },
  riviera: {
    ...BASE,
    key: 'riviera',
    landmark: 'lighthouse',
    // White edge lines and a crash barrier above the sea, a clear Mediterranean sky.
    markings: { ...WHITE_DASHES, edges: true },
    roadside: 'barrier',
    cloudiness: 0.4,
    rolling: 8,
    blooms: BLOOMS,
    open: ['#cfd38a', '#e3cf8f', '#b9c97f', '#d8c7a0'],
    slopes: ['#b9c183', '#c9c48f', '#a8b877', '#d2c6a2'],
    verge: '#c3c37f',
    road: '#efe4cd',
    haze: '#dfe9ea',
    hills: { far: '#bfd0e0', mid: '#b3c2b0', near: '#c9cf9f', height: 0.45, snow: false },
    skyline: 'villages',
    water: { side: 1, from: 13, to: null, color: '#6fb6d6', shore: '#ecdcae' },
    // Lavender and olive groves on the terraces.
    rows: { share: 0.3, colors: ['#9d8cc9', '#8a9a5b'] },
    hedge: null,
    furrows: false,
    fence: false,
  },
  ardennes: {
    ...BASE,
    key: 'ardennes',
    landmark: 'castle',
    cloudiness: 1.3,
    rolling: 12,
    blooms: BLOOMS,
    open: ['#9fc47d', '#b3cf86', '#8fb873', '#c9cf8f', '#a8c98a'],
    slopes: ['#86b06f', '#7aa568', '#94ba7a', '#a3b98a'],
    verge: '#93b871',
    haze: '#d6e2d6',
    hills: { far: '#b3c6d0', mid: '#93b09a', near: '#a3c08c', height: 0.4, snow: false },
    skyline: 'forest',
    hedge: '#6f9a58',
  },
  fjord: {
    ...BASE,
    key: 'fjord',
    landmark: 'waterfall',
    // Norway: a yellow centre line, white edges, snow poles.
    markings: { centre: 'dashes', paint: '#f2c94c', edges: true },
    roadside: 'snowpoles',
    birds: 'soaring',
    cloudiness: 1.3,
    rolling: 10,
    blooms: BLOOMS,
    open: ['#9fca8f', '#b0d39a', '#8fbf86', '#bdd6a8'],
    slopes: ['#8fbb85', '#9fc692', '#7fae7a', '#a9b9a6'],
    rock: ['#a9aeb0', '#9aa2a6', '#b7bab8'],
    haze: '#d8e3e8',
    hills: { far: '#a9b8cc', mid: '#8fa3b6', near: '#9dbd9e', height: 0.95, snow: true },
    skyline: 'pines',
    water: { side: -1, from: 12, to: null, color: '#5f9fc0', shore: '#b9c0b4' },
    hedge: null,
    furrows: false,
    poles: false,
  },
  toscana: {
    ...BASE,
    key: 'toscana',
    landmark: 'towers',
    // The strade bianche: white gravel between the vines and cypresses.
    road: '#f6f1e6',
    surface: 'track',
    markings: NO_LINES,
    cloudiness: 0.5,
    birds: 'soaring',
    rolling: 10,
    blooms: BLOOMS,
    open: ['#e6cf7f', '#d8c36f', '#c3c77a', '#ecd99a', '#b9bf73', '#dcb77a'],
    slopes: ['#cfc57c', '#bfc072', '#dccb8a', '#a9b56c'],
    verge: '#bcbf74',
    haze: '#e8e4d0',
    hills: { far: '#c3cbd6', mid: '#b3b99a', near: '#cfc98c', height: 0.35, snow: false },
    skyline: 'cypresses',
    // Vineyards: green rows on the golden hills.
    rows: { share: 0.35, colors: ['#8fa85c', '#9cb067'] },
    hedge: '#9aa766',
    fence: false,
  },
  mesa: {
    ...BASE,
    key: 'mesa',
    landmark: 'arch',
    // A desert highway: grey tarmac, a double yellow line, white edges; vultures circling.
    road: '#aaa29b',
    cobble: '#a39a92',
    markings: { centre: 'double', paint: '#f0c64a', edges: true },
    tufts: 'stones',
    birds: 'soaring',
    cloudiness: 0.3,
    rolling: 6,
    open: ['#e3b98a', '#dca97a', '#e9c69a', '#d39a6c'],
    slopes: ['#d9a57a', '#cf966a', '#e0b48a', '#c98a62'],
    rock: ['#c98a62', '#bd7c56', '#d49a70'],
    verge: '#d8b384',
    haze: '#ecdccc',
    hills: { far: '#d9b9a6', mid: '#cf9a7c', near: '#d9a67c', height: 0.55, snow: false },
    skyline: 'buttes',
    hedge: null,
    furrows: false,
    fence: false,
    poles: false,
  },
  jungle: {
    ...BASE,
    key: 'jungle',
    landmark: 'temple',
    // A red laterite track, tall grass, a heavy sky.
    road: '#dca27a',
    surface: 'track',
    markings: NO_LINES,
    tufts: 'tall',
    cloudiness: 1.6,
    rolling: 5,
    blooms: BLOOMS,
    open: ['#8fc074', '#7cb466', '#9ccb7c', '#6fa65d', '#a7c96f'],
    slopes: ['#74ab62', '#689f58', '#86b96c', '#5f9555'],
    rock: ['#8f9a7f', '#7f8d72', '#a2a88c'],
    verge: '#7fb262',
    cobble: '#c9b08f',
    haze: '#d3e6d0',
    hills: { far: '#a3c3b0', mid: '#79a97f', near: '#689f62', height: 0.62, snow: false },
    skyline: 'jungle',
    // A slow brown river along the road.
    water: { side: 1, from: 16, to: 46, color: '#9cb89a', shore: '#b9b27a' },
    hedge: null,
    furrows: false,
    fence: false,
    poles: false,
    particles: { leaves: 0.45 },
  },
  glacier: {
    ...BASE,
    key: 'glacier',
    landmark: 'icehorn',
    // Packed snow and snow poles.
    surface: 'snow',
    markings: NO_LINES,
    roadside: 'snowpoles',
    tufts: 'none',
    birds: 'none',
    cloudiness: 0.6,
    rolling: 8,
    open: ['#eef5f8', '#dcebf2', '#e6f1f6', '#cfe3ee'],
    slopes: ['#d6e8f1', '#c4dcea', '#e2eef4', '#bcd6e6'],
    rock: ['#a9b9c4', '#97a9b6', '#b9c6cf'],
    verge: '#e4eef3',
    road: '#dde9ef',
    cobble: '#c8d8e2',
    haze: '#d9e9f2',
    hills: { far: '#c9dbea', mid: '#a7c4da', near: '#d3e5f0', height: 1, snow: true },
    skyline: 'seracs',
    hedge: null,
    furrows: false,
    fence: false,
    poles: false,
    sky: { colors: ['#7fb3d9', '#bcd9ea', '#eaf4f8'], amount: 0.35 },
    particles: { snow: 0.3 },
  },
  icefield: {
    ...BASE,
    key: 'icefield',
    landmark: 'iceberg',
    surface: 'snow',
    markings: NO_LINES,
    roadside: 'snowpoles',
    tufts: 'none',
    cloudiness: 1.4,
    rolling: 5,
    open: ['#f4f8fa', '#e4eef3', '#eaf2f6', '#d8e7ef'],
    slopes: ['#e6eff4', '#d6e5ee', '#eef4f7'],
    rock: ['#b7c6d0', '#a9bac6', '#c7d3db'],
    verge: '#e9f1f4',
    road: '#cfe0ea',
    cobble: '#bfd2de',
    haze: '#e1edf3',
    hills: { far: '#d3e1ec', mid: '#c0d4e3', near: '#e6eff5', height: 0.22, snow: true },
    skyline: 'none',
    // The edge of the ice, and the open sea beyond it.
    water: { side: -1, from: 34, to: null, color: '#4f8fb3', shore: '#f1f6f8' },
    hedge: null,
    furrows: false,
    fence: false,
    poles: false,
    sky: { colors: ['#86b4dc', '#cfe2ef', '#f3f6f6'], amount: 0.3 },
    particles: { snow: 0.55 },
  },
  clouds: {
    ...BASE,
    key: 'clouds',
    landmark: 'skycastle',
    markings: NO_LINES,
    tufts: 'none',
    cloudiness: 1.6,
    rolling: 5,
    open: ['#fbf7fb', '#f3eef8', '#fdf3ec', '#eef2fb', '#f8f0f4'],
    slopes: ['#f6eef6', '#ebe6f4', '#fbefe6', '#f1ecf8'],
    rock: ['#e1dcef', '#d6d3ea', '#ebe4f2'],
    snow: ['#ffffff', '#f6f4fb', '#fbf8ff'],
    verge: '#f2eef8',
    // A road of packed cloud, pearly and warm, its ruts a soft lilac (no tarmac, no earth).
    surface: 'snow',
    road: '#fbefd2',
    cobble: '#f0dca0',
    haze: '#ebe7f6',
    hills: { far: '#e2dff2', mid: '#f1ebf6', near: '#ffffff', height: 0.55, snow: false },
    skyline: 'none',
    // Rainbow stripes on the cloud fields.
    rows: { share: 0.22, colors: ['#f4a5a5', '#f6d38a', '#a8dca0', '#9fc8f0', '#c7a8e6'] },
    hedge: null,
    furrows: false,
    fence: false,
    poles: false,
    sky: { colors: ['#4f7fd0', '#9fc2ee', '#fbe6f0'], amount: 0.55 },
    particles: { sparkles: 0.6 },
  },
  reef: {
    ...BASE,
    key: 'reef',
    landmark: 'wreck',
    seabed: true,
    surface: 'track',
    markings: NO_LINES,
    tufts: 'none',
    rolling: 7,
    open: ['#e6d7a8', '#dccb98', '#eadfb6', '#d2c290'],
    slopes: ['#c9b98f', '#b9ad8c', '#d8c9a0', '#c2b487'],
    rock: ['#8fa3a6', '#7d9598', '#9db0ae'],
    verge: '#cdbf8f',
    road: '#efe4c4',
    cobble: '#dcd0b0',
    // Everything far melts into blue-green water.
    haze: '#6fb0bf',
    hills: { far: '#5f9bb0', mid: '#4f8b9e', near: '#6fa3a0', height: 0.6, snow: false },
    skyline: 'none',
    // Sea grass in rows on the sand.
    rows: { share: 0.2, colors: ['#7fa86a', '#93b475'] },
    hedge: null,
    furrows: false,
    fence: false,
    poles: false,
    sky: { colors: ['#3f8fb5', '#5fb0c8', '#8fd0d6'], amount: 0.88 },
    sunVeil: 0.85,
    rays: 0.7,
    particles: { bubbles: 0.7 },
  },
  // The Flemish Ardennes: small fields, hedges and brick villages under a wide sky.
  flanders: {
    ...BASE,
    key: 'flanders',
    landmark: 'belfry',
    // The concrete roads of the Flemish hills: slabs, no paint, a grey wide sky.
    road: '#e3e1da',
    surface: 'slabs',
    markings: NO_LINES,
    cloudiness: 1.6,
    rolling: 7,
    blooms: BLOOMS,
    open: ['#a6cb80', '#bcd58a', '#96bf78', '#d6d28e', '#b0cf8c', '#c9b98a'],
    slopes: ['#8fb873', '#84ad6b', '#9cc07e', '#a9bd8c'],
    verge: '#9abe75',
    cobble: '#c2bcae',
    haze: '#d8e3da',
    hills: { far: '#bccbd6', mid: '#a3bda3', near: '#b0cc92', height: 0.26, snow: false },
    skyline: 'villages',
    hedge: '#6f9e5a',
  },
  // The Hell of the North: beet and wheat to the horizon, slag heaps far away, a grey light.
  nord: {
    ...BASE,
    key: 'nord',
    landmark: 'headframe',
    // A farm track between the cobbled sectors, grass down its middle.
    surface: 'track',
    markings: NO_LINES,
    cloudiness: 1.7,
    rolling: 3.5,
    open: ['#b9c78a', '#cdbf86', '#a9bd82', '#b59f78', '#d8cc98', '#9fb47c'],
    slopes: ['#a3b67f', '#b3ad7e', '#98ab78'],
    verge: '#a9b780',
    road: '#e6dcc8',
    cobble: '#b9b2a4',
    haze: '#d9dfdc',
    hills: { far: '#c6d0d8', mid: '#b3c2bb', near: '#b9c79f', height: 0.1, snow: false },
    skyline: 'none',
    hedge: null,
    fence: false,
  },
  // Lake Como: terraces of olive and cypress above deep blue water, mountains behind.
  lario: {
    ...BASE,
    key: 'lario',
    landmark: 'campanile',
    // Lakeside road under a stone parapet, white edges.
    markings: { ...WHITE_DASHES, edges: true },
    roadside: 'wall',
    cloudiness: 0.8,
    rolling: 10,
    blooms: BLOOMS,
    open: ['#b3cf86', '#c6d38c', '#a3c47c', '#d6cf96'],
    slopes: ['#9cc081', '#8fb476', '#aacb90', '#b3bb96'],
    rock: ['#b9b6ac', '#a9aaa4', '#c5c0b3'],
    verge: '#a9c47c',
    road: '#efe4cd',
    haze: '#dbe6ea',
    hills: { far: '#aebfd6', mid: '#93aabf', near: '#a3c29c', height: 0.85, snow: true },
    skyline: 'villages',
    water: { side: 1, from: 14, to: 420, color: '#4f8fc0', shore: '#c9cdb0' },
    rows: { share: 0.2, colors: ['#8a9a5b', '#9cab68'] },
    hedge: null,
    furrows: false,
    fence: false,
    poles: false,
  },
  // The Highlands: heather and bracken on bare hills, a loch below the road.
  highlands: {
    ...BASE,
    key: 'highlands',
    landmark: 'ruin',
    // A single-track road, no paint, a dry-stone wall, low clouds, a buzzard.
    markings: NO_LINES,
    roadside: 'wall',
    birds: 'soaring',
    cloudiness: 2,
    rolling: 10,
    blooms: BLOOMS,
    open: ['#9db57a', '#b29bb8', '#a9b06f', '#8fae78', '#c0a2bd', '#b9a86a'],
    slopes: ['#8fa772', '#a58fae', '#9a9e68', '#7f9c70'],
    rock: ['#a3a5a3', '#93979a', '#b3b3ae'],
    verge: '#96ad72',
    road: '#e3dccb',
    haze: '#d3dde0',
    hills: { far: '#a9b5c6', mid: '#93a3a6', near: '#9cae88', height: 0.72, snow: false },
    skyline: 'none',
    water: { side: 1, from: 18, to: 170, color: '#5f87a8', shore: '#a9ad92' },
    hedge: null,
    furrows: false,
    fence: true,
    poles: false,
  },
  // Japan in spring: tea terraces and rice fields, blossom drifting across the road.
  sakura: {
    ...BASE,
    key: 'sakura',
    landmark: 'pagoda',
    // A narrow Japanese road: white edge lines, no centre line.
    markings: WHITE_EDGES,
    cloudiness: 0.8,
    rolling: 7,
    blooms: ['#fffaf0', '#f7c6d4', '#f29bb5'],
    // (the paddies' water carried along the road in a concrete gutter)
    gutter: true,
    open: ['#a9d08c', '#bcd996', '#9cc884', '#f0d3dc', '#c9dfa3'],
    slopes: ['#94c082', '#86b578', '#a3ca90', '#e6c3cf'],
    verge: '#a3c882',
    road: '#eee4d2',
    haze: '#e3e8e6',
    hills: { far: '#b9c6de', mid: '#a3bcc0', near: '#a9cba0', height: 0.8, snow: true },
    skyline: 'pines',
    // Tea bushes in tight green rows.
    rows: { share: 0.4, colors: ['#6f9f5a', '#84b06a'] },
    hedge: null,
    furrows: false,
    fence: false,
    poles: false,
    particles: { petals: 0.6 },
  },
  // The savanna: tall golden grass under a huge sky.
  savanna: {
    ...BASE,
    key: 'savanna',
    landmark: 'massif',
    // A red earth track with grass down its middle, tall grass, vultures, a huge clear sky.
    road: '#e0ac7c',
    cobble: '#d3a27a',
    surface: 'track',
    markings: NO_LINES,
    tufts: 'tall',
    birds: 'soaring',
    cloudiness: 0.5,
    rolling: 3.5,
    open: ['#e0c878', '#d4b866', '#c9c070', '#e6d48a', '#d9bd6f'],
    slopes: ['#d1b869', '#c4ab5e', '#bdb46a', '#d8c47c'],
    rock: ['#b79a78', '#a98b6b', '#c4a886'],
    verge: '#cdbb6e',
    haze: '#ece0c4',
    hills: { far: '#cbc6c8', mid: '#c4b796', near: '#d3c07c', height: 0.3, snow: false },
    skyline: 'none',
    hedge: null,
    furrows: false,
    fence: false,
    poles: false,
  },
  // The Sahara: dunes of pale sand, and the horizon are more dunes.
  dunes: {
    ...BASE,
    key: 'dunes',
    sand: true,
    landmark: 'pyramids',
    // A sand track, no clouds, no birds.
    surface: 'track',
    markings: NO_LINES,
    tufts: 'stones',
    birds: 'none',
    cloudiness: 0,
    rolling: 9,
    open: ['#ecd09a', '#e6c488', '#f0d8a8', '#dfba7c'],
    slopes: ['#e3c088', '#d9b47a', '#ebcc9a', '#d3aa70'],
    rock: ['#cfa678', '#c39a6c', '#d9b488'],
    verge: '#e6c890',
    road: '#f3e6cc',
    cobble: '#dcc8a3',
    haze: '#f1e3c9',
    hills: { far: '#e6d3b6', mid: '#e0c08e', near: '#e9c98f', height: 0.42, snow: false },
    skyline: 'none',
    hedge: null,
    furrows: false,
    fence: false,
    poles: false,
  },
  // The volcano: black ground, a pale road of ash, a river of lava and a red sky.
  volcano: {
    ...BASE,
    key: 'volcano',
    landmark: 'cone',
    // Black tarmac over the lava fields, white dashes.
    road: '#6c6461',
    cobble: '#5f5856',
    tufts: 'stones',
    birds: 'none',
    cloudiness: 0.6,
    rolling: 9,
    open: ['#7d7672', '#8a807a', '#6f6866', '#948579'],
    slopes: ['#6f6764', '#7a706b', '#625c5b', '#84766c'],
    rock: ['#5a5454', '#4f4a4b', '#665e5c'],
    verge: '#8a807a',
    haze: '#cfae9c',
    hills: { far: '#b08a86', mid: '#8f6660', near: '#6f5552', height: 0.9, snow: false },
    skyline: 'none',
    // Lava flowing along the road, a few metres below it.
    water: { side: -1, from: 15, to: 44, color: '#f08a3c', shore: '#4f4747' },
    lava: true,
    hedge: null,
    furrows: false,
    fence: false,
    poles: false,
    sky: { colors: ['#7a5266', '#d38f72', '#f6c690'], amount: 0.85 },
    sunVeil: 0.5,
    particles: { embers: 0.6 },
  },
  // The Moon: grey dust, a black sky full of stars.
  moon: {
    ...BASE,
    key: 'moon',
    landmark: 'earth',
    // The tracks of a rover in the dust.
    surface: 'track',
    markings: NO_LINES,
    tufts: 'stones',
    birds: 'none',
    rolling: 7,
    open: ['#c9c9cf', '#bcbcc4', '#d4d4d8', '#b3b3bd'],
    slopes: ['#b9b9c2', '#adadb8', '#c4c4cb', '#a5a5b0'],
    rock: ['#9a9aa6', '#8e8e9b', '#a9a9b3'],
    snow: ['#e3e3e8', '#d8d8de', '#ececf0'],
    verge: '#c1c1c9',
    road: '#ecebe4',
    cobble: '#d0d0d4',
    haze: '#8f90a6',
    hills: { far: '#777a94', mid: '#9092a6', near: '#b3b4c0', height: 0.5, snow: false },
    skyline: 'none',
    hedge: null,
    furrows: false,
    fence: false,
    poles: false,
    // The black of space down to the horizon, the sun bare in it.
    sky: { colors: ['#06071a', '#0d1030', '#1f2552'], amount: 0.96 },
    airless: true,
    particles: { sparkles: 0.9 },
  },
};

/** The sky and the light of a time of day. */
export interface Light {
  /** Sky wash from the top of the screen to the horizon. */
  sky: [string, string, string];
  /** The sun's place on screen (shares of width and height); null hides it. */
  sun: { x: number; y: number } | null;
  /** The sun's own colour: yellow at noon, orange low in the sky. */
  sunColor: string;
  /** The glow around the sun, CSS colour with alpha. */
  glow: string;
  clouds: number;
  /** The light every colour of the land is washed toward, and how far (0: none). */
  tint: string;
  tintAmount: number;
  /** Clouds lit from below at dawn and dusk, from above by day. */
  cloudTint: string;
  /** The hour's colour laid over the whole picture like tinted paper (multiplied); none by day. */
  paper?: string;
  /** The lamps are lit: windows glow warm in the houses (see `sketch-seasons`' `bakeColour`). */
  lamps?: boolean;
}

export const LIGHTS: Record<Ambiance, Light> = {
  day: {
    sky: ['#8fbfe0', '#c3dcea', '#eef1e4'],
    sun: { x: 0.7, y: 0.2 },
    sunColor: '#f7cc55',
    glow: 'rgba(252,226,160,0.45)',
    clouds: 3,
    tint: '#fff6dc',
    tintAmount: 0.04,
    cloudTint: '#f6f1e6',
  },
  morning: {
    sky: ['#9fc8e4', '#dde6e4', '#fbe3cc'],
    sun: { x: 0.24, y: 0.3 },
    sunColor: '#f9c97a',
    glow: 'rgba(255,214,170,0.6)',
    clouds: 2,
    tint: '#ffd8b4',
    tintAmount: 0.12,
    cloudTint: '#fbe9dc',
    paper: 'rgba(255,236,214,0.16)',
  },
  golden: {
    sky: ['#7fa3d0', '#eecfa3', '#fbc386'],
    sun: { x: 0.78, y: 0.32 },
    sunColor: '#fbb24f',
    glow: 'rgba(255,170,80,0.62)',
    clouds: 2,
    tint: '#ffad5c',
    tintAmount: 0.2,
    cloudTint: '#fcdcb6',
    paper: 'rgba(255,214,150,0.22)',
  },
  overcast: {
    sky: ['#aab4bd', '#c6cdd2', '#dfe2de'],
    sun: null,
    sunColor: '#f6f1e6',
    glow: 'rgba(255,255,255,0)',
    clouds: 6,
    tint: '#a9b3b8',
    tintAmount: 0.2,
    cloudTint: '#e6e8e6',
    paper: 'rgba(188,196,208,0.3)',
  },
  dusk: {
    sky: ['#56608f', '#c493ad', '#f6b48a'],
    sun: { x: 0.8, y: 0.37 },
    sunColor: '#f7894f',
    glow: 'rgba(255,140,95,0.6)',
    clouds: 3,
    tint: '#8c6b9c',
    tintAmount: 0.26,
    cloudTint: '#f2c1b4',
    paper: 'rgba(214,150,190,0.3)',
    lamps: true,
  },
};

/** `color` as this light shows it (a `#rrggbb` colour). */
export function lit(color: string, light: Light): string {
  if (light.tintAmount <= 0 || !color.startsWith('#') || color.length !== 7) return color;
  const n = Number.parseInt(color.slice(1), 16);
  const t = Number.parseInt(light.tint.slice(1), 16);
  const k = light.tintAmount;
  const c = (shift: number) => {
    const a = (n >> shift) & 255;
    const b = (t >> shift) & 255;
    // Half a multiply (the light colours the shade), half a mix (and veils the bright).
    const v = a + ((a * b) / 255 - a) * k + (b - a) * k * 0.5;
    return Math.max(0, Math.min(255, Math.round(v)));
  };
  return `#${((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, '0')}`;
}

/** A `#rrggbb` colour `t` of the way from `a` to `b`. */
export function mixColor(a: string, b: string, t: number): string {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const x = Number.parseInt(a.slice(1), 16);
  const y = Number.parseInt(b.slice(1), 16);
  const c = (shift: number) => {
    const from = (x >> shift) & 255;
    return Math.round(from + (((y >> shift) & 255) - from) * t);
  };
  return `#${((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, '0')}`;
}

/**
 * Where what cannot blend passes from one country to the next, as a share of the way between
 * them (see `blendLook`). All taken at the middle, a road changed its surface, its paint, its
 * fence, its canal, its crops and its birds on one line, seen coming from a kilometre away.
 * Spread out, the new country shows from far to near, as it does to a traveller: birds in
 * the sky first, then the crops, the hedges and the water out in the fields, the sky and the
 * hills halfway, the roadside, and last the road under the wheels. The shares are a tenth
 * apart, more than a colour step (`sketch-route`), so each change has a stretch of its own.
 */
export const HANDOVER = {
  birds: 0.2,
  fields: 0.3,
  hedges: 0.4,
  land: 0.5,
  roadside: 0.6,
  road: 0.7,
} as const;

/**
 * The country between two looks, `t` of the way from `a` to `b`: every colour and amount
 * blends, and what cannot blend (is there water, which surface, which skyline) is taken
 * from `b` once `t` passes its share in `HANDOVER`. The road from one region to the next is
 * coloured with a string of these, so a country never starts at a line.
 */
export function blendLook(a: Look, b: Look, t: number): Look {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const by = (share: number) => (t < share ? a : b);
  const near = by(HANDOVER.land);
  const fields = by(HANDOVER.fields);
  const hedges = by(HANDOVER.hedges);
  const roadside = by(HANDOVER.roadside);
  const road = by(HANDOVER.road);
  const m = (x: string, y: string) => mixColor(x, y, t);
  const list = (x: string[], y: string[]) =>
    Array.from({ length: Math.max(x.length, y.length) }, (_, i) =>
      m(x[i % x.length], y[i % y.length]),
    );
  const water =
    a.water && b.water && a.water.side === b.water.side
      ? {
          side: a.water.side,
          from: a.water.from + (b.water.from - a.water.from) * t,
          to:
            a.water.to === null || b.water.to === null
              ? hedges.water!.to
              : a.water.to + (b.water.to - a.water.to) * t,
          color: m(a.water.color, b.water.color),
          shore: m(a.water.shore, b.water.shore),
        }
      : hedges.water;
  const skyOf = (l: Look) => l.sky ?? { colors: b.sky?.colors ?? a.sky!.colors, amount: 0 };
  const sky =
    a.sky || b.sky
      ? {
          colors: [0, 1, 2].map((i) => m(skyOf(a).colors[i], skyOf(b).colors[i])) as [
            string,
            string,
            string,
          ],
          amount: skyOf(a).amount + (skyOf(b).amount - skyOf(a).amount) * t,
        }
      : undefined;
  const particles: Look['particles'] = {};
  for (const kind of new Set([
    ...Object.keys(a.particles ?? {}),
    ...Object.keys(b.particles ?? {}),
  ]) as Set<Particle>)
    particles[kind] = (a.particles?.[kind] ?? 0) * (1 - t) + (b.particles?.[kind] ?? 0) * t;
  const num = (x = 0, y = 0) => x + (y - x) * t;
  return {
    ...near,
    key: `${a.key}>${b.key}@${Math.round(t * 100)}`,
    land: near.land ?? near,
    open: list(a.open, b.open),
    slopes: list(a.slopes, b.slopes),
    rock: list(a.rock, b.rock),
    snow: list(a.snow, b.snow),
    verge: m(a.verge, b.verge),
    road: m(a.road, b.road),
    cobble: m(a.cobble, b.cobble),
    haze: m(a.haze, b.haze),
    hills: {
      far: m(a.hills.far, b.hills.far),
      mid: m(a.hills.mid, b.hills.mid),
      near: m(a.hills.near, b.hills.near),
      height: num(a.hills.height, b.hills.height),
      snow: near.hills.snow,
    },
    water,
    rows:
      a.rows && b.rows
        ? { share: num(a.rows.share, b.rows.share), colors: fields.rows!.colors }
        : fields.rows,
    blooms: fields.blooms,
    hedge: a.hedge && b.hedge ? m(a.hedge, b.hedge) : hedges.hedge,
    ditches: hedges.ditches,
    gutter: roadside.gutter,
    furrows: hedges.furrows,
    poles: hedges.poles,
    fence: roadside.fence,
    roadside: roadside.roadside,
    tufts: roadside.tufts,
    surface: road.surface,
    markings: road.markings,
    birds: by(HANDOVER.birds).birds,
    rolling: num(a.rolling, b.rolling),
    sky,
    sunVeil: num(a.sunVeil, b.sunVeil),
    rays: num(a.rays, b.rays),
    cloudiness: num(a.cloudiness ?? 1, b.cloudiness ?? 1),
    particles,
  };
}
