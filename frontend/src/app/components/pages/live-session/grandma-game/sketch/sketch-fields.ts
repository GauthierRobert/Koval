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
import { Ctx, hash, mix } from './sketch-ink';
import type { Look } from './sketch-looks';
import { Slice } from './sketch-projection';

/** Field borders fall on multiples of the longest strip (24 m): they never jump as strips change. */
const FIELD_M = 120;
const INNER_M = 26;
const VERGE_M = 2.4;
const HAZE_STEPS = 32;
/** Beyond this the fields are one tone a side: the bands would be a pixel wide. */
const DETAIL_M = 620;
/** Rows: a planted row and the bare strip beside it, metres. */
const ROW_M = 1.5;
const ROW_GAP_M = 0.9;
/** Rows closer than this many px across are painted as their blended colour instead. */
const ROW_MIN_PX = 1.6;
const HEDGE_GONE_M = 520;
const GLINT_EVERY_M = 5;
const STROKE_EVERY_M = 3;
const STROKES_GONE_M = 180;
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

function quad(
  ctx: Ctx,
  color: string,
  [fl, fr, nl, nr]: number[],
  top: number,
  bottom: number,
): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(fl, top);
  ctx.lineTo(fr, top);
  ctx.lineTo(nr, bottom);
  ctx.lineTo(nl, bottom);
  ctx.fill();
}

/** Adds a quad to the current path. */
function addQuad(ctx: Ctx, [fl, fr, nl, nr]: number[], top: number, bottom: number): void {
  ctx.moveTo(fl, top);
  ctx.lineTo(fr, top);
  ctx.lineTo(nr, bottom);
  ctx.lineTo(nl, bottom);
  ctx.closePath();
}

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
}

/** Which field a point belongs to, along the road: `band` 0 by the road, 1 beyond. */
function fieldIndex(d: number, side: number, band: number): number {
  return Math.floor((d + side * 48 + band * 24) / FIELD_M);
}

/** The row colour of a field, or null for a plain one. */
function rowsOf(look: Look, index: number, side: number): string | null {
  const rows = look.rows;
  if (!rows) return null;
  const h = hash(Math.floor(hash(index * 7919 + side * 31) * 2147483647));
  if (h >= rows.share) return null;
  return rows.colors[Math.floor((h / rows.share) * rows.colors.length) % rows.colors.length];
}

