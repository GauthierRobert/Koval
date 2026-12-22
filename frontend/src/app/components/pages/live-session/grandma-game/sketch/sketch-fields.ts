/**
 * The painted ground of one road strip: a patchwork of fields either side (some planted in
 * long rows: bulbs, vines, lavender), hedges between them, water where the route runs along
 * some, the grass verge and the road, in watercolour tones that pale toward the horizon.
 * Each strip is opaque, so painting them far to near also hides what lies beyond a crest.
 *
 * Everything with a place on the land (field borders, rows, hedges, glints on the water)
 * is fixed to road distances and lateral metres, never to the strips: strips lengthen with
 * distance and are cut at new places as the camera moves, and nothing may jump when they do.
 */
import { ROAD_HALF_M, Terrain } from './sketch-course';
import type { FillBatch } from './sketch-batch';
import { hash, mix, noise1 } from './sketch-ink';
import { LAND_FROM_M, VERGE_M } from './sketch-land';
import type { Look } from './sketch-looks';
import { Slice } from './sketch-projection';

/** Field borders fall on multiples of the longest strip (24 m): they never jump as strips change. */
export const FIELD_M = 120;
export const INNER_M = 26;
const HAZE_STEPS = 32;
/** Beyond this the fields are one tone a side: the bands would be a pixel wide. */
export const DETAIL_M = 620;
/** Rows: a planted row and the bare strip beside it, metres. */
export const ROW_M = 1.5;
export const ROW_GAP_M = 0.9;
/** Rows closer than this many px across are painted as their blended colour instead. */
export const ROW_MIN_PX = 1.6;
export const HEDGE_GONE_M = 520;
/** Width of a polder ditch, metres. */
const DITCH_M = 0.9;
/** A ditch shorter than this (between the road and a canal close by) is not dug. */
const DITCH_MIN_M = 8;
/** The earth of a ditch's bank, in shade. */
const DITCH_BANK = '#3f5a4a';
const GLINT_EVERY_M = 5;
const STROKE_EVERY_M = 3;
const STROKES_GONE_M = 180;
/** The full landscape: brush marks farther off and farther out, and flowers in the meadows. */
const RICH_STROKES_GONE_M = 330;
const BLOOM_EVERY_M = 2;
const BLOOMS_GONE_M = 150;
const BLOOM_MOST_PX = 2.2;
/** A drift of flowers is this long, metres, and this share of them are there. */
const BLOOM_PATCH_M = 36;
const BLOOM_PATCHES = 0.6;
const GLINT_GONE_M = 420;

/** The road is drawn in full up to the first distance, and not at all past the second. */
const ROAD_CLEAR_M = 320;
const ROAD_GONE_M = 620;

/** How much of the road shows at depth `z`: 1 near, fading to 0 where it is a mere thread. */
export function roadVisibility(z: number): number {
  return Math.min(1, Math.max(0, (ROAD_GONE_M - z) / (ROAD_GONE_M - ROAD_CLEAR_M)));
}

const TONES = new Map<string, string>();

/** `base` as seen `step` hazes away. Cached: few distinct tones. */
function tone(base: string, step: number, haze: string): string {
  const key = `${base}|${step}|${haze}`;
  let value = TONES.get(key);
  if (!value) {
    value = mix(base, haze, (step / HAZE_STEPS) * 0.72);
    if (TONES.size > 4000) TONES.clear();
    TONES.set(key, value);
  }
  return value;
}

/** The ground colour where the road meets the hills. */
export function farGround(look: Look): string {
  return tone(look.open[0], HAZE_STEPS, look.haze);
}

/** Painting order of the ground's parts, bottom first (see `FillBatch`). */
export enum GroundLayer {
  Base,
  FarRight,
  Fields,
  RowSoil,
  RowFlowers,
  Water,
  Shore,
  BankShadow,
  Glints,
  Hedge,
  Bushes,
  HedgeLight,
  Strokes,
  Blooms,
  Verge,
  Road,
  Lanes,
  Shoulders,
}
export const GROUND_LAYERS = GroundLayer.Shoulders + 1;

function paletteOf(look: Look, terrain: Terrain): string[] {
  if (terrain === Terrain.Snow) return look.snow;
  if (terrain === Terrain.Rock) return look.rock;
  return terrain === Terrain.Slopes ? look.slopes : look.open;
}

