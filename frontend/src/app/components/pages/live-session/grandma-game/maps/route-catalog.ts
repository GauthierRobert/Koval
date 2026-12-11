import { PlanPoint } from '../engine/route-track';
import { MapId, RouteMap } from './map-types';
import { FJORD, MESA, TOSCANA } from './more-routes';

/**
 * Hardcoded routes. Each is a horizontal plan (x east, y north, metres) plus elevation
 * keyframes by fraction of the route, so gradients are designed like real roads.
 */

type Point2 = PlanPoint;

function polylineLength(points: readonly Point2[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  }
  return total;
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ── Polder: flat Dutch loop, canals, windmills and tulip fields ────────────────────────
const POLDER_PLAN: Point2[] = [
  [0, 0],
  [800, -50],
  [1600, 0],
  [2300, 150],
  [2800, 500],
  [3000, 1000],
  [2800, 1500],
  [2200, 1750],
  [1500, 1700],
  [900, 1850],
  [300, 1700],
  [-200, 1300],
  [-350, 700],
  [-250, 250],
];

const POLDER: RouteMap = {
  id: 'polder',
  nameKey: 'GRANDMA_GAME.MAP_POLDER_NAME',
  descriptionKey: 'GRANDMA_GAME.MAP_POLDER_DESC',
  difficulty: 1,
  loop: true,
  plan: POLDER_PLAN,
  elevation: [
    [0, 1],
    [0.22, 1.2],
    [0.3, 5],
    [0.38, 5],
    [0.45, 1.5],
    [0.7, 1],
    [0.8, 3.5],
    [0.87, 1.5],
    [1, 1],
  ],
  theme: {
    skyTop: 0x5fa8e8,
    skyHorizon: 0xd6ecff,
    fog: 0xd6ecff,
    fogNear: 160,
    fogFar: 1500,
    sun: 0xfff4d6,
    grass: 0x6fbf4a,
    grassAlt: 0x8fd16a,
    dirt: 0x8a6a3c,
    rock: 0x8a8a8a,
    snow: 0xffffff,
    sand: 0xd9c38c,
    rockLine: Infinity,
    snowLine: Infinity,
    horizon: { min: 6, max: 16, color: 0x5f8f4a },
    road: 0x4a4a52,
    roadEdge: 0x9b8b6e,
    roadLine: 0xffffff,
    sandBand: 0.2,
    water: { level: -1.2, color: 0x3d7ea6 },
    sunElevation: 34,
    sunAzimuth: 120,
    cloudCover: 0.5,
    fields: [0x6fae45, 0x87b84f, 0x5f9a3c, 0xb9b160, 0x7b6a45, 0x96c25a],
  },
  terrain: {
    nearWidth: 26,
    maxSlope: 0.08,
    farWidth: 70,
    near: (lat) => (lat < -9 && lat > -24 ? -2.4 : -0.6),
    natural: (x, y, n) => -0.5 + n(x / 300, y / 300) * 0.4,
  },
  scenery: [
    { kind: 'tulips', perKm: 14, lateral: [12, 70], side: 1, scale: [0.9, 1.3] },
    { kind: 'poplar', perKm: 10, lateral: [9, 14], side: 1, scale: [0.8, 1.2] },
    { kind: 'oak', perKm: 3, lateral: [30, 160] },
    { kind: 'house', perKm: 2, lateral: [30, 120] },
    { kind: 'farm', perKm: 0.8, lateral: [60, 200] },
    { kind: 'cow', perKm: 5, lateral: [35, 140], side: -1 },
    { kind: 'sheep', perKm: 4, lateral: [30, 120] },
    { kind: 'fence', perKm: 6, lateral: [8, 9], side: 1 },
  ],
  landmarks: [
    { kind: 'windmill', at: 0.05, lateral: 45, scale: 1.2 },
    { kind: 'windmill', at: 0.19, lateral: -70 },
    { kind: 'windmill', at: 0.33, lateral: 55, scale: 1.4 },
    { kind: 'windmill', at: 0.52, lateral: 90 },
    { kind: 'boat', at: 0.6, lateral: -16 },
    { kind: 'windmill', at: 0.7, lateral: -80, scale: 1.1 },
    { kind: 'bakery', at: 0.82, lateral: 22 },
    { kind: 'windmill', at: 0.9, lateral: 60 },
  ],
  sections: [],
  events: [
    'cows',
    'sheep',
    'geese',
    'iceCream',
    'selfie',
    'cat',
    'puncture',
    'tractor',
    'balloon',
    'tailwind',
    'headwind',
    'rain',
  ],
};

// ── Alpine: point-to-point col with hairpins, 650 m → 1310 m ──────────────────────────
/** Valley approach: a winding road along the torrent before the first hairpin. */
const ALPINE_APPROACH: Point2[] = [
  [-250, -1500],
  [-90, -1330],
  [40, -1150],
  [-30, -980],
  [-160, -820],
  [-100, -640],
  [40, -480],
  [-20, -300],
  [0, -120],
];

function alpinePlan(): Point2[] {
  const plan: Point2[] = [...ALPINE_APPROACH];
  const legs = 7;
  for (let i = 0; i < legs; i++) {
    const y = i * 230;
    const east = i % 2 === 0;
    plan.push([east ? 80 : 620, y + 20], [east ? 650 : 50, y + 110]);
    plan.push([east ? 790 : -90, y + 170]);
  }
  const top = legs * 230;
  plan.push(
    [200, top + 120],
    [300, top + 270],
    [480, top + 350],
    [600, top + 480],
    [800, top + 520],
    [960, top + 610],
    [1150, top + 580],
  );
  return plan;
}

const ALPINE_PLAN = alpinePlan();
const ALPINE_CLIMB_START = polylineLength(ALPINE_APPROACH);
const ALPINE_TOTAL = polylineLength(ALPINE_PLAN);
const ALPINE_START_F = ALPINE_CLIMB_START / ALPINE_TOTAL;
/** Route fraction at `t` (0 = foot, 1 = summit) of the climb. */
const alpineClimb = (t: number) => ALPINE_START_F + (0.93 - ALPINE_START_F) * t;

const ALPINE: RouteMap = {
  id: 'alpine',
  nameKey: 'GRANDMA_GAME.MAP_ALPINE_NAME',
  descriptionKey: 'GRANDMA_GAME.MAP_ALPINE_DESC',
  difficulty: 3,
  loop: false,
  plan: ALPINE_PLAN,
  elevation: [
    [0, 640],
    [ALPINE_START_F * 0.25, 650],
    [ALPINE_START_F * 0.45, 643],
    [ALPINE_START_F * 0.7, 664],
    [ALPINE_START_F * 0.85, 659],
    [ALPINE_START_F, 690],
    [alpineClimb(0.2), 790],
    [alpineClimb(0.27), 806],
    [alpineClimb(0.31), 800],
    [alpineClimb(0.45), 930],
    [alpineClimb(0.55), 1010],
    [alpineClimb(0.6), 1018],
    [alpineClimb(0.75), 1150],
    [alpineClimb(0.82), 1212],
    [alpineClimb(0.86), 1205],
    [0.93, 1310],
    [1, 1300],
  ],
  theme: {
    skyTop: 0x2f7fd8,
    skyHorizon: 0xcfe6ff,
    fog: 0xcfe6ff,
    fogNear: 150,
    fogFar: 2600,
    sun: 0xffffff,
    grass: 0x5d9c3f,
    grassAlt: 0x7bb35a,
    dirt: 0x7a6248,
    rock: 0x8d8478,
    snow: 0xf7fbff,
    sand: 0xbcae8a,
    rockLine: 1450,
    snowLine: 1750,
    horizon: { min: 900, max: 1700, color: 0x8d8a96 },
    road: 0x45454d,
    roadEdge: 0x8f8f8f,
    roadLine: 0xffffff,
    sunElevation: 42,
    sunAzimuth: 70,
    cloudCover: 0.3,
    exposure: 0.95,
  },
  terrain: {
    nearWidth: 9,
    maxSlope: 0.55,
    farWidth: 80,
    near: () => -0.5,
    natural: (x, y, n) => {
      const slope = 640 + Math.max(0, y + 200) * 0.4;
      const ridges = 1 + smoothstep(700, 2200, Math.abs(x - 350)) * 3;
      return (
        slope + n(x / 700, y / 700) * 90 * ridges + smoothstep(600, 2400, Math.abs(x - 350)) * 700
      );
    },
  },
  scenery: [
    { kind: 'pine', perKm: 40, lateral: [9, 140], scale: [0.8, 1.6] },
    { kind: 'rock', perKm: 8, lateral: [8, 90], scale: [0.6, 2.2] },
    { kind: 'chalet', perKm: 1.2, lateral: [25, 110] },
    { kind: 'cow', perKm: 3, lateral: [20, 90] },
    { kind: 'fence', perKm: 5, lateral: [7, 8], side: 1 },
  ],
  landmarks: [
    { kind: 'peak', at: 0.15, lateral: -1400, scale: 1.4 },
    { kind: 'peak', at: 0.45, lateral: 1600, scale: 1.8 },
    { kind: 'peak', at: 0.8, lateral: -1800, scale: 2.2 },
    { kind: 'peak', at: 0.98, lateral: 1500, scale: 1.6 },
    { kind: 'skiLift', at: 0.97, lateral: 40 },
    { kind: 'church', at: 0.08, lateral: 35 },
    { kind: 'bakery', at: 0.99, lateral: -25 },
  ],
  sections: [],
  events: [
    'cows',
    'marmots',
    'spectators',
    'selfie',
    'cat',
    'puncture',
    'balloon',
    'tailwind',
    'headwind',
    'rain',
  ],
};

// ── Riviera: coastal corniche and inland hills, loop ──────────────────────────────────
export const rivieraCoastY = (x: number) => -150 + 70 * Math.sin(x / 450);

/** Corniche hugging the coastline, with bends around every cove. */
function rivieraPlan(): Point2[] {
  const plan: Point2[] = [];
  for (let x = 0; x <= 3000; x += 100) {
    const bends = 55 * Math.sin(x / 80) * (0.6 + 0.4 * Math.sin(x / 370));
    plan.push([x, Math.round(rivieraCoastY(x) + 115 + bends)]);
  }
  plan.push([3300, 200], [3200, 600]);
  // Inland return: serpentines through the hills, around the base line of the old road.
  const inland: Point2[] = [
    [2800, 800],
    [2000, 750],
    [1300, 850],
    [700, 700],
    [300, 450],
  ];
  for (let x = 2800; x >= 300; x -= 125) {
    const k = inland.findIndex(([ix]) => ix <= x);
    const [x0, y0] = inland[Math.max(0, k - 1)];
    const [x1, y1] = inland[k];
    const t = x0 === x1 ? 0 : (x0 - x) / (x0 - x1);
    plan.push([x, Math.round(y0 + (y1 - y0) * t + 70 * Math.sin(x / 95 + 0.7))]);
  }
  plan.push([-50, 250], [-110, 120], [-90, 20]);
  return plan;
}

const RIVIERA_PLAN = rivieraPlan();

const RIVIERA: RouteMap = {
  id: 'riviera',
  nameKey: 'GRANDMA_GAME.MAP_RIVIERA_NAME',
  descriptionKey: 'GRANDMA_GAME.MAP_RIVIERA_DESC',
  difficulty: 2,
  loop: true,
  plan: RIVIERA_PLAN,
  elevation: [
    [0, 20],
    [0.03, 34],
    [0.05, 30],
    [0.08, 55],
    [0.1, 48],
    [0.13, 72],
    [0.16, 60],
    [0.19, 66],
    [0.22, 48],
    [0.25, 78],
    [0.28, 60],
    [0.31, 42],
    [0.33, 38],
    [0.36, 5],
    [0.39, 18],
    [0.42, 40],
    [0.46, 82],
    [0.48, 78],
    [0.52, 128],
    [0.56, 150],
    [0.58, 146],
    [0.62, 190],
    [0.66, 192],
    [0.7, 165],
    [0.72, 170],
    [0.76, 138],
    [0.79, 142],
    [0.84, 98],
    [0.87, 104],
    [0.91, 60],
    [0.94, 52],
    [0.97, 38],
    [1, 20],
  ],
  theme: {
    skyTop: 0x1e88e5,
    skyHorizon: 0xffe8c2,
    fog: 0xf5e6cc,
    fogNear: 300,
    fogFar: 2400,
    sun: 0xfff0c8,
    grass: 0x9a9c4e,
    grassAlt: 0xb3a865,
    dirt: 0xb08a5a,
    rock: 0xc8b8a0,
    snow: 0xffffff,
    sand: 0xf0dca8,
    rockLine: 260,
    snowLine: Infinity,
    horizon: { min: 140, max: 380, color: 0x9a9a7a },
    road: 0x505058,
    roadEdge: 0xe8e0d0,
    roadLine: 0xffd54f,
    water: { level: 0, color: 0x1f8fbf },
    sunElevation: 30,
    sunAzimuth: 250,
    cloudCover: 0.18,
    exposure: 1.05,
  },
  terrain: {
    nearWidth: 9,
    maxSlope: 0.45,
    farWidth: 75,
    near: () => -0.5,
    natural: (x, y, n) => {
      const inland = y - rivieraCoastY(x);
      const hills = n(x / 500, y / 500) * 30 * smoothstep(0, 250, inland);
      return Math.max(-40, inland * 0.27 + hills);
    },
  },
  scenery: [
    { kind: 'palm', perKm: 10, lateral: [8, 40], scale: [0.9, 1.3] },
    { kind: 'cypress', perKm: 14, lateral: [10, 120], scale: [0.8, 1.4] },
    { kind: 'bush', perKm: 20, lateral: [8, 120] },
    { kind: 'villa', perKm: 2.5, lateral: [25, 140] },
    { kind: 'rock', perKm: 5, lateral: [10, 80] },
    { kind: 'umbrella', perKm: 3, lateral: [20, 60], side: 1 },
  ],
  landmarks: [
    { kind: 'lighthouse', at: 0.28, lateral: 140, scale: 1.3 },
    { kind: 'boat', at: 0.33, lateral: 160 },
    { kind: 'boat', at: 0.38, lateral: 120 },
    { kind: 'castle', at: 0.62, lateral: -60 },
    { kind: 'church', at: 0.02, lateral: -30 },
    { kind: 'bakery', at: 0.36, lateral: -22 },
  ],
  sections: [],
  events: [
    'seagull',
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

// ── Ardennes: rolling Belgian loop with three short, steep "murs" (one cobbled) ──────
function ardennesPlan(): Point2[] {
  const plan: Point2[] = [];
  const n = 64;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    // Low harmonics shape the loop, high ones add the bends of a real country lane.
    const r =
      1800 +
      300 * Math.sin(3 * a) +
      140 * Math.cos(5 * a) +
      110 * Math.sin(11 * a + 0.4) +
      40 * Math.cos(17 * a);
    plan.push([Math.round(r * Math.cos(a)), Math.round(r * Math.sin(a) * 0.8)]);
  }
  return plan;
}

const ARDENNES: RouteMap = {
  id: 'ardennes',
  nameKey: 'GRANDMA_GAME.MAP_ARDENNES_NAME',
  descriptionKey: 'GRANDMA_GAME.MAP_ARDENNES_DESC',
  difficulty: 2,
  loop: true,
  plan: ardennesPlan(),
  elevation: [
    [0, 210],
    [0.03, 222],
    [0.06, 214],
    [0.09, 226],
    [0.12, 215],
    [0.19, 300],
    [0.215, 290],
    [0.235, 296],
    [0.29, 240],
    [0.32, 248],
    [0.35, 225],
    [0.375, 232],
    [0.4, 195],
    [0.44, 195],
    [0.49, 280],
    [0.52, 270],
    [0.545, 278],
    [0.58, 250],
    [0.61, 256],
    [0.66, 230],
    [0.69, 240],
    [0.72, 235],
    [0.79, 318],
    [0.82, 305],
    [0.845, 312],
    [0.9, 250],
    [0.93, 258],
    [0.96, 222],
    [1, 210],
  ],
  theme: {
    skyTop: 0x6a9fd6,
    skyHorizon: 0xd2e2ee,
    fog: 0xcddde9,
    fogNear: 250,
    fogFar: 2300,
    sun: 0xfff1dc,
    grass: 0x4f8f3a,
    grassAlt: 0x6aa64c,
    dirt: 0x6d5436,
    rock: 0x7b776e,
    snow: 0xffffff,
    sand: 0xbca37a,
    rockLine: Infinity,
    snowLine: Infinity,
    horizon: { min: 60, max: 170, color: 0x6f8a68 },
    road: 0x48484f,
    roadEdge: 0x7d7d70,
    roadLine: 0xf0f0f0,
    sunElevation: 26,
    sunAzimuth: 200,
    cloudCover: 0.45,
    fields: [0x5a8f3a, 0x6f9e45, 0xb8a35a, 0x6b5638, 0x4c8034, 0x8aa84e],
  },
  terrain: {
    nearWidth: 9,
    maxSlope: 0.3,
    farWidth: 70,
    near: () => -0.5,
    natural: (x, y, n) => 235 + n(x / 900, y / 900) * 80 + n(x / 220 + 7, y / 220) * 14,
  },
  scenery: [
    { kind: 'oak', perKm: 30, lateral: [9, 150], scale: [0.8, 1.5] },
    { kind: 'pine', perKm: 14, lateral: [20, 160], scale: [0.9, 1.4] },
    { kind: 'farm', perKm: 1.2, lateral: [40, 160] },
    { kind: 'house', perKm: 2, lateral: [20, 90] },
    { kind: 'cow', perKm: 4, lateral: [25, 120] },
    { kind: 'haybale', perKm: 6, lateral: [20, 110] },
    { kind: 'fence', perKm: 5, lateral: [7, 8] },
  ],
  landmarks: [
    { kind: 'church', at: 0.01, lateral: 30, scale: 1.2 },
    { kind: 'castle', at: 0.24, lateral: -140, scale: 1.3 },
    { kind: 'church', at: 0.47, lateral: -28 },
    { kind: 'bakery', at: 0.6, lateral: 24 },
    { kind: 'castle', at: 0.82, lateral: 160 },
  ],
  sections: [{ kind: 'cobbles', from: 0.44, to: 0.49 }],
  events: [
    'cows',
    'sheep',
    'spectators',
    'tractor',
    'iceCream',
    'cat',
    'puncture',
    'selfie',
    'rain',
    'headwind',
    'tailwind',
  ],
};

/** Easiest first. */
export const ROUTE_MAPS: readonly RouteMap[] = [
  POLDER,
  FJORD,
  TOSCANA,
  ARDENNES,
  RIVIERA,
  MESA,
  ALPINE,
];

export function findMap(id: string | null | undefined): RouteMap {
  return ROUTE_MAPS.find((m) => m.id === id) ?? ROUTE_MAPS[0];
}

export type { MapId };
