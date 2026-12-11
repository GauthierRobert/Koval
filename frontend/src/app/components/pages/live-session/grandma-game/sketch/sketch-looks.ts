/**
 * The colours of each route's country and of each time of day. A look only names colours
 * and a few switches (is there water, do fields have furrows): the renderer paints them.
 */
import type { Ambiance } from '../maps/ambiance';
import type { MapId } from '../maps/map-types';

/**
 * Silhouettes on the nearest panorama hills: windmills over the polder, cypress lines and a
 * hill town in Tuscany, dark forests in the mountains, flat-topped buttes in the desert.
 */
export type Skyline = 'windmills' | 'cypresses' | 'forest' | 'pines' | 'villages' | 'buttes';

export interface Look {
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
  /** Ploughed fields with furrows, a fence and telegraph poles along the open stretches. */
  furrows: boolean;
  fence: boolean;
  poles: boolean;
}

const MEADOW = ['#a9cf8f', '#9cc487', '#b7d6a0', '#bcc9a6'];
const ROCK = ['#bdb9ae', '#aeb0a8', '#c7c2b4'];
const SNOW = ['#f1f4f6', '#e4eaee', '#f7f8f8'];
const ROAD = '#ece2cd';

const BASE: Look = {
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
};

export const LOOKS: Record<MapId, Look> = {
  polder: {
    ...BASE,
    open: ['#a9d27f', '#b7dc8c', '#9fcf86', '#c6e09a', '#e2d58e'],
    hills: { far: '#c9dbe6', mid: '#b9d3bd', near: '#bcd9a0', height: 0.12, snow: false },
    skyline: 'windmills',
    water: { side: -1, from: 9, to: 22, color: '#8fc3dc', shore: '#9cc487' },
    // The bulb fields: long stripes of red, yellow, pink and orange.
    rows: { share: 0.6, colors: ['#e2574a', '#f2c94c', '#ec9fbe', '#f08a3c', '#f7f1e3'] },
    hedge: '#7db3cb',
    ditches: true,
    furrows: false,
    fence: false,
  },
  alpine: {
    ...BASE,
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
    open: ['#e6cf7f', '#d8c36f', '#c3c77a', '#ecd99a', '#b9bf73', '#dcb77a'],
    slopes: ['#cfc57c', '#bfc072', '#dccb8a', '#a9b56c'],
    verge: '#bcbf74',
    road: '#f1e3c6',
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
    open: ['#e3b98a', '#dca97a', '#e9c69a', '#d39a6c'],
    slopes: ['#d9a57a', '#cf966a', '#e0b48a', '#c98a62'],
    rock: ['#c98a62', '#bd7c56', '#d49a70'],
    verge: '#d8b384',
    road: '#eed8bb',
    haze: '#ecdccc',
    hills: { far: '#d9b9a6', mid: '#cf9a7c', near: '#d9a67c', height: 0.55, snow: false },
    skyline: 'buttes',
    hedge: null,
    furrows: false,
    fence: false,
    poles: false,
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
