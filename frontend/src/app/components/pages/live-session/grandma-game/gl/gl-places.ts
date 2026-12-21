/**
 * Towns and rivers for the WebGL prototype, from the ride's own data (pure: no WebGL).
 *
 * The world's junctions are named places (`WorldNode`): each becomes a village, or a small
 * city for some of them (seeded by the name), built in the country's way (brick gables in
 * the polder, ochre and terracotta in Tuscany, chalets in the Alps, adobe in the desert…).
 * Rivers cross the road at the bottom of its valleys (and canals cut the flat country now
 * and then), each under a stone bridge of a few arches.
 *
 * Everything here is in the road's coordinates (ride distance, lateral, height over the
 * road's level) and repeated in GLSL where the ground shader needs it (`PLACES_GLSL`):
 * the river's line, so the water is coloured exactly where the ground mesh dips.
 */
import {
  Course,
  Placed,
  ROAD_HALF_M,
  elevationAt,
  lookAt,
  onSideRoad,
} from '../sketch/sketch-course';
import { landAt } from '../sketch/sketch-land';
import type { Look } from '../sketch/sketch-looks';
import type { SpriteKind } from '../sketch/sketch-sprites';
import {
  BLOSSOM,
  CREEPER_ID,
  Corner,
  MATERIAL,
  PAL,
  Paint,
  SolidBuilder,
  hash2,
  hashText,
} from './gl-solids';
import { Span, builtSpans, tunnelHill } from './gl-built';

export type TownStyle =
  'brick' | 'stone' | 'south' | 'chalet' | 'nordic' | 'adobe' | 'east' | 'hut';

/** The country's way of building; the dreams (clouds, reef, Moon) have no towns. */
const STYLE_OF: readonly [string, TownStyle][] = [
  ['polder', 'brick'],
  ['flanders', 'brick'],
  ['nord', 'brick'],
  ['ardennes', 'stone'],
  ['highlands', 'stone'],
  ['volcano', 'stone'],
  ['toscana', 'south'],
  ['riviera', 'south'],
  ['lario', 'south'],
  ['alpine', 'chalet'],
  ['glacier', 'chalet'],
  ['fjord', 'nordic'],
  ['icefield', 'nordic'],
  ['mesa', 'adobe'],
  ['dunes', 'adobe'],
  ['savanna', 'adobe'],
  ['sakura', 'east'],
  ['jungle', 'hut'],
];

/** Countries too dry (or too strange) for a river across the road. */
const DRY = ['mesa', 'dunes', 'savanna', 'volcano', 'moon', 'clouds', 'reef', 'icefield'];

function keyOf(look: Look): string {
  return (look.land ?? look).key;
}

export function townStyle(look: Look): TownStyle | null {
  const key = keyOf(look);
  return STYLE_OF.find(([k]) => key.startsWith(k))?.[1] ?? null;
}

/** The colours of a style's houses (lit by the hour like the rest of the palette). */
export interface StyleColours {
  walls: string[];
  roofs: string[];
  shutters: string[];
  glass: string;
  door: string;
  trim: string;
  masonry: string;
  pavement: string;
  timber: string;
  garden: string;
  /** The four colours of the flags strung across the street on a ride day. */
  bunting: string[];
}

export const STYLE_COLOURS: Record<TownStyle, StyleColours> = {
  brick: {
    walls: ['#b0573d', '#9c4a33', '#c06a45', '#8a4536', '#e6dccb', '#b86b4b'],
    roofs: ['#4c4a52', '#7d3b2c', '#5c5e66'],
    shutters: ['#2f5a3c', '#efe9dc'],
    glass: '#55636e',
    door: '#2f4a5a',
    trim: '#f2ede2',
    masonry: '#a0604a',
    pavement: '#c9bfb2',
    timber: '#4a3a30',
    garden: '#8fbf6a',
    bunting: ['#e8742c', '#f6f1e4', '#c8352e', '#2f5d9e'],
  },
  stone: {
    walls: ['#a29d92', '#b7ae9e', '#8f8c86', '#c6bca8', '#9a9488', '#d2c8b4'],
    roofs: ['#4d5661', '#5b6470', '#454c55'],
    shutters: ['#6b4a34', '#4f6a52'],
    glass: '#4c5862',
    door: '#5a3e2c',
    trim: '#d9d2c2',
    masonry: '#a8a090',
    pavement: '#b9b3a8',
    timber: '#5a4636',
    garden: '#86b46a',
    bunting: ['#c9a33a', '#4f7a4a', '#f1e9d6', '#b2423a'],
  },
  south: {
    walls: ['#e6bd8c', '#d9a46e', '#f1d9ad', '#e9c79e', '#cf9466', '#f3e5c8'],
    roofs: ['#b9573b', '#c86c46', '#a64c36'],
    shutters: ['#4f7a5a', '#7f9e72'],
    glass: '#4e5a63',
    door: '#6a4632',
    trim: '#f6ecd8',
    masonry: '#d8c19a',
    pavement: '#dccbb0',
    timber: '#7a5a40',
    garden: '#9fbd6a',
    bunting: ['#f3d64a', '#2fa7a8', '#ec7a5c', '#f7f3ea'],
  },
  chalet: {
    walls: ['#f0ebe1', '#9c6c46', '#efe7d8', '#8e623f', '#f4efe6', '#a87650'],
    roofs: ['#6a4a3a', '#5a5048', '#7a5642'],
    shutters: ['#b8463a', '#3f6a4a'],
    glass: '#4a5864',
    door: '#5a3a28',
    trim: '#f4efe6',
    masonry: '#b6b0a6',
    pavement: '#c6c2ba',
    timber: '#7a5236',
    garden: '#93c070',
    bunting: ['#c83a32', '#f7f4ec', '#3f7a4a', '#f7f4ec'],
  },
  nordic: {
    walls: ['#a8412f', '#d9b44a', '#efe8da', '#3f5f7a', '#b84a36', '#e3d9c4'],
    roofs: ['#3b3b3d', '#4a4644', '#2f3a3a'],
    shutters: ['#efe8da', '#efe8da'],
    glass: '#4a5560',
    door: '#2f3a44',
    trim: '#f4efe6',
    masonry: '#9c9a94',
    pavement: '#b7b5b0',
    timber: '#5a4a3c',
    garden: '#86b06e',
    bunting: ['#c4362f', '#f6f3ec', '#2d5c9a', '#f0c63e'],
  },
  adobe: {
    walls: ['#d8a97c', '#c98f63', '#e2c29c', '#d49a6a', '#e8cfae', '#c78a5c'],
    roofs: ['#b98a62', '#a8795a', '#c49a72'],
    shutters: ['#3f7f8a', '#6a8a5a'],
    glass: '#3c4248',
    door: '#5a3a26',
    trim: '#eedcc0',
    masonry: '#c9a27a',
    pavement: '#d9bf9a',
    timber: '#6a4a30',
    garden: '#b9b07a',
    bunting: ['#d63f8c', '#27a7b4', '#f08a2a', '#9cc43a'],
  },
  east: {
    walls: ['#f2ede2', '#ece4d4', '#f6f1e8', '#e8dfcc', '#f2ece0', '#e4dac8'],
    roofs: ['#4a505a', '#3f454e', '#56606a'],
    shutters: ['#5a4434', '#5a4434'],
    glass: '#e8dcc0',
    door: '#4a3a2e',
    trim: '#5a4434',
    masonry: '#b4aea4',
    pavement: '#c9c4ba',
    timber: '#5a4434',
    garden: '#a3c47e',
    bunting: ['#d9473b', '#f5f1e6', '#d9473b', '#f5f1e6'],
  },
  hut: {
    walls: ['#c9a46a', '#b8915a', '#d2b07a', '#bf9a62', '#c4a06a', '#b08a56'],
    roofs: ['#b89a5a', '#a88a4e', '#c4a866'],
    shutters: ['#6a4a2a', '#6a4a2a'],
    glass: '#3a3a32',
    door: '#4a3622',
    trim: '#e0cc9a',
    masonry: '#a69a86',
    pavement: '#b8a07a',
    timber: '#6a4a2a',
    garden: '#7fae5a',
    bunting: ['#d9473b', '#f1c64a', '#3d74b8', '#f5f1e6'],
  },
};

export interface Town {
  /** Ride distance of the junction (the square). */
  d: number;
  /** Half its length along the road, metres. */
  half: number;
  city: boolean;
  seed: number;
  style: TownStyle;
  /** The house fronts stand this far from the road's middle; the town is built this deep. */
  front: number;
  depth: number;
  /** The square: on which side (-1/1), its half-length along the road and its depth. */
  plazaSide: number;
  plazaHalf: number;
  plazaDepth: number;
}

export interface River {
  /** Ride distance where it passes under the road (its middle). */
  d: number;
  half: number;
  /** Its bends across the country: amplitude (metres along the road) and wavenumber. */
  amp: number;
  wave: number;
  phase: number;
  /** How far its water lies under the road's level. */
  depth: number;
  canal: boolean;
  /** Not water: another road, in a cutting under a flyover. */
  dry?: boolean;
}

export interface Places {
  towns: Town[];
  rivers: River[];
  /** Tunnels, viaducts, overpasses and gates (gl-built): nothing else stands in them. */
  spans?: Span[];
}

export const NO_PLACES: Places = { towns: [], rivers: [] };

/** Half-width of a bridge, to the outer face of its parapets. */
export const DECK_M = 3.4;
const BANK_M = 4.5;