export interface Screen {
  width: number;
  height: number;
  dpr: number;
  drawM: number;
  /** Seconds of riding: the water glints. */
  time: number;
  /** The full landscape (the renderer's `Detail.rich`). */
  rich?: boolean;
  /**
   * How dark the shadows of the clouds passing over the land are, 0 to 1 (0: none, as
   * under an overcast sky, where the whole land is in shade). See `cloudShadeAt`.
   */
  cloudShadows?: number;
}

/** A cloud's shadow on the land is about this long along the road, metres. */
const CLOUD_SHADOW_M = 150;
/** The wind moves them over the land toward the camera, m/s. */
const CLOUD_WIND_MS = 7;
/** Shade colour, and how far a full shadow takes the land toward it. */
const CLOUD_SHADE = '#36445e';
const CLOUD_DARK = 0.2;
/** Shadows come in this many tones: the land's colours stay few (they are cached). */
const CLOUD_TONES = 4;

/**
 * How deep in a cloud's shadow the land `d` metres along the road lies at `time` seconds,
 * 0 (sunlit) to 1, in whole tones: most of the land is in the sun, now and then a shadow
 * a hundred metres long or more sweeps toward the riders. Pure.
 */
export function cloudShadeAt(d: number, time: number): number {
  const n =
    noise1((d + time * CLOUD_WIND_MS) / CLOUD_SHADOW_M, 7) * 0.7 +
    noise1((d + time * CLOUD_WIND_MS) / (CLOUD_SHADOW_M * 0.37), 11) * 0.3;
  const t = Math.min(1, Math.max(0, (n - 0.22) / 0.3));
  return Math.round(t * (CLOUD_TONES - 1)) / (CLOUD_TONES - 1);
}

const SHADED = new Map<string, string>();

/** `color` in a cloud's shadow of depth `depth` (one of `CLOUD_TONES`). Cached. */
function shaded(color: string, depth: number): string {
  if (depth <= 0) return color;
  const key = `${color}|${depth}`;
  let value = SHADED.get(key);
  if (!value) {
    value = mix(color, CLOUD_SHADE, depth * CLOUD_DARK);
    if (SHADED.size > 4000) SHADED.clear();
    SHADED.set(key, value);
  }
  return value;
}

/** Which field a point belongs to, along the road: `band` 0 by the road, 1 beyond. */
export function fieldIndex(d: number, side: number, band: number): number {
  return Math.floor((d + side * 48 + band * 24) / FIELD_M);
}

/** The row colour of a field, or null for a plain one. */
export function rowsOf(look: Look, index: number, side: number): string | null {
  const rows = look.rows;
  if (!rows) return null;
  const h = hash(Math.floor(hash(index * 7919 + side * 31) * 2147483647));
  if (h >= rows.share) return null;
  return rows.colors[Math.floor((h / rows.share) * rows.colors.length) % rows.colors.length];
}

/** Both sides of the road, as the bits of a mask: the left one, the right one. */
export const LEFT = 1;
export const RIGHT = 2;
export const BOTH = LEFT | RIGHT;

export function sideBit(side: number): number {
  return side < 0 ? LEFT : RIGHT;
}

/** The colours of a strip's fields, as far away as it is. */
export interface StripTones {
  palette: string[];
  /** `color` in the haze of the strip's distance. */
  paint(color: string): string;
  /** A field's own colour: `band` 0 by the road, 1 beyond. */
  baseOf(side: number, band: number): string;
}

export function stripTones(far: Slice, screen: Screen, look: Look): StripTones {
  const step = Math.min(HAZE_STEPS, Math.floor((far.z / screen.drawM) * 1.25 * HAZE_STEPS));
  const palette = paletteOf(look, far.terrain);
  const strength = screen.cloudShadows ?? 0;
  // Far off a shadow is a thinner veil: the haze lies over it.
  const depth =
    strength > 0 ? cloudShadeAt(far.d, screen.time) * strength * (1 - step / HAZE_STEPS) : 0;
  const shade = Math.round(depth * (CLOUD_TONES - 1) * 2) / ((CLOUD_TONES - 1) * 2);
  return {
    palette,
    paint: (color) => tone(shaded(color, shade), step, look.haze),
    baseOf: (side, band) =>
      palette[
        Math.floor(hash(fieldIndex(far.d, side, band) * 31 + side * 7 + band * 3) * palette.length)
      ],
  };
}

