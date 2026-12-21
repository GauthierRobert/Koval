/**
 * What the built parts of the WebGL prototype share: the palette's layout, the integer hash
 * the shaders repeat bit for bit, and `SolidBuilder`, which lays flat-coloured geometry
 * (hedges, fences, houses, bridges) in the road's own coordinates. Pure: no WebGL.
 */
import { Course, elevationAt, lateralAt } from '../sketch/sketch-course';

/** The palette's columns (one row per look), shared with the shaders (`PALETTE_GLSL`). */
export const PAL = {
  open: 0,
  slopes: 6,
  rock: 10,
  snow: 13,
  verge: 15,
  road: 16,
  haze: 17,
  water: 18,
  shore: 19,
  redTip: 20,
  wire: 21,
  paint: 22,
  hedge: 23,
  rows: 24,
  wood: 29,
  stone: 30,
  steel: 31,
  blooms: 32,
  cobble: 36,
  sky: 37,
  rut: 38,
  hedgeDark: 39,
  // The country's towns (see gl-places): a river, house walls, roofs and their details.
  river: 40,
  walls: 41,
  roofs: 47,
  shutters: 50,
  glass: 52,
  door: 53,
  trim: 54,
  masonry: 55,
  pavement: 56,
  timber: 57,
  garden: 58,
  /** Bunting over the streets: four flag colours. */
  bunting: 59,
  width: 64,
} as const;

/**
 * A creeper (over a wall, up a house front): painted as a hedge, kept to the lens (it is
 * low). Its material says what flowers on it (`BLOSSOM`; 0: leaves only).
 */
export const CREEPER_ID = 9000;
export const BLOSSOM = { bougainvillea: 1, wisteria: 2, roses: 3 } as const;
/** A fern's fronds, in the creepers' paint (its u runs -1..1 across the frond, 0 on the rib). */
export const FERN = 4;

export const PALETTE_GLSL = Object.entries(PAL)
  .map(([k, v]) => `const int PAL_${k.toUpperCase()} = ${v};`)
  .join('\n');

/**
 * How a solid's surface is drawn (the solid shader's materials): a plain wash, a house front
 * with its windows and door (and shutters), a tiled roof, coursed stone, wooden planks (with
 * windows).
 */
export const MATERIAL = {
  plain: 0,
  facade: 1,
  roof: 2,
  masonry: 3,
  planks: 4,
  facadeShutters: 5,
  /** A front with shops on the ground floor (big windows under a striped awning). */
  shop: 6,
  shopShutters: 7,
  /** Inside a tunnel: darker the deeper in (the vertex's `k`: metres from the nearer mouth). */
  tunnel: 8,
  /** East: a frame of dark wood over white plaster, lattices below and paper screens above. */
  frame: 9,
  /** Earth plaster: few small deep windows, rounded doors. */
  adobe: 10,
  /** Woven cane walls, open windows without glass. */
  cane: 11,
  /** A thatched roof, its eave a shaggy fringe. */
  thatch: 12,
  /** Brick, each house its own, many limewashed (the Low Countries). */
  brick: 13,
  /** A brick front with shops on the ground floor. */
  shopBrick: 14,
  /** A chalet: white plaster on the ground floor, dark boards above. */
  chalet: 15,
} as const;

function mixu(x: number): number {
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}

/** 0..1 from two integers, bit for bit as `hash2` in GLSL. */
export function hash2(a: number, b: number): number {
  return (
    (mixu((Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca77)) >>> 0) >>> 8) / 16777216
  );
}

/** An integer from a string (a place's name), for seeding. */
export function hashText(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 1;
}

export const HASH_GLSL = /* glsl */ `
uint mixu(uint x) {
  x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u;
  return x;
}
float hash2(int a, int b) {
  return float(mixu(uint(a) * 0x9e3779b1u ^ uint(b) * 0x85ebca77u) >> 8u) / 16777216.0;
}
`;

/** Index into `course.looks` at ride distance `d`. */
export function lookIndexAt(course: Course, d: number): number {
  const zones = course.zones;
  if (!zones.length) return 0;
  let lo = 0;
  let hi = zones.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (zones[mid].from <= d) lo = mid;
    else hi = mid - 1;
  }
  return zones[lo].look;
}

