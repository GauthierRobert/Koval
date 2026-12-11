import { PlanPoint } from '../engine/route-track';
import { RouteMap } from './map-types';

/** Fjord, Tuscany and the desert mesas: same building blocks as the first routes. */

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** A closed lane drawn around the origin: `radius(angle)` in metres, flattened north-south. */
function loopPlan(points: number, radius: (a: number) => number, flatten: number): PlanPoint[] {
  const plan: PlanPoint[] = [];
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2;
    const r = radius(a);
    plan.push([Math.round(r * Math.cos(a)), Math.round(r * Math.sin(a) * flatten)]);
  }
  return plan;
}

// ── Fjord: a shore road around a sea arm, under snowy tops ────────────────────────────
const FJORD_A = 1700;
const FJORD_B = 620;
/** 1 on the shore road, 0 in the middle of the water. */
const fjordShore = (x: number, y: number) => Math.hypot(x / FJORD_A, y / FJORD_B);

function fjordPlan(): PlanPoint[] {
  const plan: PlanPoint[] = [];
  const n = 56;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + 0.035 * Math.sin(5 * a) + 0.02 * Math.cos(9 * a + 0.5);
    plan.push([Math.round(FJORD_A * k * Math.cos(a)), Math.round(FJORD_B * k * Math.sin(a))]);
  }
  return plan;
}

export const FJORD: RouteMap = {
  id: 'fjord',
  nameKey: 'GRANDMA_GAME.MAP_FJORD_NAME',
  descriptionKey: 'GRANDMA_GAME.MAP_FJORD_DESC',
  difficulty: 2,
  loop: true,
  plan: fjordPlan(),
  elevation: [
    [0, 12],
    [0.06, 20],
    [0.1, 14],
    [0.18, 40],
    [0.22, 36],
    [0.3, 58],
    [0.34, 52],
    [0.42, 22],
    [0.46, 28],
    [0.5, 10],
    [0.56, 18],
    [0.62, 9],
    [0.7, 44],
    [0.74, 38],
    [0.8, 54],
    [0.86, 30],
    [0.9, 36],
    [0.96, 10],
    [1, 12],
  ],
  theme: {
    skyTop: 0x4a86c8,
    skyHorizon: 0xdfeaf2,
    fog: 0xd5e2ec,
    fogNear: 220,
    fogFar: 2600,
    sun: 0xfff6e6,
    grass: 0x4a8a48,
    grassAlt: 0x6a9a58,
    dirt: 0x5f5444,
    rock: 0x7d7f86,
    snow: 0xfafcff,
    sand: 0x9a958a,
    rockLine: 150,
    snowLine: 330,
    horizon: { min: 350, max: 1100, color: 0x6f7888 },
    road: 0x44464e,
    roadEdge: 0x86868a,
    roadLine: 0xffffff,
    sandBand: 1.2,
    water: { level: 0, color: 0x1f5f86 },
    sunElevation: 24,
    sunAzimuth: 160,
    cloudCover: 0.4,
  },
  terrain: {
    nearWidth: 9,
    maxSlope: 0.5,
    farWidth: 75,
    near: () => -0.5,
    natural: (x, y, n) => {
      const f = fjordShore(x, y);
      // A gentle shore (the water is never far from the road), then the mountain sides.
      const tops = (60 + n(x / 600, y / 600) * 70) * smoothstep(1.06, 1.7, f);
      return Math.max(-30, (f - 0.9) * 130 + tops + smoothstep(1.25, 2.5, f) * 520);
    },
  },
  scenery: [
    { kind: 'pine', perKm: 34, lateral: [9, 130], scale: [0.8, 1.5] },
    { kind: 'rock', perKm: 12, lateral: [8, 100], scale: [0.6, 2.4] },
    { kind: 'cabin', perKm: 3, lateral: [18, 80] },
    { kind: 'bush', perKm: 8, lateral: [8, 70] },
    { kind: 'sheep', perKm: 4, lateral: [14, 70], side: 1 },
    { kind: 'fence', perKm: 4, lateral: [7, 8], side: -1 },
  ],
  landmarks: [
    { kind: 'lighthouse', at: 0.5, lateral: -32, scale: 1.1 },
    { kind: 'boat', at: 0.12, lateral: -240 },
    { kind: 'boat', at: 0.58, lateral: -200 },
    { kind: 'boat', at: 0.86, lateral: -280 },
    { kind: 'church', at: 0.25, lateral: 32 },
    { kind: 'bakery', at: 0.75, lateral: 22 },
    { kind: 'peak', at: 0.2, lateral: 1700, scale: 1.6 },
    { kind: 'peak', at: 0.7, lateral: 1900, scale: 2 },
  ],
  sections: [],
  events: [
    'seagull',
    'sheep',
    'selfie',
    'cat',
    'puncture',
    'balloon',
    'spectators',
    'tailwind',
    'headwind',
    'rain',
  ],
};