/**
 * Paints the strip between `far` and `near`. `raised`: the sides where the land stands
 * higher than the road (see `sketch-land`): there the strip stops just past the verge, and
 * the raised land is painted over it afterwards (`RaisedLand`).
 */
export function drawGround(
  out: FillBatch,
  far: Slice,
  near: Slice,
  screen: Screen,
  look: Look,
  raised = 0,
): void {
  const { width: W, height: H, dpr } = screen;
  // Whole device pixels: neighbouring strips then meet without a seam.
  const snap = (y: number) => Math.round(y * dpr) / dpr;
  const top = Math.max(0, snap(far.y));
  const bottom = Math.min(H, snap(near.y));
  if (bottom <= top) return;
  const { paint, baseOf } = stripTones(far, screen, look);
  const field = (side: number, band: number) => paint(baseOf(side, band));
  const flat = BOTH & ~raised;
  /** How far the flat ground goes on a raised side: a little under the land that covers it. */
  const edge = LAND_FROM_M + 1;
  // The sides of the strip at screen height `y`. The nearest strip ends far below the
  // screen and is cut at its edge: its sides are taken there, not at its off-screen end.
  const span = near.y - far.y;
  const at = (y: number) => {
    const t = span > 0 ? (y - far.y) / span : 0;
    return { x: far.x + (near.x - far.x) * t, s: far.s + (near.s - far.s) * t };
  };
  // Fields are flat rows of whole pixels; what has slanted sides (the road, its verge) keeps
  // its exact height and starts a pixel inside the strip beyond (over that strip's own road,
  // so no seam shows): its edges stay smooth lines far away.
  const y0 = Math.max(0, snap(Math.min(far.y, top) - 1));
  const up = at(y0);
  const down = at(Math.min(H, near.y));
  const y1 = Math.min(H, near.y);
  const band = (from: number, to: number) => [
    up.x + from * up.s,
    up.x + to * up.s,
    down.x + from * down.s,
    down.x + to * down.s,
  ];
  const water = look.water;
  const sea = water && water.to === null ? water.side : 0;
  const vis = roadVisibility(far.z);
  // The far field on the left reaches just past the middle of the road, under the right one:
  // no pixel is painted twice where a full-width band would be.
  out.quad(
    GroundLayer.Base,
    sea === -1 ? paint(water!.color) : field(-1, 1),
    1,
    raised & LEFT
      ? [up.x - edge * up.s, up.x + 2, down.x - edge * down.s, down.x + 2]
      : [-1, up.x + 2, -1, down.x + 2],
    top,
    bottom,
  );
  // The far field on the right is laid over the left one: one layer up.
  out.quad(
    GroundLayer.FarRight,
    sea === 1 ? paint(water!.color) : field(1, 1),
    1,
    raised & RIGHT
      ? [up.x, up.x + edge * up.s, down.x, down.x + edge * down.s]
      : [up.x, W + 1, down.x, W + 1],
    top,
    bottom,
  );
  if (vis <= 0) return;
  const open = far.terrain === Terrain.Open;
  if (far.z < DETAIL_M) {
    // The fields along the road fade into the one tone a side before they stop.
    const fade = Math.min(1, (DETAIL_M - far.z) / 120);
    for (const side of [-1, 1]) {
      if (sea === side) continue;
      if (raised & sideBit(side)) continue;
      const inner = side < 0 ? band(-INNER_M, 0) : band(0, INNER_M);
      out.quad(GroundLayer.Fields, field(side, 0), fade, inner, y0, y1);
      const crop = open ? rowsOf(look, fieldIndex(far.d, side, 0), side) : null;
      if (crop) {
        const s = (up.s + down.s) / 2;
        drawRows(out, fade, side, crop, baseOf(side, 0), paint, band, s, y0, y1, look);
      }
    }
    if (water) {
      // The shore between the road and the water, then a canal's far bank.
      const s = water.side;
      const edge = (a: number, b: number) => (s < 0 ? band(-b, -a) : band(a, b));
      if (water.to !== null)
        out.quad(GroundLayer.Water, paint(water.color), fade, edge(water.from, water.to), y0, y1);
      out.quad(GroundLayer.Shore, paint(water.shore), fade, edge(0, water.from), y0, y1);
      // The bank's shadow on the water, a darker line along its edge.
      out.quad(
        GroundLayer.BankShadow,
        paint(mix(water.color, '#2f5a78', 0.28)),
        fade,
        edge(water.from, water.from + 0.6),
        y0,
        y1,
      );
      if (far.z < GLINT_GONE_M) drawGlints(out, far, near, screen, look, (up.s + down.s) / 2);
    }
    if (look.hedge && open && far.z < HEDGE_GONE_M) drawHedges(out, far, near, look, paint, flat);
    drawMarks(out, far, near, screen, look, flat);
  }
  // Far away the road thins to a thread and melts into the fields.
  const verge = ROAD_HALF_M + VERGE_M;
  if (far.terrain < Terrain.Rock)
    out.quad(GroundLayer.Verge, paint(look.verge), vis, band(-verge, verge), y0, y1);
  const road = far.cobbled ? look.cobble : look.road;
  out.quad(GroundLayer.Road, paint(road), vis, band(-ROAD_HALF_M, ROAD_HALF_M), y0, y1);
  if (!far.cobbled && far.z < ROAD_CLEAR_M) {
    const surface = look.surface ?? 'paved';
    if (surface === 'track' || surface === 'snow') {
      // A track: two ruts where the wheels run, and between them a crown of grass.
      const rut = paint(mix(road, surface === 'snow' ? '#7f9fb8' : '#7d6650', 0.3));
      for (const lane of [-1.15, 1.15])
        out.quad(GroundLayer.Lanes, rut, vis * 0.3, band(lane - 0.24, lane + 0.24), y0, y1);
      const tufts = look.tufts ?? 'grass';
      if (surface === 'track' && (tufts === 'grass' || tufts === 'tall')) {
        const crown = paint(mix(look.verge, road, 0.3));
        out.quad(GroundLayer.Shoulders, crown, vis * 0.45, band(-0.3, 0.3), y0, y1);
      }
    } else {
      // Where the wheels run, the road is worn a shade darker: one soft lane each way.
      const worn = paint(mix(road, '#a89a82', 0.22));
      for (const lane of [-1.3, 1.3])
        out.quad(GroundLayer.Lanes, worn, vis * 0.35, band(lane - 0.55, lane + 0.55), y0, y1);
    }
    // And the sandy shoulder along each edge.
    const sand = paint(mix(road, look.verge, 0.35));
    const a = vis * 0.7;
    out.quad(
      GroundLayer.Shoulders,
      sand,
      a,
      band(-ROAD_HALF_M - 0.35, -ROAD_HALF_M + 0.12),
      y0,
      y1,
    );
    out.quad(GroundLayer.Shoulders, sand, a, band(ROAD_HALF_M - 0.12, ROAD_HALF_M + 0.35), y0, y1);
  }
}