/** The ride distance of the river's middle at a lateral: it bends across the country. */
export function riverCentre(r: River, lat: number): number {
  const p = r.phase;
  return (
    r.d +
    r.amp * (Math.sin(lat * r.wave + p) - Math.sin(p)) +
    0.6 * r.amp * (Math.sin(lat * r.wave * 0.37 + p * 2) - Math.sin(p * 2))
  );
}

/** How far (along the road) from the river's water a place is: negative in it. */
export function riverGap(r: River, d: number, lat: number): number {
  return Math.abs(d - riverCentre(r, lat)) - r.half;
}

function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Share of the land's relief a town keeps at a place: towns stand on level ground. */
function townLevel(places: Places, d: number, lat: number): number {
  let keep = 1;
  for (const t of places.towns) {
    const along = smooth(t.half + 40, t.half, Math.abs(d - t.d));
    const across = smooth(t.depth + 40, t.depth, Math.abs(lat));
    keep = Math.min(keep, 1 - 0.9 * along * across);
  }
  return keep;
}

/**
 * The land's height at a place (over the road's level), as the ground mesh, the solids and
 * the drawings have it: the game's `landAt`, levelled in the towns, cut by the rivers.
 */
export function groundAt(course: Course, places: Places, d: number, lat: number): number {
  let h = landAt(course, d, lat) * townLevel(places, d, lat) + tunnelHill(course, d, lat);
  if (Math.abs(lat) <= DECK_M + 0.1) return h;
  for (const r of places.rivers) {
    const gap = riverGap(r, d, lat);
    if (gap > BANK_M) continue;
    const bed = Math.min(h, 0) - r.depth;
    h += (bed - h) * (1 - smooth(0, r.canal ? 1.2 : BANK_M, gap));
  }
  return h;
}

export function townAt(places: Places, d: number): Town | null {
  for (const t of places.towns) if (Math.abs(d - t.d) <= t.half) return t;
  return null;
}

/** True where something standing at (d, lat) would be in a town's built part or on a river. */
export function builtOver(places: Places, d: number, lat: number, margin = 0): boolean {
  for (const t of places.towns)
    if (Math.abs(d - t.d) <= t.half + margin && Math.abs(lat) <= t.depth + margin) return true;
  for (const s of places.spans ?? [])
    if (d >= s.from - margin && d <= s.to + margin && Math.abs(lat) <= s.half + margin) return true;
  for (const r of places.rivers)
    if (Math.abs(lat) > ROAD_HALF_M && riverGap(r, d, lat) < BANK_M + margin) return true;
  return false;
}

/** True on a bridge (the road over a river, with its approaches). */
export function onBridge(places: Places, d: number, margin = 0): boolean {
  return places.rivers.some((r) => riverGap(r, d, DECK_M) < BANK_M + 2 + margin);
}

// --- Finding them ---------------------------------------------------------------------------

/**
 * The towns and rivers of a course. `before`: the places of the stretch it follows (same
 * ride, the road slid on): those still on it are kept as they were, so nothing changes
 * under the rider's eyes when the road ahead is extended.
 */
export function findPlaces(
  course: Course,
  before?: Places & { id?: string },
): Places & { id: string } {
  const keep = before && before.id === course.id;
  const kept = <T extends { d: number }>(xs: readonly T[] | undefined) =>
    keep ? (xs ?? []).filter((x) => x.d >= course.origin - 400 && x.d <= course.length) : [];
  const towns: Town[] = kept(before?.towns);
  const names = new Map<number, string>();
  for (const p of course.scenery)
    if (p.kind === 'sign' && p.label && p.label.includes('  '))
      names.set(Math.round(p.d + 45), p.label.split('  ')[0]);
  const junctions = [...new Set(course.branches.map((b) => Math.round(b.d)))];
  if (course.origin <= 0) junctions.unshift(0);
  for (const d of junctions.sort((a, b) => a - b)) {
    if (towns.some((t) => Math.abs(t.d - d) < 1)) continue;
    const style = townStyle(lookAt(course, d));
    if (!style) continue;
    const name = names.get(d) ?? `${course.id}@${d}`;
    const seed = hashText(name);
    const city = hash2(seed, 5) > 0.6;
    let half = city ? 210 + 90 * hash2(seed, 6) : 85 + 50 * hash2(seed, 6);
    const prev = towns.filter((t) => t.d < d).pop();
    if (prev && prev.d + prev.half > d - half - 30) {
      // Two places close together: the later one is a hamlet between them, or nothing.
      half = Math.min(half, d - prev.d - prev.half - 30);
      if (half < 50) continue;
    }
    const after = towns.find((t) => t.d > d);
    if (after && after.d - after.half < d + half + 30) continue;
    const front = city ? 5.6 : 7 + 2.5 * hash2(seed, 7);
    towns.push({
      d,
      half,
      city,
      seed,
      style,
      front,
      depth: city ? 72 : 34,
      plazaSide: hash2(seed, 8) < 0.5 ? -1 : 1,
      plazaHalf: city ? 26 : 16,
      plazaDepth: city ? 28 : 18,
    });
  }

  towns.sort((a, b) => a.d - b.d);
  const rivers: River[] = kept(before?.rivers);
  // Where the road design built a bridge: a river (a canal in the brick country) under it;
  // under a flyover, the other road in its cutting.
  for (const f of course.features ?? []) {
    if (f.kind !== 'bridge' && f.kind !== 'flyover') continue;
    const d = (f.from + f.to) / 2;
    if (d < course.origin + 20 || d > course.length - 20) continue;
    if (rivers.some((r) => Math.abs(r.d - d) < 40)) continue;
    const dry = f.kind === 'flyover';
    const canal = dry || townStyle(lookAt(course, d)) === 'brick';
    const h = (k: number) => hash2(f.seed, 140 + k);
    rivers.push({
      d,
      half: dry ? 4.2 : Math.min(14, Math.max(3.5, (f.to - f.from) / 2 - BANK_M - 2.5)),
      amp: canal ? 0 : 6 + 8 * h(1),
      wave: canal ? 0 : 1 / (40 + 50 * h(2)),
      phase: h(3) * Math.PI * 2,
      depth: dry ? 5.6 : canal ? 1.0 : 1.7 + 0.5 * h(4),
      canal,
      dry,
    });
  }
  const free = (d: number) =>
    d > course.origin + 60 &&
    d < course.length - 80 &&
    !rivers.some((r) => Math.abs(r.d - d) < 600) &&
    !course.cobbles.some(([a, b]) => d > a - 60 && d < b + 60) &&
    !course.branches.some((b) => Math.abs(b.d - d) < 120) &&
    !towns.some((t) => Math.abs(t.d - d) < t.plazaHalf + 40) &&
    !DRY.some((k) => keyOf(lookAt(course, d)).startsWith(k));
  const add = (d: number, canal: boolean) => {
    const h = (k: number) => hash2(Math.round(d), 90 + k);
    const town = townAt({ towns, rivers }, d);
    rivers.push({
      d,
      half: canal ? 4.5 + 2 * h(0) : (town?.city ? 9 : 6) + 4 * h(0),
      amp: canal ? 0 : 8 + 12 * h(1),
      wave: canal ? 0 : 1 / (40 + 50 * h(2)),
      phase: h(3) * Math.PI * 2,
      depth: canal ? 1.0 : 1.7 + 0.5 * h(4),
      canal,
    });
  };
  // At the bottom of the valleys (the window is cut short at the start of the known road).
  const W = 260;
  for (let d = Math.ceil(course.origin / 10) * 10 + 60; d < course.length - W; d += 10) {
    const e = elevationAt(course, d);
    const from = Math.max(course.origin, d - W);
    let lowest = true;
    for (let x = from; x <= d + W && lowest; x += 10)
      if (Math.abs(x - d) > 1 && elevationAt(course, x) < e - (x < d ? 0 : 1e-6)) lowest = false;
    if (d - from < 80) lowest = false;
    const rim = Math.min(elevationAt(course, from), elevationAt(course, d + W));
    if (lowest && rim - e >= 4 && free(d)) add(d, false);
  }
  // And now and then across the flat country: a canal in the north, a stream elsewhere.
  for (let slot = Math.floor(course.origin / 1100); slot * 1100 < course.length; slot++) {
    // Each country lays its streams its own way.
    const k = slot + hashText(keyOf(lookAt(course, slot * 1100 + 550)));
    if (hash2(k, 78) > 0.6) continue;
    const d = slot * 1100 + 200 + 700 * hash2(k, 77);
    const style = townStyle(lookAt(course, d));
    if (free(d)) add(d, style === 'brick');
  }
  rivers.sort((a, b) => a.d - b.d);
  return { towns, rivers, spans: builtSpans(course), id: course.id };
}

/** The river's line in GLSL, as `riverCentre` (rivers in uniforms: see the ground shader). */
export const PLACES_GLSL = /* glsl */ `
float riverCentre(vec4 a, vec4 b, float lat) {
  // a: middle (from the origin), half-width, amplitude, wavenumber; b: phase, depth, canal.
  float p = b.x;
  return a.x + a.z * (sin(lat * a.w + p) - sin(p))
    + 0.6 * a.z * (sin(lat * a.w * 0.37 + p * 2.0) - sin(p * 2.0));
}
`;

// --- Building them --------------------------------------------------------------------------

/** Ids of what is built (the aux target's outlines): one per house, wall and roof apart. */
const LAMP_ID = 9007;
const BUNTING_ID = 9030;
const BRIDGE_ID = 9010;
/** A lantern's wooden post and cap. */
const POST_ID = 9009;
/** What stands in the middle of a square (and its water, its greenery). */
const SQUARE_ID = 9011;
/**
 * A house's id, from where it stands (not the order things were built), so a house keeps
 * its colour and look from one ride, or one rebuild, to the next.
 */
