/**
 * What the ride tells about the rider's effort, drawn on the road and around the rider: the
 * colour of the power against the target under the wheels, the next block's target painted
 * on the tarmac past the banner, breath in the cold and sweat in the summer heat, and the
 * wind in the verge grass. A few flat shapes each: no layer over the picture, no sprite.
 * Placed from a hash of an index and the time (no state), like the other specks.
 */
import { Ctx, hash, noise1 } from './sketch-ink';
import type { EventReport, TargetZone } from './sketch-world';

/** The zone's wash under the wheels, by day (watercolour greens, ambers, reds). */
export const ZONE_WASH: Record<TargetZone, string> = {
  zone: '#4f9e5c',
  close: '#d99a2b',
  over: '#d99a2b',
  low: '#c8553f',
};

/**
 * A soft wash of the zone's colour on the road under the rider at (x, y), `s` px per metre:
 * two flat ellipses, the outer paler. Under the riders, over the road.
 */
export function drawZoneWash(ctx: Ctx, x: number, y: number, s: number, zone: TargetZone): void {
  if (s < 6) return;
  const previous = ctx.globalAlpha;
  ctx.fillStyle = ZONE_WASH[zone];
  ctx.beginPath();
  ctx.ellipse(x, y + 0.02 * s, 0.95 * s, 0.2 * s, 0, 0, Math.PI * 2);
  ctx.globalAlpha = previous * 0.2;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x, y + 0.02 * s, 0.55 * s, 0.11 * s, 0, 0, Math.PI * 2);
  ctx.globalAlpha = previous * 0.32;
  ctx.fill();
  ctx.globalAlpha = previous;
}

/** Painted letters stand this tall on the road, metres (seen flat, from low behind). */
const PAINT_HEIGHT_M = 2.2;
/** How much the camera, low behind the riders, squashes what is painted flat on the road. */
const PAINT_SQUASH = 0.3;
/** Smaller than this on screen the paint is not worth the letters, px. */
const PAINT_MIN_PX = 5;

/**
 * Words painted across the road at (x, y), `s` px per metre, like a race's graffiti: the next
 * block's target ("95%"). Squashed flat by the low camera.
 */
export function drawRoadPaint(
  ctx: Ctx,
  x: number,
  y: number,
  s: number,
  text: string,
  color: string,
  roadHalfM: number,
): void {
  const size = PAINT_HEIGHT_M * s;
  if (size * PAINT_SQUASH < PAINT_MIN_PX) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, PAINT_SQUASH);
  ctx.font = `900 ${Math.round(size)}px Inter, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  const wide = ctx.measureText(text).width;
  const room = roadHalfM * 1.6 * s;
  if (wide > room) {
    const k = room / wide;
    ctx.scale(k, k);
  }
  const previous = ctx.globalAlpha;
  ctx.globalAlpha = previous * 0.78;
  ctx.fillStyle = color;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

/** Breath puffs at once, at most. */
const PUFFS = 4;

/**
 * Breath in cold air: a few small clouds by the head of the rider standing at (x, y), `s` px
 * per metre, each swelling and fading as the rider rides on. Faster with harder breathing.
 */
export function drawBreath(
  ctx: Ctx,
  x: number,
  y: number,
  s: number,
  time: number,
  effort: number,
  side: number,
): void {
  if (s < 10) return;
  const previous = ctx.globalAlpha;
  const rate = 0.45 + Math.min(1.2, Math.max(0, effort)) * 0.45;
  ctx.fillStyle = '#f4f7fa';
  for (let i = 0; i < PUFFS; i++) {
    const t = (time * rate + i / PUFFS) % 1;
    // One breath in two shows: out, in.
    if (Math.floor(time * rate + i / PUFFS) % 2) continue;
    const r = (0.06 + t * 0.16) * s;
    const px = x + side * (0.18 + t * 0.22) * s + (hash(i * 7 + 3) - 0.5) * 0.06 * s;
    const py = y - (1.55 - t * 0.12) * s;
    ctx.globalAlpha = previous * 0.55 * (1 - t);
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = previous;
}

/** Sweat drops at once, at most. */
const DROPS = 5;

/**
 * Sweat in the summer heat on a hard effort: a few drops falling from the rider standing at
 * (x, y), `s` px per metre, more of them the harder the effort over `from`.
 */
export function drawSweat(
  ctx: Ctx,
  x: number,
  y: number,
  s: number,
  time: number,
  amount: number,
): void {
  if (s < 10 || amount <= 0) return;
  const previous = ctx.globalAlpha;
  const n = Math.max(1, Math.round(DROPS * Math.min(1, amount)));
  ctx.fillStyle = '#9cc8e6';
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const t = (time * (0.9 + hash(i * 5) * 0.5) + hash(i * 5 + 1)) % 1;
    const side = hash(i * 5 + 2) - 0.5;
    const px = x + side * 0.5 * s;
    const py = y - (1.5 - t * 1.1) * s;
    const r = 0.025 * s;
    ctx.moveTo(px + r, py);
    ctx.arc(px, py, r, 0, Math.PI * 2);
    // The drop's tail, pointing up.
    ctx.moveTo(px - r * 0.7, py - r * 0.4);
    ctx.lineTo(px, py - r * 2.4);
    ctx.lineTo(px + r * 0.7, py - r * 0.4);
  }
  ctx.globalAlpha = previous * 0.7;
  ctx.fill();
  ctx.globalAlpha = previous;
}

/** A breeze always stirs the grass a little; a gust of headwind or tailwind bends it. */
const BREEZE = 0.25;

/**
 * The wind at `time`: `along` is how hard it blows along the road (+1 a full tailwind, -1 a
 * full headwind), `sway` how much the grass stirs (0 to 1). From the wind events going on,
 * each strongest in its middle. Pure.
 */
export function windNow(
  events: readonly EventReport[],
  time: number,
): { along: number; sway: number } {
  let along = 0;
  for (const e of events) {
    if (e.kind !== 'tailwind' && e.kind !== 'headwind') continue;
    const swell = Math.min(1, e.progress * 6, (1 - e.progress) * 6);
    along += (e.kind === 'tailwind' ? 1 : -1) * Math.max(0, swell);
  }
  along = Math.max(-1, Math.min(1, along));
  // The breeze comes and goes, never quite still.
  const breeze = BREEZE * (0.6 + 0.4 * noise1(time * 0.07, 41));
  return { along, sway: Math.min(1, breeze + Math.abs(along) * 0.75) };
}

/**
 * How far the tip of a blade on the `side` verge (-1 left, +1 right) moves sideways, as a
 * share of its height, in the wind at `time`: toward the road's vanishing point with a
 * tailwind (it bends away from the camera), out to the side with a headwind, swaying a
 * little either way. `k`: the blade's number, so a verge does not sway in step. Pure.
 */
export function bladeLean(
  wind: { along: number; sway: number },
  side: number,
  time: number,
  k: number,
  calm: boolean,
): number {
  const sway = calm ? 0 : Math.sin(time * 2.4 + k * 1.7) * 0.18 * wind.sway;
  return -side * wind.along * 0.45 + sway;
}