/** No lift: the marks of flat ground. */
const LEVEL = () => 0;

/**
 * The brush marks and the wild flowers of a strip's meadows, on the `sides` asked.
 * `lift(d, side, out)`: how high the land stands there, metres (raised land, see `sketch-land`).
 */
export function drawMarks(
  out: FillBatch,
  far: Slice,
  near: Slice,
  screen: Screen,
  look: Look,
  sides: number,
  lift: Lift = LEVEL,
): void {
  if (!sides || far.z >= DETAIL_M) return;
  const { palette, paint } = stripTones(far, screen, look);
  const sea = look.water && look.water.to === null ? look.water.side : 0;
  const rich = !!screen.rich;
  const rock = far.terrain === Terrain.Rock;
  if (far.z < (rich ? RICH_STROKES_GONE_M : STROKES_GONE_M) && far.terrain < Terrain.Snow)
    drawStrokes(out, far, near, look, paint, palette, sea, rock, rich, sides, lift);
  if (rich && look.blooms && far.z < BLOOMS_GONE_M && far.terrain <= Terrain.Slopes)
    drawBlooms(out, far, near, look, look.blooms, paint, sea, sides, lift);
}

export type Lift = (d: number, side: number, out: number) => number;

/**
 * Rows planted along the road in the field by it: long stripes of colour that run off to the
 * horizon, the strongest picture of the bulb fields. Too thin to draw, they blend.
 */