function houseId(d: number, side: number): number {
  let x = Math.imul(Math.round(d * 4) | 0, 0x9e3779b1) ^ Math.imul(side > 0 ? 7 : 13, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d);
  x ^= x >>> 13;
  return 10000 + ((x >>> 0) % 20000) * 2;
}

/** The ridge across the road (a gable on the street), along it, flat, or hipped all round. */
type Roof = 'side' | 'front' | 'flat' | 'hip';

interface House {
  s: number;
  d0: number;
  d1: number;
  /** Laterals of the front (nearer the road) and back walls, unsigned. */
  near: number;
  far: number;
  base: number;
  /** Wall height, and the roof's rise over it. */
  H: number;
  R: number;
  roof: Roof;
  eaves: number;
  wall: number;
  roofColour: number;
  material: number;
  /** Shops on the ground floor of the street front. */
  shop?: boolean;
  chimney: boolean;
  /** The floor stands this high on posts over the ground (`base` is the floor). */
  stilts?: number;
  /** The ends of the roof beams poking out of the front under a flat roof. */
  beams?: boolean;
  /** A wooden balcony along the street front on the first floor, geraniums along it. */
  balcony?: boolean;
  /** Dormer windows in the street side of a ridge along the road. */
  dormers?: boolean;
  /** A climber up a corner of the street front, spreading under the first floor (`BLOSSOM`). */
  climber?: number;
}

const PITCH: Record<TownStyle, number> = {
  brick: 0.95,
  stone: 0.8,
  south: 0.36,
  chalet: 0.5,
  nordic: 0.8,
  adobe: 0,
  east: 0.55,
  hut: 1.1,
};

const FLOOR_M = 2.9;

/** The most storeys a style builds, even in a city: huts and wooden houses stay low. */
const MAX_FLOORS: Record<TownStyle, number> = {
  brick: 6,
  stone: 5,
  south: 5,
  chalet: 3,
  nordic: 3,
  adobe: 3,
  east: 2,
  hut: 1,
};

/** Where a house's chimney opens (`up` over the road's level). */
function chimneyTop(h: House): { d: number; lat: number; up: number } {
  const depth = h.far - h.near;
  const lat =
    h.roof === 'side' ? h.s * ((h.near + h.far) / 2 + depth * 0.12) : h.s * (h.near + depth * 0.7);
  return { d: h.d0 + (h.d1 - h.d0) * 0.72, lat, up: h.base + h.H + h.R + 1.1 };
}

/** Smoke curling from a chimney (gl-wonders draws it). */
export const SMOKE = 'w-smoke';

/** One house: walls (with their windows, drawn by the shader), roof, chimney. */
function house(b: SolidBuilder, h: House): void {
  const { s, d0, d1, base, H, R } = h;
  const near = s * h.near;
  const far = s * h.far;
  const mid = (near + far) / 2;
  const dm = (d0 + d1) / 2;
  const foot = h.stilts ? base : base - 1.5;
  const top = base + H;
  const id = houseId(dm, s);
  b.landPart = base;
  b.anchor = dm;
  const facade = (width: number): Paint & { width: number } => ({
    colour: h.wall,
    id,
    material: h.material,
    width,
    eave: h.roof === 'flat' ? 0 : H,
  });
  const wall = (pts: Corner[], width: number) => b.poly(pts, facade(width));
  // The street front: shops on the ground floor in a city's front row.
  const shopFront = (pts: Corner[], width: number) =>
    b.poly(pts, {
      ...facade(width),
      material:
        h.material === MATERIAL.facadeShutters
          ? MATERIAL.shopShutters
          : h.material === MATERIAL.brick
            ? MATERIAL.shopBrick
            : MATERIAL.shop,
    });
  const along =
    (lat: number) =>
    (c: { d: number; up: number }): Corner => ({
      d: c.d,
      lat,
      up: c.up,
      u: c.d - d0,
      v: c.up - base,
    });
  const across =
    (d: number) =>
    (c: { lat: number; up: number }): Corner => ({
      d,
      lat: c.lat,
      up: c.up,
      u: Math.abs(c.lat - near),
      v: c.up - base,
    });
  const width = d1 - d0;
  const depth = h.far - h.near;
  // The fronts and backs, along the road: a gable when the roof's ridge runs across.
  for (const lat of [near, far]) {
    const pts =
      h.roof === 'front'
        ? [
            { d: d0, up: foot },
            { d: d1, up: foot },
            { d: d1, up: top },
            { d: dm, up: top + R },
            { d: d0, up: top },
          ]
        : [
            { d: d0, up: foot },
            { d: d1, up: foot },
            { d: d1, up: top },
            { d: d0, up: top },
          ];
    if (
      lat === near &&
      h.shop &&
      (h.material === MATERIAL.facade ||
        h.material === MATERIAL.facadeShutters ||
        h.material === MATERIAL.brick)
    )
      shopFront(pts.map(along(lat)), width);
    else wall(pts.map(along(lat)), width);
  }
  // The ends, across: a gable when the ridge runs along the road.
  for (const d of [d0, d1]) {
    const pts =
      h.roof === 'side'
        ? [
            { lat: near, up: foot },
            { lat: far, up: foot },
            { lat: far, up: top },
            { lat: mid, up: top + R },
            { lat: near, up: top },
          ]
        : [
            { lat: near, up: foot },
            { lat: far, up: foot },
            { lat: far, up: top },
            { lat: near, up: top },
          ];
    wall(pts.map(across(d)), depth);
  }
  if (h.climber !== undefined) climber(b, h);
  if (h.balcony && H > 2 * FLOOR_M) {
    // The balcony: its floor on brackets out of the front, a rail of boards, a box of red
    // geraniums hung along its top.
    const timber = { colour: PAL.timber, id: id + 1 };
    const up = base + FLOOR_M - 0.15;
    const out = near - s * 0.95;
    const l0 = Math.min(near, out);
    const l1 = Math.max(near, out);
    box(b, d0 + 0.4, d1 - 0.4, l0, l1, up, up + 0.16, timber);
    const rl = out + s * 0.06;
    box(b, d0 + 0.4, d1 - 0.4, Math.min(rl, out), Math.max(rl, out), up + 0.16, up + 1.0, timber);
    for (const e of [d0 + 0.4, d1 - 0.46]) box(b, e, e + 0.06, l0, l1, up + 0.16, up + 1.0, timber);
    const fl = out - s * 0.22;
    box(b, d0 + 0.5, d1 - 0.5, Math.min(fl, out), Math.max(fl, out), up + 0.75, up + 1.0, {
      colour: PAL.garden,
      id: id + 1,
    });
    // (the geraniums in clumps, each its own height, a gap here and there)
    for (let gd = d0 + 0.55; gd < d1 - 0.75; gd += 0.42) {
      const k = Math.round(gd * 10);
      if (hash2(k, id) < 0.12) continue;
      box(
        b,
        gd,
        gd + 0.36,
        Math.min(fl, out) - 0.03,
        Math.max(fl, out) + 0.03,
        up + 0.98,
        up + 1.16 + 0.1 * hash2(k, 7),
        {
          colour: PAL.bunting,
          id: id + 1,
        },
      );
    }
  }
  if (h.stilts) {
    // Posts down to the ground at the corners and between, the floor's edge on them.
    const timber = { colour: PAL.timber, id: id + 1 };
    const step = Math.max(1, Math.round(width / 3));
    for (let k = 0; k <= step; k++) {
      const pd = d0 + 0.15 + ((width - 0.3) * k) / step;
      for (const pl of [near + s * 0.15, far - s * 0.15])
        box(b, pd - 0.12, pd + 0.12, pl - 0.12, pl + 0.12, base - h.stilts, base, timber);
    }
    const l0 = Math.min(near, far) - 0.25;
    const l1 = Math.max(near, far) + 0.25;
    box(b, d0 - 0.25, d1 + 0.25, l0, l1, base - 0.25, base, timber);
  }
  const roofPaint: Paint = {
    colour: h.roofColour,
    id: id + 1,
    material: h.material === MATERIAL.cane ? MATERIAL.thatch : MATERIAL.roof,
  };
  const o = h.eaves;
  if (h.roof === 'flat') {
    // A flat roof behind a low parapet.
    b.poly(
      [
        { d: d0, lat: near, up: top + 0.4 },
        { d: d1, lat: near, up: top + 0.4 },
        { d: d1, lat: far, up: top + 0.4 },
        { d: d0, lat: far, up: top + 0.4 },
      ],
      { colour: h.wall, id: id + 1 },
    );
    if (h.beams) {
      // The roof beams' ends, a row of them out of the front a little under the roof.
      const beam = { colour: PAL.timber, id: id + 1 };
      for (let bd = d0 + 0.7; bd < d1 - 0.4; bd += 1.15) {
        const l0 = near - s * 0.55;
        box(
          b,
          bd - 0.1,
          bd + 0.1,
          Math.min(l0, near),
          Math.max(l0, near),
          top - 0.75,
          top - 0.52,
          beam,
        );
      }
    }
    b.landPart = 0;
    b.anchor = null;
    return;
  }
  if (h.roof === 'hip') {
    // Four slopes: the ridge along the road, shortened by half the depth at each end.
    const drop = (o * R) / (depth / 2);
    const slope = Math.hypot(depth / 2 + o, R + drop);
    const r0 = Math.min(dm, d0 + depth / 2);
    const r1 = Math.max(dm, d1 - depth / 2);
    const eave = top - drop;
    for (const edge of [near - s * o, far + s * o]) {
      b.poly(
        [
          { d: d0 - o, lat: edge, up: eave, u: 0, v: 0 },
          { d: d1 + o, lat: edge, up: eave, u: width + 2 * o, v: 0 },
          { d: r1, lat: mid, up: top + R, u: r1 - d0 + o, v: slope },
          { d: r0, lat: mid, up: top + R, u: r0 - d0 + o, v: slope },
        ],
        // (its width, negative on a hip's trapezoid: the solarpunk look lays solar panels
        // inside it, clear of the slanted ends)
        { ...roofPaint, eave: slope, width: -(width + 2 * o) },
      );
    }
    for (const [end, ridge] of [
      [d0 - o, r0],
      [d1 + o, r1],
    ]) {
      b.poly(
        [
          { d: end, lat: near - s * o, up: eave, u: 0, v: 0 },
          { d: end, lat: far + s * o, up: eave, u: depth + 2 * o, v: 0 },
          { d: ridge, lat: mid, up: top + R, u: depth / 2 + o, v: slope },
        ],
        { ...roofPaint, eave: slope },
      );
    }
    b.landPart = 0;
    b.anchor = null;
    return;
  }
  if (h.roof === 'side') {
    const drop = (o * R) / (depth / 2);
    const slope = Math.hypot(depth / 2 + o, R + drop);
    if (h.dormers && R > 1.6) {
      // Dormers: a little gabled window standing out of the street slope, its cheeks
      // and its own roof running back into the main one.
      const run = depth / 2 + o;
      const roofAt = (back: number) => top - drop + ((R + drop) * (back + o)) / run;
      const backAt = (up: number) => ((up - top + drop) * run) / (R + drop) - o;
      const f = 0.45;
      const uF = roofAt(f);
      const uT = uF + 1.45;
      const peak = uT + 0.55;
      const bT = Math.min(depth / 2 - 0.2, backAt(uT));
      const bP = Math.min(depth / 2 - 0.1, backAt(peak));
      const n = width > 9.5 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const c = d0 + (width * (k + 1)) / (n + 1);
        const a = c - 0.75;
        const z = c + 0.75;
        const lf = near + s * f;
        const lb = near + s * bT;
        const lp = near + s * bP;
        const dv = (up: number) => 2.9 + 0.55 + (up - uF);
        b.poly(
          [
            { d: a, lat: lf, up: uF, u: 0, v: dv(uF) },
            { d: z, lat: lf, up: uF, u: 1.5, v: dv(uF) },
            { d: z, lat: lf, up: uT, u: 1.5, v: dv(uT) },
            { d: c, lat: lf, up: peak, u: 0.75, v: dv(peak) },
            { d: a, lat: lf, up: uT, u: 0, v: dv(uT) },
          ],
          { colour: h.wall, id, material: h.material, width: 1.5 },
        );
        for (const e of [a, z])
          b.poly(
            [
              { d: e, lat: lf, up: uF },
              { d: e, lat: lb, up: uT },
              { d: e, lat: lf, up: uT },
            ],
            { colour: h.wall, id },
          );
        for (const [e0, e1] of [
          [a - 0.15, c],
          [z + 0.15, c],
        ])
          b.poly(
            [
              { d: e0, lat: lf - s * 0.2, up: uT - 0.1, u: 0, v: 0 },
              { d: e1, lat: lf - s * 0.2, up: peak, u: 1, v: 0 },
              { d: e1, lat: lp, up: peak, u: 1, v: bP - f },
              { d: e0, lat: lb, up: uT - 0.1, u: 0, v: bP - f },
            ],
            roofPaint,
          );
      }
    }
    for (const edge of [near - s * o, far + s * o]) {
      b.poly(
        [
          { d: d0 - o, lat: edge, up: top - drop, u: 0, v: 0 },
          { d: d1 + o, lat: edge, up: top - drop, u: width + 2 * o, v: 0 },
          { d: d1 + o, lat: mid, up: top + R, u: width + 2 * o, v: slope },
          { d: d0 - o, lat: mid, up: top + R, u: 0, v: slope },
        ],
        { ...roofPaint, eave: slope, width: width + 2 * o },
      );
    }
  } else {
    const drop = (o * R) / (width / 2);
    const slope = Math.hypot(width / 2 + o, R + drop);
    for (const end of [d0 - o, d1 + o]) {
      b.poly(
        [
          { d: end, lat: near - s * o, up: top - drop, u: 0, v: 0 },
          { d: end, lat: far + s * o, up: top - drop, u: depth + 2 * o, v: 0 },
          { d: dm, lat: far + s * o, up: top + R, u: depth + 2 * o, v: slope },
          { d: dm, lat: near - s * o, up: top + R, u: 0, v: slope },
        ],
        { ...roofPaint, eave: slope, width: depth + 2 * o },
      );
    }
  }
  if (h.chimney) {
    const { d: cd, lat: cl, up } = chimneyTop(h);
    box(b, cd - 0.35, cd + 0.35, cl - 0.35, cl + 0.35, top + R * 0.5, up, {
      colour: PAL.masonry,
      id: id + 1,
    });
  }
  b.landPart = 0;
  b.anchor = null;
}