/**
 * Floats per solid vertex: d, drift, elevation, lateral | height, look, colour, id |
 * u, v (metres across and up the surface), material, the surface's width (windows are
 * spread over it) | the land's part of the height (far off the land settles, what is built
 * on it keeps its own height), a house wall's height under the eaves, metres into a tunnel, -.
 */
export const SOLID_FLOATS = 16;

export interface SolidMesh {
  vertices: Float32Array;
  indices: Uint32Array;
}

/** A corner of a solid: where (ride distance, lateral), how high over the road's level, its u/v. */
export interface Corner {
  d: number;
  lat: number;
  up: number;
  u?: number;
  v?: number;
  /** The land's part of `up` (default: the builder's `landPart`). */
  g?: number;
  /** Metres into a tunnel from its nearer mouth (the tunnel material darkens with it). */
  k?: number;
}

export interface Paint {
  colour: number;
  id: number;
  material?: number;
  width?: number;
  /**
   * A house wall's height under its eaves, for the eaves' shadow; on a roof, the length of
   * its slope from the eave to the ridge (0: neither).
   */
  eave?: number;
}

const WIRE_ID = 9006;
const BUNTING_ID = 9030;
/** Shadows lie this far over the land (the ground mesh is its height sampled every few metres). */
const SHADOW_LIFT_M = 0.12;

/** The id of a tree crown's shadow (the shadow pass lets sunlight through its leaves). */
export const CANOPY_SHADOW_ID = 2;

/**
 * The shadows of the trees' crowns (`canopies`: d, lateral, crown height, radius, four by
 * four), laid on the land along the sun: each crown's ball thrown as a lumpy ellipse, longer
 * the lower the sun, onto `shadows`.
 */
export function castCanopies(
  shadows: SolidBuilder,
  canopies: readonly number[],
  sun: readonly [number, number, number],
): void {
  const [lx, ly, lz] = sun;
  if (ly <= 0.05) return;
  const flat = Math.hypot(lx, lz) || 1;
  // Along the sun on the ground (d, lateral), and across it.
  const ud = lz / flat;
  const ul = lx / flat;
  const stretch = Math.min(1.6, 1 / ly) * 0.8;
  shadows.anchor = null;
  for (let n = 0; n + 3 < canopies.length; n += 4) {
    const [d, lat, hc, r] = [canopies[n], canopies[n + 1], canopies[n + 2], canopies[n + 3]];
    if (d < shadows.course.origin || d > shadows.course.length) continue;
    const foot = shadows.ground(d, lat);
    const k = Math.min(hc / ly, hc * 2.2);
    const cd = d - lz * k;
    const cl = lat - lx * k;
    const corners: Corner[] = [];
    const seed = Math.round(d * 7.3) + Math.round(lat * 3.1) * 131;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const lump = r * (0.86 + 0.28 * hash2(seed, i));
      const along = Math.cos(a) * lump * stretch;
      const across = Math.sin(a) * lump;
      const pd = cd + ud * along - ul * across;
      const pl = cl + ul * along + ud * across;
      const up = Math.max(shadows.ground(pd, pl), foot - 4) + SHADOW_LIFT_M;
      corners.push({ d: pd, lat: pl, up, g: up });
    }
    shadows.poly(corners, { colour: 0, id: CANOPY_SHADOW_ID });
  }
}

/** Lays flat-coloured geometry along a course; heights are drawn metres over the road's level. */
export class SolidBuilder {
  private v: number[] = [];
  private i: number[] = [];
  /** The land's part of the heights of what is being built (a house's foundation). */
  landPart = 0;
  /**
   * Where the road's bend and rise are taken for what is being built (null: at each corner).
   * A building is set down whole at its middle, along the road's tangent there, so its walls
   * stay flat and upright where a hedge or a parapet follows every bend.
   */
  anchor: number | null = null;
  /**
   * Where the shadows go, and the sun's direction (lateral, up, forward; toward the sun):
   * every face but the wires lays its outline on the ground along it.
   */
  shadow: SolidBuilder | null = null;
  sun: readonly [number, number, number] = [0, 1, 0];
  constructor(
    readonly course: Course,
    private readonly driftOrigin: number,
    /** The land's height at a place (over the road's level), as the ground mesh has it. */
    readonly ground: (d: number, lat: number) => number,
  ) {}

