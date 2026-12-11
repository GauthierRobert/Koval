/**
 * The painted ground of one road strip: a patchwork of fields either side, water where the
 * route runs along some, the grass verge and the road, in flat watercolour tones that pale
 * toward the horizon. Each strip is opaque, so painting them far to near also hides what
 * lies beyond a crest.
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
    value = mix(base, haze, (step / HAZE_STEPS) * 0.7);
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
  const field = (side: number, band: number) => {
    const index = Math.floor((far.d + side * 48 + band * 24) / FIELD_M);
    return paint(palette[Math.floor(hash(index * 31 + side * 7 + band * 3) * palette.length)]);
  };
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
  if (far.z < DETAIL_M) {
    // The fields along the road fade into the one tone a side before they stop.
    ctx.globalAlpha = Math.min(1, (DETAIL_M - far.z) / 120);
    if (sea !== -1) quad(ctx, field(-1, 0), band(-INNER_M, 0), y0, y1);
    if (sea !== 1) quad(ctx, field(1, 0), band(0, INNER_M), y0, y1);
    if (water) {
      // The shore between the road and the water, then a canal's far bank.
      const s = water.side;
      const edge = (a: number, b: number) => (s < 0 ? band(-b, -a) : band(a, b));
      if (water.to !== null) quad(ctx, paint(water.color), edge(water.from, water.to), y0, y1);
      quad(ctx, paint(water.shore), edge(0, water.from), y0, y1);
    }
  }
  // Far away the road thins to a thread and melts into the fields.
  ctx.globalAlpha = vis;
  const verge = ROAD_HALF_M + VERGE_M;
  if (far.terrain < Terrain.Rock) quad(ctx, paint(look.verge), band(-verge, verge), y0, y1);
  quad(ctx, paint(far.cobbled ? look.cobble : look.road), band(-ROAD_HALF_M, ROAD_HALF_M), y0, y1);
  ctx.globalAlpha = 1;
}