/**
 * A climber on a house's street front: a stem up from the ground near one corner, then a
 * mass of leaves spreading along the wall under the first floor's windows (under the eaves
 * of a low house), its foot ragged, hanging in strands where it is a wisteria.
 */
function climber(b: SolidBuilder, h: House): void {
  const { s, d0, d1, base, H } = h;
  const seed = Math.round(d0 * 3);
  const r = (k: number) => hash2(seed, 900 + k);
  const W = d1 - d0;
  const lat = s * (h.near - 0.08);
  const fromLeft = r(1) < 0.5;
  // (x: metres along the front from the corner the climber grows at)
  const at = (x: number) => (fromLeft ? d0 + x : d1 - x);
  const stem = 0.45 + 0.3 * r(2);
  const stemHalf = 0.22 + 0.12 * r(3);
  const low = H < FLOOR_M * 1.5;
  const top = low ? H - 0.25 : FLOOR_M + 0.9 + 0.8 * r(4);
  const foot = low ? H - 1.3 - 0.4 * r(5) : FLOOR_M - 0.75 - 0.3 * r(5);
  const reach = Math.min(W - 0.4, 2.2 + 3.5 * r(6));
  const hang = h.climber === BLOSSOM.wisteria ? 0.9 : 0.4;
  const paint = { colour: PAL.hedge, id: CREEPER_ID, material: h.climber ?? 0 };
  const step = 0.2;
  let last: { x: number; lo: number; hi: number } | null = null;
  for (let x = 0.15; x <= reach + 1e-6; x += step) {
    // The mass: rounded off at its far end, lumpy along its top, its foot in swags and
    // tongues (long strands for a wisteria).
    const e = Math.min(1, (reach - x) / 0.9, (x + 0.2) / 0.5);
    const round = Math.sqrt(Math.max(0, e));
    const mid = (top + foot) / 2;
    let hi = mid + (top - mid) * round + 0.18 * Math.sin(x * 2.3 + seed) * round;
    const t = Math.floor(x / 0.55);
    const tongue = hash2(seed + t, 911) < 0.5 ? hang * (0.3 + 0.7 * hash2(seed + t, 912)) : 0;
    const tx = ((x / 0.55) % 1) - 0.5;
    let lo =
      mid -
      (mid - foot) * round -
      (0.12 + 0.1 * Math.sin(x * 3.1 + seed) + tongue * Math.max(0, 1 - 4 * tx * tx)) * round;
    // The stem, from the ground up into the mass.
    if (Math.abs(x - stem) < stemHalf) {
      lo = 0;
      hi = Math.max(hi, foot + 0.4);
    }
    if (hi - lo < 0.05) {
      last = null;
      continue;
    }
    if (last) {
      const [a, c] = [at(last.x), at(x)];
      const g = base;
      b.poly(
        [
          { d: a, lat, up: base + last.lo, u: a, v: 0, g },
          { d: c, lat, up: base + lo, u: c, v: 0, g },
          { d: c, lat, up: base + hi, u: c, v: 0.6, g },
          { d: a, lat, up: base + last.hi, u: a, v: 0.6, g },
        ],
        paint,
      );
    }
    last = { x, lo, hi };
  }
}

/** An upright box (walls and a top), in the road's frame. */
function box(
  b: SolidBuilder,
  d0: number,
  d1: number,
  l0: number,
  l1: number,
  lo: number,
  hi: number,
  p: Paint,
): void {
  const corners: [number, number][] = [
    [d0, l0],
    [d1, l0],
    [d1, l1],
    [d0, l1],
  ];
  for (let k = 0; k < 4; k++) {
    const [da, la] = corners[k];
    const [db, lb] = corners[(k + 1) % 4];
    const w = Math.hypot(db - da, lb - la);
    b.poly(
      [
        { d: da, lat: la, up: lo, u: 0, v: 0 },
        { d: db, lat: lb, up: lo, u: w, v: 0 },
        { d: db, lat: lb, up: hi, u: w, v: hi - lo },
        { d: da, lat: la, up: hi, u: 0, v: hi - lo },
      ],
      p,
    );
  }
  b.poly(
    corners.map(([d, lat]) => ({ d, lat, up: hi })),
    p,
  );
}