function drawRows(
  out: FillBatch,
  alpha: number,
  side: number,
  crop: string,
  base: string,
  paint: (c: string) => string,
  band: (from: number, to: number) => number[],
  s: number,
  y0: number,
  y1: number,
  look: Look,
): void {
  const from = ROAD_HALF_M + VERGE_M + 0.8;
  const wet = look.water && look.water.side === side ? look.water.from - 0.5 : INNER_M;
  const to = Math.min(INNER_M, wet);
  if (to <= from) return;
  const period = ROW_M + ROW_GAP_M;
  const px = ROW_GAP_M * s;
  // Between the rows, the leaves: the field's own green, darker. The flowers are a wash, not
  // a printed colour: a little of the green shows through them.
  const soil = mix(base, '#4f6b3a', 0.22);
  const flower = mix(crop, base, 0.16);
  const blend = mix(flower, soil, ROW_GAP_M / period);
  const whole = side < 0 ? band(-to, -from) : band(from, to);
  if (px < ROW_MIN_PX) {
    out.quad(GroundLayer.RowSoil, paint(blend), alpha, whole, y0, y1);
    return;
  }
  out.quad(GroundLayer.RowSoil, paint(soil), alpha, whole, y0, y1);
  const color = paint(flower);
  for (let a = from; a < to; a += period) {
    const b = Math.min(to, a + ROW_M);
    out.quad(GroundLayer.RowFlowers, color, alpha, side < 0 ? band(-b, -a) : band(a, b), y0, y1);
  }
}

/** Where a road distance `d` inside the strip lands on screen. */
export function inStrip(
  far: Slice,
  near: Slice,
  d: number,
): { x: number; y: number; s: number; flat: number } {
  // Screen position is linear in 1 / z between the strip's ends.
  const zf = far.z;
  const zn = Math.max(0.5, near.z);
  const z = Math.max(0.5, far.z - (far.d - d));
  const span = 1 / zn - 1 / zf || 1;
  const t = (1 / z - 1 / zf) / span;
  return {
    x: far.x + (near.x - far.x) * t,
    y: far.y + (near.y - far.y) * t,
    s: far.s + (near.s - far.s) * t,
    // Screen px a metre of ground along the road takes here: what lies flat is this thin.
    flat: Math.max(0, near.y - far.y) / span / (z * z),
  };
}

/**
 * A ditch between two fields: a strip of water lying flat on the ground, so drawn as the
 * ground is, between the two road distances of its banks (its ends converge on the vanishing
 * point like everything else), with a bright far edge where it catches the sky and the near
 * bank in shade. Far off it is a thread. It used to be an upright bar as tall as a third of
 * a metre standing there: near the camera, a light-blue rectangle floating on the grass.
 */
function drawDitch(
  out: FillBatch,
  far: Slice,
  near: Slice,
  d: number,
  side: number,
  from: number,
  to: number,
  alpha: number,
  water: string,
  light: string,
  bank: string,
): void {
  const a = inStrip(far, near, d + DITCH_M / 2);
  const b = inStrip(far, near, d - DITCH_M / 2);
  const ends = (p: { x: number; s: number }) => {
    const [u, v] = [p.x + side * from * p.s, p.x + side * to * p.s];
    return u < v ? [u, v] : [v, u];
  };
  const [fl, fr] = ends(a);
  const [nl, nr] = ends(b);
  const deep = b.y - a.y;
  if (!(deep > 1.4)) {
    const p = inStrip(far, near, d);
    const [l, r] = ends(p);
    out.rect(GroundLayer.Hedge, water, alpha, l, p.y - 0.7, r - l, 0.7);
    return;
  }
  out.quad(GroundLayer.Hedge, water, alpha, [fl, fr, nl, nr], a.y, b.y);
  // The far edge catches the sky; the near bank, a hand high, is in its own shade.
  const t = 0.22;
  const mid = [fl + (nl - fl) * t, fr + (nr - fr) * t, 0, 0];
  out.quad(GroundLayer.HedgeLight, light, alpha, [fl, fr, mid[0], mid[1]], a.y, a.y + deep * t);
  const lip = Math.max(0.8, deep * 0.16);
  const k = lip / deep;
  out.quad(
    GroundLayer.Bushes,
    bank,
    alpha * 0.8,
    [nl, nr, nl + (nl - fl) * k, nr + (nr - fr) * k],
    b.y,
    b.y + lip,
  );
}