  vertex(c: Corner, p: Paint): number {
    const course = this.course;
    const at = this.anchor ?? c.d;
    // Anchored: the road's line is its tangent at the anchor (planar walls, along the road).
    const drift =
      this.anchor === null
        ? lateralAt(course, c.d)
        : lateralAt(course, at) +
          (lateralAt(course, at + 0.5) - lateralAt(course, at - 0.5)) * (c.d - at);
    this.v.push(
      c.d - course.origin,
      drift - this.driftOrigin,
      elevationAt(course, at),
      c.lat,
      c.up,
      lookIndexAt(course, at),
      p.colour,
      p.id,
      c.u ?? 0,
      c.v ?? 0,
      p.material ?? 0,
      p.width ?? 0,
      c.g ?? this.landPart,
      p.eave ?? 0,
      c.k ?? 0,
      0,
    );
    return this.v.length / SOLID_FLOATS - 1;
  }

  /** A flat polygon (convex, corners in order), as a fan. */
  poly(corners: Corner[], p: Paint): void {
    if (corners.length < 3) return;
    this.cast(corners, p);
    const first = this.vertex(corners[0], p);
    for (let n = 1; n < corners.length; n++) this.vertex(corners[n], p);
    for (let n = 1; n < corners.length - 1; n++) this.i.push(first, first + n, first + n + 1);
  }

  /**
   * A standing strip through points (d, lateral), each with a bottom and a top height over
   * the land: a hedge, a rail, a wall's face. `absolute`: heights over the road's level.
   */
  strip(
    pts: { d: number; lat: number; lo: number; hi: number }[],
    colour: number,
    id: number,
    material = 0,
    absolute = false,
  ): void {
    if (pts.length < 2) return;
    const first = this.v.length / SOLID_FLOATS;
    const paint = { colour, id, material };
    let u = 0;
    let last: [Corner, Corner] | null = null;
    pts.forEach((p, n) => {
      if (n) u += Math.hypot(p.d - pts[n - 1].d, p.lat - pts[n - 1].lat);
      const ground = absolute ? 0 : this.ground(p.d, p.lat);
      const lo = { d: p.d, lat: p.lat, up: ground + p.lo, u, v: p.lo, g: ground };
      const hi = { d: p.d, lat: p.lat, up: ground + p.hi, u, v: p.hi, g: ground };
      this.vertex(lo, paint);
      this.vertex(hi, paint);
      if (last) this.cast([last[0], lo, hi, last[1]], paint);
      last = [lo, hi];
    });
    for (let n = 0; n < pts.length - 1; n++) {
      const a = first + n * 2;
      this.i.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  }

  /** A flat band lying at height `up` between two laterals: a wall's top. */
  top(
    d0: number,
    d1: number,
    lat0: number,
    lat1: number,
    up: number,
    colour: number,
    id: number,
  ): void {
    this.poly(
      [
        { d: d0, lat: lat0, up },
        { d: d0, lat: lat1, up },
        { d: d1, lat: lat1, up },
        { d: d1, lat: lat0, up },
      ],
      { colour, id },
    );
  }

  /**
   * The shadow of a flat face: each corner slides down the sun's ray to the land (from its
   * height over its own footing), and the land's height is taken where it lands. Shadows of
   * one thing overlap; the shadow pass keeps the darkest, so they never darken twice.
   */
  private cast(corners: Corner[], p: Paint): void {
    const shadow = this.shadow;
    // Wires and bunting are too thin to cast a shadow worth drawing: theirs read as tears.
    if (!shadow || p.id === WIRE_ID || p.id === BUNTING_ID || p.id === BUNTING_ID + 1) return;
    const [lx, ly, lz] = this.sun;
    const out = corners.map((c): Corner => {
      // (never longer than a long evening shadow: a tall thing over a valley, or a low sun,
      // would throw it hundreds of metres, a dark wedge to the horizon)
      const k = Math.min(60, Math.max(0, c.up - (c.g ?? this.landPart)) / ly);
      const d = c.d - lz * k;
      const lat = c.lat - lx * k;
      const up = this.ground(d, lat) + SHADOW_LIFT_M;
      return { d, lat, up, g: up };
    });
    shadow.anchor = this.anchor;
    shadow.poly(out, { colour: 0, id: 1 });
  }

  build(): SolidMesh {
    return { vertices: new Float32Array(this.v), indices: new Uint32Array(this.i) };
  }
}