/** The church at the back of the square: a nave, its tower and spire. */
function church(b: SolidBuilder, t: Town, base: number, colours: { wall: number }): void {
  const s = t.plazaSide;
  const near = t.front + t.plazaDepth;
  const city = t.city;
  const halfW = city ? 7 : 5.5;
  house(b, {
    s,
    d0: t.d - halfW,
    d1: t.d + halfW,
    near,
    far: near + (city ? 30 : 22),
    base,
    H: city ? 12 : 8.5,
    R: city ? 8 : 6,
    roof: 'front',
    eaves: 0.4,
    wall: colours.wall,
    roofColour: PAL.roofs,
    material: MATERIAL.masonry,
    chimney: false,
  });
  const tw = city ? 3.2 : 2.5;
  const tl = s * (near - tw * 0.8);
  const tH = base + (city ? 30 : 21);
  const id = houseId(t.d, s);
  b.landPart = base;
  b.anchor = t.d;
  box(b, t.d - tw, t.d + tw, tl - s * tw, tl + s * tw, base - 1.5, tH, {
    colour: colours.wall,
    id,
    material: MATERIAL.masonry,
  });
  // The spire: four faces up to a point.
  const apex = { d: t.d, lat: tl, up: tH + (city ? 16 : 11) };
  const ring: [number, number][] = [
    [t.d - tw - 0.3, tl - s * (tw + 0.3)],
    [t.d + tw + 0.3, tl - s * (tw + 0.3)],
    [t.d + tw + 0.3, tl + s * (tw + 0.3)],
    [t.d - tw - 0.3, tl + s * (tw + 0.3)],
  ];
  for (let k = 0; k < 4; k++) {
    const [da, la] = ring[k];
    const [db, lb] = ring[(k + 1) % 4];
    b.poly(
      [
        { d: da, lat: la, up: tH, u: 0, v: 0 },
        { d: db, lat: lb, up: tH, u: 2 * tw, v: 0 },
        { ...apex, u: tw, v: 12 },
      ],
      { colour: PAL.roofs + 2, id: id + 1, material: MATERIAL.roof },
    );
  }
  b.landPart = 0;
  b.anchor = null;
}

/**
 * A square post or lantern narrowing (or widening) from bottom to top: four sides, each
 * with its own u/v in metres, and a lid.
 */
function frustum(
  b: SolidBuilder,
  d: number,
  lat: number,
  r0: number,
  r1: number,
  lo: number,
  hi: number,
  p: Paint,
): void {
  const at = (k: number, r: number): [number, number] => [
    d + (k === 1 || k === 2 ? r : -r),
    lat + (k >= 2 ? r : -r),
  ];
  for (let k = 0; k < 4; k++) {
    const [da0, la0] = at(k, r0);
    const [db0, lb0] = at((k + 1) % 4, r0);
    const [da1, la1] = at(k, r1);
    const [db1, lb1] = at((k + 1) % 4, r1);
    const w = 2 * Math.max(r0, r1);
    b.poly(
      [
        { d: da0, lat: la0, up: lo, u: 0, v: 0 },
        { d: db0, lat: lb0, up: lo, u: w, v: 0 },
        { d: db1, lat: lb1, up: hi, u: w, v: hi - lo },
        { d: da1, lat: la1, up: hi, u: 0, v: hi - lo },
      ],
      p,
    );
  }
  if (r1 > 0.005)
    b.poly(
      [0, 1, 2, 3].map((k) => at(k, r1)).map(([dd, l]) => ({ d: dd, lat: l, up: hi })),
      p,
    );
}

/**
 * A street lamp, old ironwork: a stepped foot, a slender post with a collar, a lantern
 * flaring toward its top (its glass in a dark frame), a little pyramid roof and a finial.
 */
function lamp(b: SolidBuilder, d: number, lat: number): void {
  b.anchor = d;
  const p = { colour: PAL.wire, id: LAMP_ID };
  frustum(b, d, lat, 0.17, 0.12, -0.2, 0.55, p);
  frustum(b, d, lat, 0.06, 0.045, 0.55, 3.85, p);
  frustum(b, d, lat, 0.1, 0.1, 3.85, 3.98, p);
  frustum(b, d, lat, 0.13, 0.2, 3.98, 4.6, { colour: PAL.trim, id: LAMP_ID + 1, width: 0.4 });
  frustum(b, d, lat, 0.27, 0.03, 4.6, 4.92, p);
  frustum(b, d, lat, 0.025, 0.012, 4.92, 5.08, p);
  b.anchor = null;
}

/**
 * A lantern on a wooden post (eastern and jungle towns): a paper lantern (lit at dusk like
 * a street lamp's) under a small capping roof.
 */
function postLantern(b: SolidBuilder, d: number, lat: number, h: number): void {
  b.anchor = d;
  const wood = { colour: PAL.timber, id: POST_ID };
  frustum(b, d, lat, 0.1, 0.085, -0.2, h, wood);
  frustum(b, d, lat, 0.2, 0.2, h, h + 0.46, { colour: PAL.trim, id: LAMP_ID + 1, width: 0.4 });
  frustum(b, d, lat, 0.34, 0.03, h + 0.46, h + 0.74, { colour: PAL.roofs, id: POST_ID });
  b.anchor = null;
}

/** A prism of `n` faces round (d, lat), narrowing from radius r0 to r1, capped on top. */
function prism(
  b: SolidBuilder,
  d: number,
  lat: number,
  r0: number,
  r1: number,
  lo: number,
  hi: number,
  p: Paint,
  n = 8,
): void {
  const at = (k: number, r: number): [number, number] => {
    const a = (-3 * Math.PI) / 4 + (k * 2 * Math.PI) / n;
    return [d + r * Math.cos(a), lat + r * Math.sin(a)];
  };
  const side = 2 * Math.max(r0, r1) * Math.sin(Math.PI / n);
  for (let k = 0; k < n; k++) {
    const [da0, la0] = at(k, r0);
    const [db0, lb0] = at(k + 1, r0);
    const [da1, la1] = at(k, r1);
    const [db1, lb1] = at(k + 1, r1);
    b.poly(
      [
        { d: da0, lat: la0, up: lo, u: k * side, v: 0 },
        { d: db0, lat: lb0, up: lo, u: (k + 1) * side, v: 0 },
        { d: db1, lat: lb1, up: hi, u: (k + 1) * side, v: hi - lo },
        { d: da1, lat: la1, up: hi, u: k * side, v: hi - lo },
      ],
      p,
    );
  }
  if (r1 > 0.005)
    b.poly(
      Array.from({ length: n }, (_, k) => at(k, r1)).map(([dd, l]) => ({ d: dd, lat: l, up: hi })),
      p,
    );
}

/**
 * The square's middle, each country its own: a stone fountain, a wooden trough in the
 * mountains, a well in the desert, a stone lantern in the east, a maypole in the north.
 */
function squarePiece(sb: SolidBuilder, t: Town): void {
  if (t.style === 'hut') return;
  const d = t.d + (hash2(t.seed, 31) - 0.5) * t.plazaHalf * 0.4;
  // (near the street, where a rider sees it)
  const lat = t.plazaSide * (t.front + (t.city ? 6 : 4.6));
  // (heights below are over the square's ground, not the road's level)
  const g = sb.ground(d, lat);
  const b: SolidBuilder = Object.create(sb);
  b.poly = (cs, p) =>
    sb.poly(
      cs.map((c) => ({ ...c, up: c.up + g })),
      p,
    );
  sb.landPart = g;
  sb.anchor = d;
  const stone = { colour: PAL.masonry, id: SQUARE_ID, material: MATERIAL.masonry };
  const water = { colour: PAL.river, id: SQUARE_ID + 1 };
  const wood = { colour: PAL.timber, id: POST_ID };
  if (t.style === 'chalet') {
    // A long trough hewn from a trunk, its spout on a post, the water brimming.
    const ld = 1.8;
    const ll = 0.55;
    box(b, d - ld, d + ld, lat - ll, lat + ll, -0.2, 0.7, wood);
    box(b, d - ld + 0.12, d + ld - 0.12, lat - ll + 0.12, lat + ll - 0.12, 0.6, 0.64, water);
    frustum(b, d - ld - 0.25, lat, 0.16, 0.13, -0.2, 1.5, wood);
    frustum(b, d - ld + 0.1, lat, 0.04, 0.04, 1.15, 1.22, { colour: PAL.wire, id: LAMP_ID });
  } else if (t.style === 'adobe') {
    // A well: a round wall of stones, two posts, a beam with its pulley, a little roof.
    prism(b, d, lat, 0.95, 0.9, -0.2, 0.85, stone, 10);
    prism(b, d, lat, 0.72, 0.72, 0.6, 0.62, water, 10);
    frustum(b, d - 0.85, lat, 0.08, 0.07, 0.8, 2.3, wood);
    frustum(b, d + 0.85, lat, 0.08, 0.07, 0.8, 2.3, wood);
    box(b, d - 1.0, d + 1.0, lat - 0.06, lat + 0.06, 2.1, 2.22, wood);
    b.poly(
      [
        { d: d - 1.2, lat: lat - 0.7, up: 2.25 },
        { d: d + 1.2, lat: lat - 0.7, up: 2.25 },
        { d: d + 1.2, lat, up: 2.75 },
        { d: d - 1.2, lat, up: 2.75 },
      ],
      { colour: PAL.roofs, id: SQUARE_ID },
    );
    b.poly(
      [
        { d: d - 1.2, lat, up: 2.75 },
        { d: d + 1.2, lat, up: 2.75 },
        { d: d + 1.2, lat: lat + 0.7, up: 2.25 },
        { d: d - 1.2, lat: lat + 0.7, up: 2.25 },
      ],
      { colour: PAL.roofs, id: SQUARE_ID },
    );
  } else if (t.style === 'east') {
    // A stone lantern on a bed of raked gravel: foot, shaft, the light's box, a wide cap.
    prism(b, d, lat, 1.4, 1.4, -0.2, 0.05, { colour: PAL.pavement, id: SQUARE_ID }, 8);
    prism(b, d, lat, 0.42, 0.34, 0.05, 0.35, stone, 6);
    prism(b, d, lat, 0.16, 0.14, 0.35, 1.3, stone, 6);
    prism(b, d, lat, 0.42, 0.36, 1.3, 1.45, stone, 6);
    prism(b, d, lat, 0.3, 0.3, 1.45, 1.85, { colour: PAL.trim, id: LAMP_ID + 1, width: 0.4 }, 4);
    prism(b, d, lat, 0.62, 0.08, 1.85, 2.25, stone, 6);
    prism(b, d, lat, 0.08, 0.01, 2.25, 2.5, stone, 6);
  } else if (t.style === 'nordic') {
    // A maypole dressed in green, its crossbar hung with two rings of leaves.
    const leaf = { colour: PAL.garden, id: SQUARE_ID + 2 };
    frustum(b, d, lat, 0.12, 0.08, -0.2, 7.5, leaf);
    box(b, d - 1.4, d + 1.4, lat - 0.07, lat + 0.07, 5.6, 5.75, leaf);
    for (const e of [-1.25, 1.25]) {
      prism(b, d + e, lat, 0.05, 0.05, 4.6, 5.6, wood, 4);
      prism(b, d + e, lat, 0.42, 0.42, 4.35, 4.6, leaf, 10);
    }
  } else {
    // A fountain: an eight-sided basin brimming, a column with its bowl and finial.
    const r = t.city ? 2.6 : 2.0;
    prism(b, d, lat, r + 0.25, r, -0.2, 0.25, stone);
    prism(b, d, lat, r, r, 0.25, 0.65, stone);
    prism(b, d, lat, r - 0.18, r - 0.18, 0.5, 0.56, water);
    prism(b, d, lat, 0.3, 0.22, 0.56, 1.6, stone);
    prism(b, d, lat, 0.2, 0.85, 1.55, 1.85, stone);
    prism(b, d, lat, 0.75, 0.75, 1.8, 1.83, water);
    prism(b, d, lat, 0.12, 0.09, 1.85, 2.55, stone);
    prism(b, d, lat, 0.18, 0.02, 2.55, 2.85, stone);
  }
  sb.anchor = null;
  sb.landPart = 0;
}