/** Hedges between the fields: a dark band of bushes across each border inside the strip. */
function drawHedges(
  out: FillBatch,
  far: Slice,
  near: Slice,
  look: Look,
  paint: (c: string) => string,
  sides: number,
): void {
  const hedge = look.hedge!;
  const alpha = Math.min(1, (HEDGE_GONE_M - far.z) / 100);
  const dark = paint(hedge);
  const light = paint(mix(hedge, look.ditches ? '#ffffff' : '#e8f0c0', look.ditches ? 0.45 : 0.25));
  const bank = look.ditches ? paint(mix(hedge, DITCH_BANK, 0.6)) : dark;
  for (const side of [-1, 1]) {
    if (look.water && look.water.side === side && look.water.to === null) continue;
    if (!(sides & sideBit(side))) continue;
    for (const bandIndex of [0, 1]) {
      // Borders of this band's fields inside [near.d, far.d).
      const off = side * 48 + bandIndex * 24;
      const first = Math.ceil((near.d + off) / FIELD_M) * FIELD_M - off;
      for (let d = first; d < far.d; d += FIELD_M) {
        const p = inStrip(far, near, d);
        let from = bandIndex === 0 ? ROAD_HALF_M + VERGE_M + 0.6 : INNER_M;
        let to = bandIndex === 0 ? INNER_M : 120;
        // A border stops at the canal's bank and starts again on the other one.
        if (look.water?.side === side && look.water.to !== null) {
          if (bandIndex === 0) to = Math.min(to, look.water.from - 0.4);
          else from = Math.max(from, look.water.to + 0.4);
          if (to <= from) continue;
        }
        const thick = Math.max(1, 0.9 * p.s);
        const xa = p.x + side * from * p.s;
        const xb = p.x + side * to * p.s;
        const left = Math.min(xa, xb);
        const wide = Math.abs(xb - xa);
        if (look.ditches) {
          // A stub between the road and a canal a few metres off is no ditch: skip it.
          if (to - from < DITCH_MIN_M) continue;
          drawDitch(out, far, near, d, side, from, to, alpha, dark, light, bank);
          continue;
        }
        out.rect(GroundLayer.Hedge, dark, alpha, left, p.y - thick, wide, thick);
        if (p.s < 4) continue;
        // Near: the bushes' round tops, and the light on them.
        const r = 0.55 * p.s;
        for (let k = from + 0.6; k < Math.min(to, 60); k += 1.1) {
          const bx = p.x + side * k * p.s;
          const by = p.y - thick - r * (0.2 + hash(Math.round(d) * 7 + k * 13) * 0.5);
          out.disc(GroundLayer.Bushes, dark, alpha, bx, by, r);
        }
        const lit = Math.max(0.6, thick * 0.25);
        out.rect(GroundLayer.HedgeLight, light, alpha, left, p.y - thick, wide, lit);
      }
    }
  }
}

/** Light on the water: short bright strokes that come and go, fixed on the water. */
function drawGlints(
  out: FillBatch,
  far: Slice,
  near: Slice,
  screen: Screen,
  look: Look,
  s: number,
): void {
  const water = look.water!;
  const reach = water.to ?? water.from + 120;
  const fade = Math.min(1, (GLINT_GONE_M - far.z) / 120);
  // Thin bright dashes: rectangles, a fill each batch, rather than one stroke per glint.
  const thick = Math.max(0.6, Math.min(2.2, s * 0.06));
  const first = Math.ceil(near.d / GLINT_EVERY_M) * GLINT_EVERY_M;
  for (let d = first; d < far.d; d += GLINT_EVERY_M) {
    const p = inStrip(far, near, d);
    const k = Math.round(d / GLINT_EVERY_M);
    for (let j = 0; j < 3; j++) {
      const h = hash(k * 7 + j * 101);
      const lat = water.from + 1 + h * (Math.min(reach, water.from + 40) - water.from - 2);
      const len = (0.8 + hash(k * 3 + j) * 2.2) * p.s;
      const twinkle = 0.5 + 0.5 * Math.sin(screen.time * (1.4 + h) + h * 40);
      const x = p.x + water.side * lat * p.s;
      const a = fade * twinkle * 0.55;
      out.rect(GroundLayer.Glints, '#ffffff', a, x - len / 2, p.y - thick / 2, len, thick);
    }
  }
}

/** The shade of a crack in bare rock. */
const ROCK_MARK = '#4a4744';

/**
 * Brush marks in the meadows: short strokes of a darker green laid flat, fixed on the
 * ground. They give the plain fields a texture and, rushing past, the feeling of speed.
 * Bare rock has them too: without, a rocky hillside was a flat fill that looked unpainted.
 */