// ── Toscana: cypress lanes, vineyards and two hilltop villages ────────────────────────
export const TOSCANA: RouteMap = {
  id: 'toscana',
  nameKey: 'GRANDMA_GAME.MAP_TOSCANA_NAME',
  descriptionKey: 'GRANDMA_GAME.MAP_TOSCANA_DESC',
  difficulty: 2,
  loop: true,
  plan: loopPlan(
    60,
    (a) =>
      1500 +
      260 * Math.sin(2 * a + 0.6) +
      180 * Math.cos(3 * a) +
      90 * Math.sin(7 * a) +
      45 * Math.cos(13 * a + 1),
    0.9,
  ),
  elevation: [
    [0, 220],
    [0.05, 232],
    [0.1, 224],
    [0.2, 300],
    [0.24, 310],
    [0.27, 302],
    [0.36, 236],
    [0.4, 244],
    [0.45, 208],
    [0.48, 205],
    [0.62, 318],
    [0.65, 330],
    [0.68, 322],
    [0.76, 262],
    [0.79, 270],
    [0.86, 215],
    [0.9, 226],
    [0.95, 214],
    [1, 220],
  ],
  theme: {
    skyTop: 0x3f8fdc,
    skyHorizon: 0xfbe9c8,
    fog: 0xf3e3c4,
    fogNear: 280,
    fogFar: 2500,
    sun: 0xffefc4,
    grass: 0x9aa648,
    grassAlt: 0xc2b25c,
    dirt: 0xa88454,
    rock: 0xbfae94,
    snow: 0xffffff,
    sand: 0xe2cf9c,
    rockLine: Infinity,
    snowLine: Infinity,
    horizon: { min: 70, max: 210, color: 0x8f9a6a },
    road: 0x55545a,
    roadEdge: 0xd8caa6,
    roadLine: 0xf5f0e0,
    sunElevation: 32,
    sunAzimuth: 230,
    cloudCover: 0.2,
    fields: [0xc9b458, 0x8fa244, 0xd6c26a, 0x7a9440, 0xa67c4a, 0xb8b050],
    exposure: 1.04,
  },
  terrain: {
    nearWidth: 9,
    maxSlope: 0.3,
    farWidth: 70,
    near: () => -0.5,
    natural: (x, y, n) => 235 + n(x / 800, y / 800) * 70 + n(x / 260 + 3, y / 260) * 18,
  },
  scenery: [
    { kind: 'cypress', perKm: 30, lateral: [7.5, 9], scale: [1, 1.5] },
    { kind: 'cypress', perKm: 22, lateral: [14, 110], scale: [0.8, 1.4] },
    { kind: 'vines', perKm: 6, lateral: [16, 90] },
    { kind: 'oak', perKm: 8, lateral: [20, 150], scale: [0.8, 1.3] },
    { kind: 'bush', perKm: 12, lateral: [8, 100] },
    { kind: 'villa', perKm: 2.2, lateral: [25, 130] },
    { kind: 'farm', perKm: 0.8, lateral: [50, 170] },
    { kind: 'haybale', perKm: 8, lateral: [18, 110] },
    { kind: 'sheep', perKm: 3, lateral: [20, 90] },
  ],
  landmarks: [
    { kind: 'bakery', at: 0.02, lateral: 22 },
    { kind: 'castle', at: 0.24, lateral: -80, scale: 1.2 },
    { kind: 'church', at: 0.26, lateral: 30 },
    { kind: 'church', at: 0.65, lateral: -30, scale: 1.2 },
    { kind: 'castle', at: 0.9, lateral: 150 },
  ],
  sections: [],
  events: [
    'sheep',
    'tractor',
    'iceCream',
    'selfie',
    'cat',
    'puncture',
    'balloon',
    'spectators',
    'geese',
    'tailwind',
    'headwind',
  ],
};