/**
 * Bunting across the street, from house front to house front: a sagging string, little
 * triangular flags hanging from it in four colours. Over a village's square, and all along
 * a city's centre.
 */
function bunting(b: SolidBuilder, t: Town): void {
  // (a forest village hangs nothing across its street; an eastern one hangs paper lanterns)
  if (t.style === 'hut') return;
  const lanterns = t.style === 'east';
  const reach = t.city ? 80 : t.plazaHalf + 14;
  const step = t.city ? 13 : 11;
  const half = t.front - 0.25;
  for (let d = t.d - reach; d <= t.d + reach; d += step) {
    const k = Math.round(d);
    const top = (t.city ? 6.2 : 4.9) + 0.6 * hash2(k, 3);
    const sag = 0.9 + 0.5 * hash2(k, 4);
    const at = (lat: number) => top - sag * (1 - (lat / half) ** 2);
    b.anchor = d;
    const n = Math.ceil((2 * half) / 0.6);
    for (let i = 0; i < n; i++) {
      const l0 = -half + (2 * half * i) / n;
      const l1 = -half + (2 * half * (i + 1)) / n;
      // The string, a few centimetres thick.
      b.poly(
        [
          { d, lat: l0, up: at(l0) },
          { d, lat: l1, up: at(l1) },
          { d, lat: l1, up: at(l1) + 0.035 },
          { d, lat: l0, up: at(l0) + 0.035 },
        ],
        { colour: PAL.wire, id: BUNTING_ID },
      );
      // A flag under every other link of it (a lantern under every fourth).
      if (i % 2 === 0) continue;
      const m = (l0 + l1) / 2;
      if (lanterns) {
        if (i % 4 !== 1) continue;
        const y = at(m);
        frustum(b, d, m, 0.012, 0.012, y - 0.2, y, { colour: PAL.wire, id: BUNTING_ID });
        frustum(b, d, m, 0.1, 0.16, y - 0.36, y - 0.2, {
          colour: PAL.trim,
          id: LAMP_ID + 1,
          width: 0.3,
        });
        frustum(b, d, m, 0.16, 0.1, y - 0.52, y - 0.36, {
          colour: PAL.trim,
          id: LAMP_ID + 1,
          width: 0.3,
        });
        continue;
      }
      const flag = { colour: PAL.bunting + (((i >> 1) + k) % 4), id: BUNTING_ID + 1 };
      if (t.style === 'adobe') {
        // Paper banners, cut square, hanging straight.
        b.poly(
          [
            { d, lat: l0 + 0.04, up: at(l0), v: 0 },
            { d, lat: l1 - 0.04, up: at(l1), v: 0 },
            { d, lat: l1 - 0.04, up: at(l1) - 0.42, v: 1 },
            { d, lat: l0 + 0.04, up: at(l0) - 0.42, v: 1 },
          ],
          flag,
        );
        continue;
      }
      // (pennants: long and thin in the north, short elsewhere)
      const drop = t.style === 'nordic' ? 0.85 : 0.5;
      b.poly(
        [
          // v: 0 on the string, 1 at the tip (it flaps in the wind: SOLID_VS).
          { d, lat: l0 + 0.04, up: at(l0), v: 0 },
          { d, lat: l1 - 0.04, up: at(l1), v: 0 },
          { d, lat: m, up: at(m) - drop, v: 1 },
        ],
        flag,
      );
    }
    b.anchor = null;
  }
}

/** The houses, church and lamps of every town. */
/** A town's houses as they are laid out (pure: the scenery finds their chimneys by it). */
function townHouses(
  course: Course,
  places: Places,
  t: Town,
  groundOf: (d: number, lat: number) => number,
): House[] {
  const out: House[] = [];
  const rnd = (k: number, j = 0) => hash2(t.seed + j * 7919, k);
  const pitch = PITCH[t.style];
  let n = 0;
  // The church's ground at the back of the square (see church()), kept clear.
  const nave = t.front + t.plazaDepth;
  const hasChurch = t.style !== 'east' && t.style !== 'hut';
  const fits = (d0: number, d1: number, near: number, far: number, s: number) => {
    if (d0 < course.origin - 20 || d1 > course.length) return false;
    if (
      hasChurch &&
      s === t.plazaSide &&
      d0 < t.d + 10 &&
      d1 > t.d - 10 &&
      near < nave + (t.city ? 32 : 24) &&
      far > nave - 8
    )
      return false;
    for (const d of [d0, (d0 + d1) / 2, d1])
      for (const lat of [near, far, near - 2.5]) {
        if (onSideRoad(course, d, s * lat, 2.5)) return false;
        if (places.rivers.some((r) => riverGap(r, d, s * lat) < BANK_M + 2)) return false;
      }
    return true;
  };
  const rows = t.city
    ? [
        { at: t.front, floors: [2, 4] },
        { at: t.front + 15, floors: [3, 5] },
        { at: t.front + 32, floors: [4, 6] },
        { at: t.front + 50, floors: [2, 4] },
      ]
    : [
        { at: t.front, floors: [1, 2] },
        { at: t.front + 16, floors: [1, 2] },
      ];
  for (const s of [-1, 1])
    rows.forEach((row, ri) => {
      let d = t.d - t.half + (ri ? 6 * rnd(40 + ri, s) : 0);
      while (d < t.d + t.half) {
        const j = n++;
        const r = (k: number) => rnd(k, j * 2 + (s > 0 ? 1 : 0));
        const width = t.city ? 6 + 4 * r(1) : 7 + 5 * r(1);
        const gap = t.city ? (r(2) < 0.15 ? 3 : 0) : 3 + 12 * r(2) + (ri ? 10 : 0);
        const d0 = d;
        const d1 = d + width;
        d = d1 + gap;
        // The square, and on the other rows only the outskirts thinning out.
        if (s === t.plazaSide && Math.abs((d0 + d1) / 2 - t.d) < t.plazaHalf + width / 2 && ri < 2)
          continue;
        const edge = 1 - Math.abs((d0 + d1) / 2 - t.d) / t.half;
        if (ri > 0 && r(3) > 0.35 + edge * 1.2) continue;
        const near = row.at + (t.city ? 0 : 1.2 * r(4));
        const far = near + 8 + 3 * r(5);
        if (!fits(d0, d1, near, far, s)) continue;
        const dm = (d0 + d1) / 2;
        const ground = Math.min(groundOf(dm, s * near), groundOf(dm, s * far));
        // (huts stand on posts, their floor over the wet ground)
        const stilts = t.style === 'hut' ? 1.3 + 0.5 * r(13) : 0;
        const base = ground + stilts;
        const [f0, f1] = row.floors;
        const floors = f0 + Math.floor(r(6) * (f1 - f0 + 1) * (0.4 + 0.6 * edge + 0.2));
        // (a chalet has its boarded floor over the plastered one, at least)
        const H =
          Math.max(t.style === 'chalet' ? 2 : 1, Math.min(f1, floors, MAX_FLOORS[t.style])) *
            FLOOR_M +
          0.5;
        const roof: Roof =
          t.style === 'adobe' ||
          (t.style === 'south' && r(7) < 0.25) ||
          (t.city && ri > 1 && r(7) < 0.3)
            ? 'flat'
            : t.style === 'east' && r(7) < 0.75
              ? 'hip'
              : t.style === 'chalet' || t.style === 'hut' || (t.style === 'brick' && r(7) < 0.7)
                ? 'front'
                : 'side';
        const span = roof === 'front' ? width : far - near;
        const material =
          t.style === 'east'
            ? MATERIAL.frame
            : t.style === 'adobe'
              ? MATERIAL.adobe
              : t.style === 'hut'
                ? MATERIAL.cane
                : t.style === 'chalet'
                  ? MATERIAL.chalet
                  : t.style === 'nordic'
                    ? MATERIAL.planks
                    : t.style === 'brick'
                      ? MATERIAL.brick
                      : MATERIAL.facadeShutters;
        out.push({
          s,
          d0,
          d1,
          near,
          far,
          base,
          H,
          R: pitch * (span / 2),
          roof,
          eaves:
            t.style === 'chalet' ? 1.1 : t.style === 'east' ? 0.9 : t.style === 'hut' ? 1.2 : 0.35,
          wall: PAL.walls + Math.floor(r(9) * 6),
          roofColour: PAL.roofs + Math.floor(r(10) * 3),
          material,
          chimney: roof !== 'flat' && t.style !== 'east' && t.style !== 'hut' && r(11) < 0.55,
          shop: t.city && ri === 0 && r(12) < 0.75,
          stilts: stilts ? stilts + 0.3 : undefined,
          beams: t.style === 'adobe' && r(14) < 0.8,
          balcony: t.style === 'chalet' && r(15) < 0.8,
          dormers:
            (t.style === 'brick' || t.style === 'stone' || t.style === 'nordic') && r(16) < 0.55,
          climber: climberOf(t.style, r(17), r(18), t.city && ri === 0 && r(12) < 0.75),
        });
      }
    });
  return out;
}

