/**
 * The colours of each route's country and of each time of day. A look only names colours
 * and a few switches (is there water, do fields have furrows): the renderer paints them.
 */
import type { Ambiance } from '../maps/ambiance';
import type { MapId } from '../maps/map-types';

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
  /** Water beside the road: from `from` metres out to `to` (null: to the horizon). */
  water?: { side: -1 | 1; from: number; to: number | null; color: string; shore: string };
  /** Ploughed fields with furrows, a fence and telegraph poles along the open stretches. */
  furrows: boolean;
  fence: boolean;
  poles: boolean;
}

const MEADOW = ['#a9cf8f', '#9cc487', '#b7d6a0', '#c3c9b6'];
const ROCK = ['#bdb9ae', '#aeb0a8', '#c7c2b4'];
const SNOW = ['#f1f4f6', '#e4eaee', '#f7f8f8'];
const ROAD = '#efe6d3';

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
  furrows: true,
  fence: true,
  poles: true,
};

export const LOOKS: Record<MapId, Look> = {
  polder: {
    ...BASE,
    open: ['#a9d27f', '#e58a8a', '#b7dc8c', '#f0d36a', '#9fcf86', '#e9a7c0', '#c6e09a'],
    hills: { far: '#c9dbe6', mid: '#b9d3bd', near: '#bcd9a0', height: 0.12, snow: false },
    water: { side: -1, from: 9, to: 22, color: '#8fc3dc', shore: '#9cc487' },
    furrows: true,
    fence: false,
  },
  alpine: {
    ...BASE,
    open: ['#a9d48c', '#b9dc98', '#9ccb85', '#c9e0a6'],
    slopes: ['#9fcb88', '#8fbf7c', '#b0d49a', '#a7b9a0'],
    haze: '#dfe8ea',
    hills: { far: '#b7c6da', mid: '#9fb4c4', near: '#a9c8a2', height: 1, snow: true },
    furrows: false,
    poles: false,
  },
  riviera: {
    ...BASE,
    open: ['#cfd38a', '#e3cf8f', '#b9c97f', '#d8c7a0'],
    slopes: ['#b9c183', '#c9c48f', '#a8b877', '#d2c6a2'],
    verge: '#c3c37f',
    road: '#f1e7d2',
    haze: '#dfe9ea',
    hills: { far: '#bfd0e0', mid: '#b3c2b0', near: '#c9cf9f', height: 0.45, snow: false },
    water: { side: 1, from: 13, to: null, color: '#6fb6d6', shore: '#ecdcae' },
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
  },
  fjord: {
    ...BASE,
    open: ['#9fca8f', '#b0d39a', '#8fbf86', '#bdd6a8'],
    slopes: ['#8fbb85', '#9fc692', '#7fae7a', '#a9b9a6'],
    rock: ['#a9aeb0', '#9aa2a6', '#b7bab8'],
    haze: '#d8e3e8',
    hills: { far: '#a9b8cc', mid: '#8fa3b6', near: '#9dbd9e', height: 0.95, snow: true },
    water: { side: -1, from: 12, to: null, color: '#5f9fc0', shore: '#b9c0b4' },
    furrows: false,
    poles: false,
  },
  toscana: {
    ...BASE,
    open: ['#e6cf7f', '#d8c36f', '#c3c77a', '#ecd99a', '#b9bf73', '#dcb77a'],
    slopes: ['#cfc57c', '#bfc072', '#dccb8a', '#a9b56c'],
    verge: '#bcbf74',
    road: '#f3e6cc',
    haze: '#e8e4d0',
    hills: { far: '#c3cbd6', mid: '#b3b99a', near: '#cfc98c', height: 0.35, snow: false },
    fence: false,
  },
  mesa: {
    ...BASE,
    open: ['#e3b98a', '#dca97a', '#e9c69a', '#d39a6c'],
    slopes: ['#d9a57a', '#cf966a', '#e0b48a', '#c98a62'],
    rock: ['#c98a62', '#bd7c56', '#d49a70'],
    verge: '#d8b384',
    road: '#f0dcc0',
    haze: '#ecdccc',
    hills: { far: '#d9b9a6', mid: '#cf9a7c', near: '#d9a67c', height: 0.55, snow: false },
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
  /** The glow around the sun, CSS colour with alpha. */
  glow: string;
  clouds: number;
}

export const LIGHTS: Record<Ambiance, Light> = {
  day: {
    sky: ['#9fc8e2', '#c6dfea', '#eef2e6'],
    sun: { x: 0.7, y: 0.22 },
    glow: 'rgba(252,222,150,0.5)',
    clouds: 3,
  },
  morning: {
    sky: ['#a9cfe6', '#dfe6e2', '#fbe6cf'],
    sun: { x: 0.24, y: 0.3 },
    glow: 'rgba(255,214,170,0.6)',
    clouds: 2,
  },
  golden: {
    sky: ['#8fb0d6', '#f0d3a6', '#fbc98a'],
    sun: { x: 0.78, y: 0.32 },
    glow: 'rgba(255,176,90,0.6)',
    clouds: 2,
  },
  overcast: {
    sky: ['#b3bcc4', '#c9d0d4', '#e0e3e0'],
    sun: null,
    glow: 'rgba(255,255,255,0)',
    clouds: 5,
  },
  dusk: {
    sky: ['#5f6a9c', '#c99ab0', '#f6b890'],
    sun: { x: 0.8, y: 0.37 },
    glow: 'rgba(255,150,100,0.55)',
    clouds: 3,
  },
};