function drawStrokes(
  out: FillBatch,
  far: Slice,
  near: Slice,
  look: Look,
  paint: (c: string) => string,
  palette: readonly string[],
  sea: number,
  rock: boolean,
  rich: boolean,
  sides: number,
  lift: Lift,
): void {
  const gone = rich ? RICH_STROKES_GONE_M : STROKES_GONE_M;
  const fade = Math.min(1, (gone - far.z) / 60);
  const a = fade * (rock ? 0.36 : 0.3);
  // On bare rock the same marks are cracks and ledges, in the stone's own shade.
  const color = paint(mix(palette[0], rock ? ROCK_MARK : '#3d5a2c', rock ? 0.42 : 0.35));
  const first = Math.ceil(near.d / STROKE_EVERY_M) * STROKE_EVERY_M;
  // The first six are the same marks whatever the picture; the full landscape adds more,
  // out to the far fields.
  const marks = rich ? 10 : 6;
  for (let d = first; d < far.d; d += STROKE_EVERY_M) {
    const p = inStrip(far, near, d);
    const k = Math.round(d / STROKE_EVERY_M);
    for (let j = 0; j < marks; j++) {
      const side = j % 2 ? 1 : -1;
      if (side === sea || !(sides & sideBit(side))) continue;
      const reach = j < 6 ? 34 : 70;
      const lat = ROAD_HALF_M + VERGE_M + 1 + hash(k * 13 + j * 7) * reach;
      if (look.water && look.water.side === side && lat > look.water.from - 1) continue;
      const w = (0.5 + hash(k * 5 + j) * 0.9) * p.s;
      const h = Math.max(0.6, 0.06 * p.s);
      const y = p.y - lift(d, side, lat) * p.s;
      out.rect(GroundLayer.Strokes, color, a, p.x + side * lat * p.s - w / 2, y - h, w, h);
    }
  }
}

/**
 * Wild flowers in the meadows of the full landscape, fixed on the ground. They grow in
 * drifts, not evenly: a patch every `BLOOM_PATCH_M` on each side, there or not, mostly of
 * one colour, at its own distance from the road. A fill per colour for all of them.
 */
function drawBlooms(
  out: FillBatch,
  far: Slice,
  near: Slice,
  look: Look,
  blooms: readonly string[],
  paint: (c: string) => string,
  sea: number,
  sides: number,
  lift: Lift,
): void {
  const fade = Math.min(1, (BLOOMS_GONE_M - far.z) / 50);
  const first = Math.ceil(near.d / BLOOM_EVERY_M) * BLOOM_EVERY_M;
  for (let d = first; d < far.d; d += BLOOM_EVERY_M) {
    const p = inStrip(far, near, d);
    // Dots, never discs: by the wheels a flower is still a touch of the brush.
    const r = Math.min(BLOOM_MOST_PX, Math.max(0.6, 0.07 * p.s));
    const k = Math.round(d / BLOOM_EVERY_M);
    const patch = Math.floor(d / BLOOM_PATCH_M);
    // Thick in the middle of the patch, thinning to nothing at its ends.
    const inPatch = (d / BLOOM_PATCH_M - patch) * 2 - 1;
    const thick = 1 - inPatch * inPatch;
    for (const side of [-1, 1]) {
      if (side === sea || !(sides & sideBit(side))) continue;
      const id = patch * 2 + (side + 1) / 2;
      if (hash(id * 41 + 9) > BLOOM_PATCHES) continue;
      const centre = ROAD_HALF_M + VERGE_M + 2 + hash(id * 23 + 4) ** 2 * 44;
      const wide = 3 + hash(id * 19 + 7) * 9;
      const main = Math.floor(hash(id * 13 + 2) * blooms.length);
      for (let j = 0; j < 5; j++) {
        if (hash(k * 37 + j * 3 + side) > thick) continue;
        const off = hash(k * 17 + j * 29 + side) + hash(k * 11 + j * 5 + side) - 1;
        const lat = Math.max(ROAD_HALF_M + VERGE_M + 0.6, centre + off * wide);
        if (look.water && look.water.side === side && lat > look.water.from - 1) continue;
        const stray = hash(k * 3 + j * 11 + side);
        const color = blooms[stray < 0.78 ? main : Math.floor(stray * 97) % blooms.length];
        const y = p.y - lift(d, side, lat) * p.s;
        out.disc(GroundLayer.Blooms, paint(color), fade * 0.85, p.x + side * lat * p.s, y - r, r);
      }
    }
  }
}