/** What climbs a house's front in a town of this style, if anything (`BLOSSOM`, 0: ivy). */
function climberOf(style: TownStyle, k: number, kind: number, shop: boolean): number | undefined {
  if (shop) return undefined;
  switch (style) {
    case 'south':
    case 'adobe':
      return k < 0.4 ? BLOSSOM.bougainvillea : undefined;
    case 'east':
      return k < 0.3 ? BLOSSOM.wisteria : undefined;
    case 'stone':
    case 'brick':
    case 'nordic':
      return k < 0.35
        ? kind < 0.45
          ? BLOSSOM.roses
          : kind < 0.75
            ? BLOSSOM.wisteria
            : 0
        : undefined;
    default:
      return undefined;
  }
}

export function buildTowns(b: SolidBuilder, places: Places): void {
  const course = b.course;
  for (const t of places.towns) {
    const hasChurch = t.style !== 'east' && t.style !== 'hut';
    const houses = townHouses(course, places, t, b.ground);
    for (const h of houses) house(b, h);
    laundry(b, t, houses);
    for (const s of [-1, 1]) {
      // Lamps along the pavement.
      for (let d = t.d - t.half + 8; d < t.d + t.half; d += t.city ? 22 : 30) {
        const lat = s * (ROAD_HALF_M + 0.9);
        if (
          !onSideRoad(course, d, lat, 1.5) &&
          !places.rivers.some((r) => riverGap(r, d, lat) < BANK_M + 3)
        )
          if (t.style === 'east' || t.style === 'hut' || t.style === 'adobe')
            postLantern(
              b,
              d + (s > 0 ? 11 : 0),
              lat,
              t.style === 'east' ? 2.1 : t.style === 'adobe' ? 2.4 : 1.7,
            );
          else lamp(b, d + (s > 0 ? 11 : 0), lat);
      }
    }
    bunting(b, t);
    squarePiece(b, t);
    if (hasChurch)
      church(b, t, b.ground(t.d, t.plazaSide * (t.front + t.plazaDepth + 10)), {
        wall: t.style === 'brick' ? PAL.masonry : PAL.walls + 3,
      });
  }
}

/**
 * A washing line at `d` from lateral L0 to L1 (tops `top0`, `top1` over the road's level),
 * sagging, sheets, shirts, towels and trousers pegged along it, white and in the town's
 * colours, flapping in the wind as the bunting's flags do. `clear`: metres kept bare at the
 * middle of the line (over the road, where the riders pass under it).
 */
function washingLine(
  b: SolidBuilder,
  d: number,
  L0: number,
  L1: number,
  top0: number,
  top1: number,
  k: number,
  clear: number,
): void {
  const len = Math.abs(L1 - L0);
  const sag = Math.min(0.6, 0.06 * len) * (0.7 + 0.6 * hash2(k, 45));
  const at = (u: number) => top0 + (top1 - top0) * u - sag * (1 - (2 * u - 1) ** 2);
  const latAt = (u: number) => L0 + (L1 - L0) * u;
  b.anchor = d;
  const segs = Math.ceil(len / 0.5);
  for (let j = 0; j < segs; j++) {
    const u0 = j / segs;
    const u1 = (j + 1) / segs;
    b.poly(
      [
        { d, lat: latAt(u0), up: at(u0) },
        { d, lat: latAt(u1), up: at(u1) },
        { d, lat: latAt(u1), up: at(u1) + 0.03 },
        { d, lat: latAt(u0), up: at(u0) + 0.03 },
      ],
      { colour: PAL.wire, id: BUNTING_ID },
    );
  }
  // (a rectangle of cloth from m0 to m1 metres along the line: v 0 at the line, 1 at its
  // hem, so it flaps)
  const cloth = (c: number, m0: number, m1: number, from: number, to: number, drop: number) => {
    const u0 = m0 / len;
    const u1 = m1 / len;
    b.poly(
      [
        { d, lat: latAt(u0), up: at(u0) - from, v: from / drop },
        { d, lat: latAt(u1), up: at(u1) - from, v: from / drop },
        { d, lat: latAt(u1), up: at(u1) - to, v: to / drop },
        { d, lat: latAt(u0), up: at(u0) - to, v: to / drop },
      ],
      { colour: c, id: BUNTING_ID + 1 },
    );
  };
  const spans: [number, number][] =
    clear > 0
      ? [
          [0.4, len / 2 - clear / 2],
          [len / 2 + clear / 2, len - 0.4],
        ]
      : [[0.35, len - 0.35]];
  let q = 0;
  for (const [m0, m1] of spans) {
    let m = m0;
    while (m < m1 - 0.4) {
      const h = hash2(k + q * 13, 46);
      const c = hash2(k + q, 47) < 0.45 ? PAL.trim : PAL.bunting + Math.floor(hash2(k + q, 48) * 4);
      q++;
      if (h < 0.25 && m1 - m > 1.2) {
        // A sheet.
        const w = 0.85 + 0.25 * hash2(k + q, 49);
        cloth(c, m, m + w, 0, 0.95, 0.95);
        m += w + 0.15;
      } else if (h < 0.55) {
        // A shirt: its sleeves out, its body below.
        cloth(c, m, m + 0.56, 0, 0.22, 0.62);
        cloth(c, m + 0.11, m + 0.45, 0.22, 0.62, 0.62);
        m += 0.7;
      } else if (h < 0.8) {
        // Trousers: the waistband, two legs.
        cloth(c, m, m + 0.42, 0, 0.14, 0.9);
        cloth(c, m, m + 0.19, 0.14, 0.9, 0.9);
        cloth(c, m + 0.23, m + 0.42, 0.14, 0.9, 0.9);
        m += 0.58;
      } else {
        // A towel.
        cloth(c, m, m + 0.42, 0, 0.6, 0.6);
        m += 0.56;
      }
    }
  }
  b.anchor = null;
}

/**
 * Washing hung out: across the street from window to window between two facing houses,
 * away from the square (whose bunting is there), most in the south, now and then in the
 * old stone and brick towns; and anywhere, in a deep yard before a house, on a line from
 * its wall out toward the road on two posts, so the washing faces the street.
 */
function laundry(b: SolidBuilder, t: Town, houses: House[]): void {
  if (t.style === 'hut') return;
  const odds = t.style === 'south' ? 0.6 : t.style === 'stone' || t.style === 'brick' ? 0.3 : 0;
  const reach = t.city ? 80 : t.plazaHalf + 14;
  const front = (s: number, d: number) =>
    houses.find((h) => h.s === s && h.d0 + 1 < d && h.d1 - 1 > d && h.near < t.front + 1.5);
  if (odds > 0)
    for (let d = t.d - t.half + 12; d < t.d + t.half - 12; d += 17) {
      const k = Math.round(d * 3) + t.seed;
      if (Math.abs(d - t.d) < reach + 6 || hash2(k, 41) > odds) continue;
      const dl = d + 6 * (hash2(k, 42) - 0.5);
      const left = front(-1, dl);
      const right = front(1, dl);
      if (!left || !right) continue;
      washingLine(
        b,
        dl,
        -(left.near - 0.1),
        right.near - 0.1,
        left.base + 3.9 + 0.4 * hash2(k, 43),
        right.base + 3.9 + 0.4 * hash2(k, 44),
        k,
        3.2,
      );
    }
  // In the yards.
  for (const h of houses) {
    const yard = h.near - t.front;
    const k = Math.round(h.d0 * 5) + t.seed;
    if (yard < 5 || h.stilts || hash2(k, 51) > 0.45) continue;
    const d = hash2(k, 52) < 0.5 ? h.d0 + 1.2 : h.d1 - 1.2;
    const len = Math.min(6, yard - 2.5);
    const L0 = h.s * (h.near - 0.6);
    const L1 = h.s * (h.near - 0.6 - len);
    const g0 = b.ground(d, L0);
    const g1 = b.ground(d, L1);
    const post = { colour: PAL.wood, id: BUNTING_ID };
    frustum(b, d, L0, 0.05, 0.04, g0 - 0.2, g0 + 2.15, post);
    frustum(b, d, L1, 0.05, 0.04, g1 - 0.2, g1 + 2.15, post);
    washingLine(b, d, L0, L1, g0 + 2.05, g1 + 2.05, k, 0);
  }
}