// ── Mesa: a desert road up to the plateau, between red rocks and cacti ────────────────
export const MESA: RouteMap = {
  id: 'mesa',
  nameKey: 'GRANDMA_GAME.MAP_MESA_NAME',
  descriptionKey: 'GRANDMA_GAME.MAP_MESA_DESC',
  difficulty: 3,
  loop: true,
  plan: loopPlan(
    60,
    (a) => 1600 + 350 * Math.sin(2 * a) + 150 * Math.cos(4 * a + 1) + 70 * Math.sin(9 * a),
    0.75,
  ),
  elevation: [
    [0, 900],
    [0.06, 905],
    [0.1, 898],
    [0.14, 928],
    [0.32, 1040],
    [0.35, 1036],
    [0.47, 1100],
    [0.52, 1106],
    [0.56, 1094],
    [0.6, 1098],
    [0.74, 1000],
    [0.77, 1006],
    [0.86, 930],
    [0.9, 938],
    [0.96, 902],
    [1, 900],
  ],
  theme: {
    skyTop: 0x3d8fe0,
    skyHorizon: 0xffe2c0,
    fog: 0xf2d6b8,
    fogNear: 300,
    fogFar: 3000,
    sun: 0xfff0d0,
    grass: 0xc9955a,
    grassAlt: 0xd8a86a,
    dirt: 0xb5683a,
    rock: 0xb4552f,
    snow: 0xffffff,
    sand: 0xe6c08a,
    rockLine: 1070,
    snowLine: Infinity,
    horizon: { min: 150, max: 420, color: 0xb0603a },
    road: 0x4c4a4e,
    roadEdge: 0xc9a070,
    roadLine: 0xffd54f,
    sunElevation: 48,
    sunAzimuth: 110,
    cloudCover: 0.08,
    exposure: 1.05,
  },
  terrain: {
    nearWidth: 9,
    maxSlope: 0.5,
    farWidth: 80,
    near: () => -0.5,
    // Table mountains: the noise is cut into steps, so cliffs stand around flat tops.
    natural: (x, y, n) =>
      960 + n(x / 900, y / 900) * 110 + smoothstep(0.02, 0.1, n(x / 650 + 5, y / 650)) * 130,
  },
  scenery: [
    { kind: 'cactus', perKm: 20, lateral: [8, 120], scale: [0.8, 1.6] },
    { kind: 'rock', perKm: 24, lateral: [8, 140], scale: [0.8, 3] },
    { kind: 'bush', perKm: 16, lateral: [8, 120], scale: [0.6, 1] },
    { kind: 'palm', perKm: 1.5, lateral: [10, 40] },
    { kind: 'farm', perKm: 0.4, lateral: [50, 150] },
    { kind: 'fence', perKm: 3, lateral: [7, 8], side: 1 },
  ],
  landmarks: [
    { kind: 'church', at: 0.02, lateral: 30 },
    { kind: 'bakery', at: 0.5, lateral: -22 },
    { kind: 'windmill', at: 0.82, lateral: 60, scale: 0.8 },
  ],
  sections: [],
  events: [
    'selfie',
    'cat',
    'puncture',
    'balloon',
    'spectators',
    'tractor',
    'iceCream',
    'tailwind',
    'headwind',
  ],
};