/** Paints the strip between `far` and `near`. */
export function drawGround(ctx: Ctx, far: Slice, near: Slice, screen: Screen, look: Look): void {
  const { width: W, height: H, dpr } = screen;
  // Whole device pixels: neighbouring strips then meet without a seam.
  const snap = (y: number) => Math.round(y * dpr) / dpr;
  const top = Math.max(0, snap(far.y));
  const bottom = Math.min(H, snap(near.y));
  if (bottom <= top) return;
  const step = Math.min(HAZE_STEPS, Math.floor((far.z / screen.drawM) * 1.25 * HAZE_STEPS));
  const palette = paletteOf(look, far.terrain);
  const paint = (color: string) => tone(color, step, look.haze);
  const baseOf = (side: number, band: number, index = fieldIndex(far.d, side, band)) =>
    palette[Math.floor(hash(index * 31 + side * 7 + band * 3) * palette.length)];
  const field = (side: number, band: number) => paint(baseOf(side, band));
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
  ctx.globalAlpha = 1;
  ctx.fillStyle = sea === -1 ? paint(water!.color) : field(-1, 1);
  ctx.fillRect(0, top, W, bottom - top);
  quad(
    ctx,
    sea === 1 ? paint(water!.color) : field(1, 1),
    [up.x, W + 1, down.x, W + 1],
    top,
    bottom,
  );
  const vis = roadVisibility(far.z);
  if (vis <= 0) return;
  const open = far.terrain === Terrain.Open;
  if (far.z < DETAIL_M) {
    // The fields along the road fade into the one tone a side before they stop.
    ctx.globalAlpha = Math.min(1, (DETAIL_M - far.z) / 120);
    for (const side of [-1, 1]) {
      if (sea === side) continue;
      const inner = side < 0 ? band(-INNER_M, 0) : band(0, INNER_M);
      quad(ctx, field(side, 0), inner, y0, y1);
      const crop = open ? rowsOf(look, fieldIndex(far.d, side, 0), side) : null;
      if (crop)
        drawRows(ctx, side, crop, baseOf(side, 0), paint, band, (up.s + down.s) / 2, y0, y1, look);
    }
    if (water) {
      // The shore between the road and the water, then a canal's far bank.
      const s = water.side;
      const edge = (a: number, b: number) => (s < 0 ? band(-b, -a) : band(a, b));
      if (water.to !== null) quad(ctx, paint(water.color), edge(water.from, water.to), y0, y1);
      quad(ctx, paint(water.shore), edge(0, water.from), y0, y1);
      // The bank's shadow on the water, a darker line along its edge.
      quad(
        ctx,
        paint(mix(water.color, '#2f5a78', 0.28)),
        edge(water.from, water.from + 0.6),
        y0,
        y1,
      );
      if (far.z < GLINT_GONE_M) drawGlints(ctx, far, near, screen, look, (up.s + down.s) / 2);
    }
    if (look.hedge && open && far.z < HEDGE_GONE_M) drawHedges(ctx, far, near, look, paint);
    if (far.z < STROKES_GONE_M && far.terrain < Terrain.Rock)
      drawStrokes(ctx, far, near, look, paint, palette, sea);
  }
  // Far away the road thins to a thread and melts into the fields.
  ctx.globalAlpha = vis;
  const verge = ROAD_HALF_M + VERGE_M;
  if (far.terrain < Terrain.Rock) quad(ctx, paint(look.verge), band(-verge, verge), y0, y1);
  const road = far.cobbled ? look.cobble : look.road;
  quad(ctx, paint(road), band(-ROAD_HALF_M, ROAD_HALF_M), y0, y1);
  if (!far.cobbled && far.z < ROAD_CLEAR_M) {
    // Where the wheels run, the road is worn a shade darker: one soft lane each way.
    ctx.globalAlpha = vis * 0.35;
    ctx.fillStyle = paint(mix(road, '#a89a82', 0.22));
    ctx.beginPath();
    for (const lane of [-1.3, 1.3]) addQuad(ctx, band(lane - 0.55, lane + 0.55), y0, y1);
    ctx.fill();
    // And the sandy shoulder along each edge.
    ctx.globalAlpha = vis * 0.7;
    ctx.fillStyle = paint(mix(road, look.verge, 0.35));
    ctx.beginPath();
    addQuad(ctx, band(-ROAD_HALF_M - 0.35, -ROAD_HALF_M + 0.12), y0, y1);
    addQuad(ctx, band(ROAD_HALF_M - 0.12, ROAD_HALF_M + 0.35), y0, y1);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/**
 * Rows planted along the road in the field by it: long stripes of colour that run off to the
 * horizon, the strongest picture of the bulb fields. Too thin to draw, they blend.
 */
function drawRows(
  ctx: Ctx,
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
  if (px < ROW_MIN_PX) {
    quad(ctx, paint(blend), side < 0 ? band(-to, -from) : band(from, to), y0, y1);
    return;
  }
  quad(ctx, paint(soil), side < 0 ? band(-to, -from) : band(from, to), y0, y1);
  ctx.fillStyle = paint(flower);
  ctx.beginPath();
  for (let a = from; a < to; a += period) {
    const b = Math.min(to, a + ROW_M);
    addQuad(ctx, side < 0 ? band(-b, -a) : band(a, b), y0, y1);
  }
  ctx.fill();
}

/** Where a road distance `d` inside the strip lands on screen. */
function inStrip(far: Slice, near: Slice, d: number): { x: number; y: number; s: number } {
  // Screen position is linear in 1 / z between the strip's ends.
  const zf = far.z;
  const zn = Math.max(0.5, near.z);
  const z = Math.max(0.5, far.z - (far.d - d));
  const t = (1 / z - 1 / zf) / (1 / zn - 1 / zf || 1);
  return {
    x: far.x + (near.x - far.x) * t,
    y: far.y + (near.y - far.y) * t,
    s: far.s + (near.s - far.s) * t,
  };
}

/** Hedges between the fields: a dark band of bushes across each border inside the strip. */
function drawHedges(
  ctx: Ctx,
  far: Slice,
  near: Slice,
  look: Look,
  paint: (c: string) => string,
): void {
  const hedge = look.hedge!;
  const alpha = Math.min(1, (HEDGE_GONE_M - far.z) / 100);
  ctx.globalAlpha = alpha;
  for (const side of [-1, 1]) {
    if (look.water && look.water.side === side && look.water.to === null) continue;
    for (const bandIndex of [0, 1]) {
      // Borders of this band's fields inside [near.d, far.d).
      const off = side * 48 + bandIndex * 24;
      const first = Math.ceil((near.d + off) / FIELD_M) * FIELD_M - off;
      for (let d = first; d < far.d; d += FIELD_M) {
        const p = inStrip(far, near, d);
        const from = bandIndex === 0 ? ROAD_HALF_M + VERGE_M + 0.6 : INNER_M;
        const to = bandIndex === 0 ? INNER_M : 120;
        const thick = Math.max(1, 0.9 * p.s);
        const xa = p.x + side * from * p.s;
        const xb = p.x + side * to * p.s;
        ctx.fillStyle = paint(hedge);
        if (look.ditches) {
          // A ditch: a thread of water with a bright edge where it catches the sky.
          const t = Math.max(0.7, 0.32 * p.s);
          ctx.fillRect(Math.min(xa, xb), p.y - t, Math.abs(xb - xa), t);
          ctx.fillStyle = paint(mix(hedge, '#ffffff', 0.45));
          ctx.fillRect(Math.min(xa, xb), p.y - t, Math.abs(xb - xa), Math.max(0.5, t * 0.3));
          continue;
        }
        ctx.fillRect(Math.min(xa, xb), p.y - thick, Math.abs(xb - xa), thick);
        if (p.s < 4) continue;
        // Near: the bushes' round tops, and the light on them.
        const r = 0.55 * p.s;
        ctx.beginPath();
        for (let k = from + 0.6; k < Math.min(to, 60); k += 1.1) {
          const bx = p.x + side * k * p.s;
          const by = p.y - thick - r * (0.2 + hash(Math.round(d) * 7 + k * 13) * 0.5);
          ctx.moveTo(bx + r, by);
          ctx.arc(bx, by, r, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.fillStyle = paint(mix(hedge, '#e8f0c0', 0.25));
        ctx.fillRect(Math.min(xa, xb), p.y - thick, Math.abs(xb - xa), Math.max(0.6, thick * 0.25));
      }
    }
  }
  ctx.globalAlpha = 1;
}

/** Light on the water: short bright strokes that come and go, fixed on the water. */
function drawGlints(
  ctx: Ctx,
  far: Slice,
  near: Slice,
  screen: Screen,
  look: Look,
  s: number,
): void {
  const water = look.water!;
  const out = water.to ?? water.from + 120;
  const fade = Math.min(1, (GLINT_GONE_M - far.z) / 120);
  ctx.strokeStyle = '#ffffff';
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(0.6, Math.min(2.2, s * 0.06));
  const first = Math.ceil(near.d / GLINT_EVERY_M) * GLINT_EVERY_M;
  for (let d = first; d < far.d; d += GLINT_EVERY_M) {
    const p = inStrip(far, near, d);
    const k = Math.round(d / GLINT_EVERY_M);
    for (let j = 0; j < 3; j++) {
      const h = hash(k * 7 + j * 101);
      const lat = water.from + 1 + h * (Math.min(out, water.from + 40) - water.from - 2);
      const len = (0.8 + hash(k * 3 + j) * 2.2) * p.s;
      const twinkle = 0.5 + 0.5 * Math.sin(screen.time * (1.4 + h) + h * 40);
      ctx.globalAlpha = fade * twinkle * 0.55;
      const x = p.x + water.side * lat * p.s;
      ctx.beginPath();
      ctx.moveTo(x - len / 2, p.y);
      ctx.lineTo(x + len / 2, p.y);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

/**
 * Brush marks in the meadows: short strokes of a darker green laid flat, fixed on the
 * ground. They give the plain fields a texture and, rushing past, the feeling of speed.
 */
function drawStrokes(
  ctx: Ctx,
  far: Slice,
  near: Slice,
  look: Look,
  paint: (c: string) => string,
  palette: readonly string[],
  sea: number,
): void {
  const fade = Math.min(1, (STROKES_GONE_M - far.z) / 60);
  ctx.globalAlpha = fade * 0.3;
  ctx.fillStyle = paint(mix(palette[0], '#3d5a2c', 0.35));
  ctx.beginPath();
  const first = Math.ceil(near.d / STROKE_EVERY_M) * STROKE_EVERY_M;
  for (let d = first; d < far.d; d += STROKE_EVERY_M) {
    const p = inStrip(far, near, d);
    const k = Math.round(d / STROKE_EVERY_M);
    for (let j = 0; j < 6; j++) {
      const side = j % 2 ? 1 : -1;
      if (side === sea) continue;
      const lat = ROAD_HALF_M + VERGE_M + 1 + hash(k * 13 + j * 7) * 34;
      if (look.water && look.water.side === side && lat > look.water.from - 1) continue;
      const w = (0.5 + hash(k * 5 + j) * 0.9) * p.s;
      const h = Math.max(0.6, 0.06 * p.s);
      ctx.rect(p.x + side * lat * p.s - w / 2, p.y - h, w, h);
    }
  }
  ctx.fill();
  ctx.globalAlpha = 1;
}