/** A stone bridge over each river: arched faces, parapets, their copings. */
export function buildBridges(b: SolidBuilder, places: Places): void {
  for (const r of places.rivers) {
    const arches = Math.max(1, Math.round((2 * r.half) / (r.canal ? 9 : 8)));
    for (const s of [-1, 1]) {
      const c = riverCentre(r, s * DECK_M);
      const a0 = c - r.half - BANK_M - 2.5;
      const a1 = c + r.half + BANK_M + 2.5;
      const span = (2 * r.half) / arches;
      // Arches half in the water, as old bridges stand: the crown under the deck.
      const crown = -0.7;
      const spring = -r.depth - 0.5;
      const bottom = (d: number) => {
        const x = d - (c - r.half);
        if (x < 0 || x > 2 * r.half) {
          // On the banks: the abutment, down into the land.
          return Math.min(0, b.ground(d, s * (DECK_M + 0.6))) - 0.6;
        }
        const k = Math.min(arches - 1, Math.floor(x / span));
        const t = (x - (k + 0.5) * span) / (span * 0.42);
        if (Math.abs(t) >= 1) return -r.depth - 0.8; // a pier
        return spring + (crown - spring) * Math.sqrt(1 - t * t);
      };
      const face = [];
      for (let d = a0; d <= a1 + 0.01; d += 0.4)
        face.push({ d, lat: s * DECK_M, lo: bottom(d), hi: 1.05 });
      b.strip(face, PAL.masonry, BRIDGE_ID, MATERIAL.masonry, true);
      const inner = s * (DECK_M - 0.45);
      b.strip(
        [
          { d: a0, lat: inner, lo: -0.1, hi: 1.05 },
          { d: a1, lat: inner, lo: -0.1, hi: 1.05 },
        ],
        PAL.masonry,
        BRIDGE_ID,
        MATERIAL.masonry,
        true,
      );
      b.top(a0, a1, inner, s * DECK_M, 1.05, PAL.trim, BRIDGE_ID + 1);
      // A post at each end of the parapet, a little taller, capped.
      for (const e of [a0, a1]) {
        const out = s * (DECK_M + 0.12);
        const into = s * (DECK_M - 0.6);
        box(b, e - 0.35, e + 0.35, into, out, -0.4, 1.4, {
          colour: PAL.masonry,
          id: BRIDGE_ID + 2,
          material: MATERIAL.masonry,
        });
        box(b, e - 0.45, e + 0.45, into - s * 0.1, out + s * 0.1, 1.4, 1.55, {
          colour: PAL.trim,
          id: BRIDGE_ID + 3,
        });
      }
    }
  }
}

// --- What stands in them --------------------------------------------------------------------

const BANK_TREES: Record<TownStyle, SpriteKind[]> = {
  brick: ['willow', 'poplar', 'willow'],
  stone: ['tree', 'oak', 'willow'],
  south: ['poplar', 'cypress', 'tree'],
  chalet: ['pine', 'tree', 'birch'],
  nordic: ['birch', 'pine', 'birch'],
  adobe: ['palm', 'tree', 'palm'],
  east: ['cherry', 'willow', 'tree'],
  hut: ['palm', 'banana', 'kapok'],
};

const SQUARE_TREES: Record<TownStyle, SpriteKind> = {
  brick: 'tree',
  stone: 'oak',
  south: 'cypress',
  chalet: 'tree',
  nordic: 'birch',
  adobe: 'palm',
  east: 'cherry',
  hut: 'palm',
};

/**
 * The course's drawings with the towns and rivers taken into account: nothing grows in a
 * street or in the water; trees along the banks, a boat on them, trees, benches and café
 * umbrellas on the squares, flowers in the front gardens.
 */
export function placeScenery(
  course: Course,
  places: Places,
  has: (k: string) => boolean,
): Placed[] {
  const kept = course.scenery.filter(
    (p) =>
      p.kind === 'sign' ||
      p.kind === 'arch' ||
      p.kind === 'milestone' ||
      (p.lift ?? 0) > 3 ||
      !builtOver(places, p.d, p.lateral, 4),
  );
  const add: Placed[] = [];
  const put = (p: Placed) => {
    if (has(p.kind) && p.d > course.origin - 20 && p.d < course.length) add.push(p);
  };
  for (const r of places.rivers) {
    const style = townStyle(lookAt(course, r.d)) ?? 'stone';
    const kinds = BANK_TREES[style];
    for (let lat = 9; lat < 420; lat += 11 + lat * 0.08)
      for (const s of [-1, 1])
        for (const bank of [-1, 1]) {
          const h = (k: number) =>
            hash2(Math.round(lat * 10) + s * 7 + bank * 3, 300 + k + Math.round(r.d));
          if (h(0) > (r.canal ? 0.45 : 0.6)) continue;
          const L = s * (lat + 6 * h(1));
          const d = riverCentre(r, L) + bank * (r.half + 2.2 + 2.5 * h(2));
          if (townAt(places, d) && Math.abs(L) < 80) continue;
          put({
            d,
            kind: kinds[Math.floor(h(3) * kinds.length)],
            size: 0.75 + 0.45 * h(4),
            lateral: L,
          });
        }
    if (has('boat') && !r.dry) {
      const L = (hash2(Math.round(r.d), 9) < 0.5 ? -1 : 1) * (22 + 40 * hash2(Math.round(r.d), 10));
      put({ d: riverCentre(r, L) + 0.3 * r.half, kind: 'boat', size: 0.5, lateral: L });
    }
  }
  for (const t of places.towns) {
    const s = t.plazaSide;
    const rnd = (k: number) => hash2(t.seed, 600 + k);
    const tree = SQUARE_TREES[t.style];
    for (let k = -2; k <= 2; k++) {
      const d = t.d + (k * t.plazaHalf) / 2.4;
      put({ d, kind: tree, size: 0.7, lateral: s * (t.front + t.plazaDepth - 3.5) });
      if (Math.abs(k) === 2) put({ d, kind: tree, size: 0.65, lateral: s * (t.front + 3) });
    }
    // Smoke from a chimney or two: someone is cooking.
    const ground = (d: number, lat: number) => groundAt(course, places, d, lat);
    townHouses(course, places, t, ground)
      .filter(
        (h, k) =>
          h.chimney &&
          hash2(t.seed + k, 77) < (t.style === 'chalet' || t.style === 'nordic' ? 0.6 : 0.35),
      )
      .forEach((h, k) => {
        const c = chimneyTop(h);
        put({
          d: c.d,
          kind: SMOKE as Placed['kind'],
          size: 0.8 + 0.4 * hash2(t.seed + k, 78),
          lateral: c.lat,
          // (a little over the pot: at it, the card's foot is in the chimney and is hidden)
          lift: c.up - ground(c.d, c.lat) + 1.2,
        });
      });
    put({ d: t.d - 8, kind: 'bench', size: 1, lateral: s * (t.front + 1.5) });
    put({ d: t.d + 9, kind: 'bench', size: 1, lateral: s * (t.front + 1.5) });
    if (t.style === 'south' || t.style === 'adobe' || t.city)
      for (let k = 0; k < 4; k++)
        put({
          d: t.d - t.plazaHalf * 0.5 + k * 5.5,
          kind: 'umbrella',
          size: 0.9,
          lateral: s * (t.front + 7 + 3 * rnd(k)),
        });
    put({ d: t.d + t.plazaHalf * 0.6, kind: 'cart', size: 0.8, lateral: s * (t.front + 9) });
    put({ d: t.d - t.half * 0.4, kind: 'mailbox', size: 0.6, lateral: -s * (ROAD_HALF_M + 1.6) });
    put({ d: t.d + t.half * 0.3, kind: 'cat', size: 1, lateral: -s * (t.front - 0.8) });
    // Race day: fans along the pavements near the square (all through a city's centre),
    // a flag or two among them.
    const reach = t.city ? 90 : t.plazaHalf + 25;
    for (let k = 0; k < (t.city ? 26 : 12); k++) {
      const side = rnd(70 + k) < 0.5 ? -1 : 1;
      const lat = side * (ROAD_HALF_M + 1.4 + 1.6 * rnd(90 + k));
      put({
        d: t.d - reach + 2 * reach * rnd(110 + k),
        kind: rnd(130 + k) < 0.85 ? 'fan' : 'flag',
        size: (rnd(130 + k) < 0.85 ? 0.85 : 0.5) + 0.25 * rnd(150 + k),
        lateral: lat,
      });
    }
    if (!t.city)
      for (let k = 0; k < 14; k++) {
        const side = rnd(40 + k) < 0.5 ? -1 : 1;
        put({
          d: t.d - t.half + 2 * t.half * rnd(20 + k),
          kind: 'flowers',
          size: 0.8,
          lateral: side * (t.front - 1.2),
        });
      }
  }
  return [...kept, ...add.filter((p) => !onSideRoad(course, p.d, p.lateral, 1))].sort(
    (a, b) => a.d - b.d,
  );
}
