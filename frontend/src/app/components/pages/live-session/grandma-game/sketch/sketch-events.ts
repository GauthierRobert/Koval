/**
 * The ride's surprises, drawn: cows on the road, a tractor to draft, rain, a balloon... and
 * grandma's biscuits lying ahead. The game decides what happens and when; this only shows
 * it. Everything is placed from the frame alone (an event's progress, the rider's place), so
 * nothing here remembers anything.
 */
import type { EventKind } from '../engine/race-events';
import { ROAD_HALF_M } from './sketch-course';
import { Ctx, GRAPHITE, INK, hash } from './sketch-ink';
import type { SpriteKind } from './sketch-sprites';
import type { EventReport, WorldView } from './sketch-world';

/** Something standing or moving on the road, to draw with the riders, far ones first. */
export interface Actor {
  kind: SpriteKind;
  /** Metres ahead of the rider. */
  ahead: number;
  lateral: number;
  size: number;
  alpha: number;
  /** Raised off the ground, metres. */
  lift?: number;
  color?: string;
}

const SHIRTS = ['#d8452f', '#f2c230', '#3f7fbf', '#5c8f55', '#e9a3ad'];
const ease = (t: number) => t * t * (3 - 2 * t);
/** In and out over the first and last tenth of an event. */
export const presence = (t: number) => Math.min(1, t * 10, (1 - t) * 10);
/** The crowd lines the road this far ahead, metres, thinning out over the last stretch. */
const CROWD_M = 64;
const CROWD_THINS_M = 14;

/** A herd crossing the road ahead, left to right, as the riders come up to it. */
function herd(kind: SpriteKind, e: EventReport, count: number, size: number): Actor[] {
  const out: Actor[] = [];
  for (let i = 0; i < count; i++) {
    const lag = i * 0.12;
    const t = Math.min(1, Math.max(0, e.progress * 1.3 - lag));
    out.push({
      kind,
      ahead: 16 + i * 2.2 + (1 - e.progress) * 10,
      lateral: -9 + ease(t) * 18 + (hash(e.id * 7 + i) - 0.5),
      size,
      alpha: presence(e.progress),
    });
  }
  return out;
}

/** What the running events put on or by the road. */
export function eventActors(view: WorldView): Actor[] {
  const out: Actor[] = [];
  for (const e of view.events) {
    const t = e.progress;
    const alpha = presence(t);
    switch (e.kind) {
      case 'cows':
        out.push(...herd('cow', e, 3, 1));
        break;
      case 'sheep':
        out.push(...herd('sheep', e, 5, 1));
        break;
      case 'highlandCows':
        out.push(...herd('highlandcow', e, 3, 1));
        break;
      case 'penguins':
        out.push(...herd('penguin', e, 6, 1));
        break;
      case 'elephants':
        out.push(...herd('elephant', e, 3, 1));
        break;
      case 'camels':
        out.push(...herd('camel', e, 4, 1));
        break;
      case 'fish':
        // A shoal swimming across at handlebar height, each fish bobbing on its own.
        out.push(
          ...herd('fish', e, 7, 1.5).map((fish, i) => ({
            ...fish,
            lift: 0.9 + hash(e.id * 11 + i) * 1.4 + Math.sin(view.time * 2 + i) * 0.15,
          })),
        );
        break;
      case 'cat':
        out.push({
          kind: 'cat',
          ahead: view.grandmaGap + 5,
          lateral: 7 - ease(t) * 15,
          size: 1,
          alpha,
        });
        break;
      case 'iceCream':
        out.push({
          kind: 'cart',
          ahead: 38 - t * 44,
          lateral: -(ROAD_HALF_M + 1.6),
          size: 1,
          // It is passed and left behind: it only has to come out of the air.
          alpha: Math.min(1, t * 10),
        });
        break;
      case 'tractor':
        out.push({
          kind: 'tractor',
          ahead: 9 + (1 - alpha) * 30,
          lateral: 0.4,
          size: 1,
          alpha: Math.min(1, alpha * 4),
        });
        break;
      case 'marmots':
        for (let i = 0; i < 4; i++)
          out.push({
            kind: 'marmot',
            ahead: 34 - t * 46 + i * 5,
            lateral: (i % 2 ? 1 : -1) * (ROAD_HALF_M + 0.8 + hash(e.id + i) * 1.2),
            size: 1.5 + hash(e.id * 3 + i) * 0.4,
            alpha,
          });
        break;
      case 'spectators': {
        // A crowd standing still along the road: places are fixed to the ground.
        // From behind the riders (they stay in the picture until the camera has passed them).
        const base = Math.floor(view.riderD / 4) * 4;
        for (let k = -2; k * 4 <= CROWD_M; k++) {
          const d = base + k * 4;
          const ahead = d - view.riderD;
          const side = hash(d * 13) < 0.5 ? -1 : 1;
          out.push({
            kind: 'fan',
            ahead,
            lateral: side * (ROAD_HALF_M + 0.7 + hash(d * 5) * 1.5),
            size: 0.9 + hash(d * 3) * 0.2,
            alpha: alpha * Math.min(1, Math.max(0, (CROWD_M - ahead) / CROWD_THINS_M)),
            color: SHIRTS[Math.floor(hash(d * 17) * SHIRTS.length)],
          });
        }
        break;
      }
      case 'balloon':
        out.push({
          kind: 'balloon',
          ahead: 150,
          lateral: -70 + t * 110,
          size: 26,
          alpha,
          lift: 24 + t * 14,
        });
        break;
      default:
        break;
    }
  }
  return out;
}

const SKY: ReadonlySet<EventKind> = new Set(['rain', 'tailwind', 'headwind', 'geese', 'seagull']);

/**
 * Weather and birds: drawn over the whole picture. `calm` (the rider asked for less motion):
 * the rain hangs still and the wind is not drawn, the game's words say it blows.
 */
export function drawWeather(
  ctx: Ctx,
  view: WorldView,
  W: number,
  H: number,
  horizon: number,
  calm = false,
): void {
  for (const e of view.events) {
    if (!SKY.has(e.kind)) continue;
    const alpha = presence(e.progress);
    if (e.kind === 'rain') rain(ctx, W, H, horizon, calm ? 0 : view.time, alpha);
    else if (e.kind === 'tailwind' || e.kind === 'headwind') {
      if (!calm) wind(ctx, W, H, horizon, view.time, alpha, e.kind === 'tailwind' ? 1 : -1);
    } else if (e.kind === 'geese') flock(ctx, W, horizon, e.progress, alpha);
    else seagull(ctx, W, horizon, view.time, alpha);
  }
}

/**
 * A shower: grey over the sky and streaks of rain. The land is not veiled: it is painted
 * wet instead (darker road and fields, the riders mirrored in the road: see the renderer's
 * `wetness`), which costs no layer over the whole picture.
 */
function rain(ctx: Ctx, W: number, H: number, horizon: number, time: number, alpha: number): void {
  ctx.save();
  ctx.globalAlpha = alpha * 0.2;
  ctx.fillStyle = '#5f6f85';
  ctx.fillRect(0, 0, W, Math.max(0, Math.min(H, horizon + 2)));
  ctx.globalAlpha = alpha * 0.55;
  ctx.strokeStyle = '#5f7088';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  const drops = Math.round((W * H) / 9000);
  for (let i = 0; i < drops; i++) {
    const fall = (time * (1.6 + hash(i) * 0.8) + hash(i * 3)) % 1;
    const x = ((hash(i * 7) * 1.2 - 0.1 + fall * -0.08) * W + W) % W;
    const y = fall * (H + 40) - 20;
    ctx.moveTo(x, y);
    ctx.lineTo(x - 5, y + 18);
  }
  ctx.stroke();
  ctx.restore();
}

/** Streaks of air and a few leaves: toward the horizon with a tailwind, into your face otherwise. */
function wind(
  ctx: Ctx,
  W: number,
  H: number,
  horizon: number,
  time: number,
  alpha: number,
  dir: number,
): void {
  ctx.save();
  ctx.strokeStyle = GRAPHITE;
  ctx.lineCap = 'round';
  for (let i = 0; i < 14; i++) {
    const phase = (time * (0.35 + hash(i * 5) * 0.25) + hash(i)) % 1;
    const t = dir > 0 ? 1 - phase : phase;
    const side = hash(i * 11) * 2 - 1;
    // From the far middle of the road out to the sides of the screen.
    const x = W / 2 + side * W * (0.06 + t * t * 0.6);
    const y = horizon + 20 + t * t * (H - horizon) * 0.8;
    const len = 20 + t * 90;
    ctx.globalAlpha = alpha * 0.5 * Math.sin(Math.PI * phase);
    ctx.lineWidth = 0.8 + t * 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + side * len * 0.5, y + len * 0.1 - 6, x + side * len, y + len * 0.35);
    ctx.stroke();
  }
  ctx.restore();
}

function bird(ctx: Ctx, x: number, y: number, size: number, flap: number): void {
  const wing = size * (0.42 + 0.26 * Math.sin(flap));
  ctx.moveTo(x - size, y - wing);
  ctx.quadraticCurveTo(x - size * 0.4, y - wing * 1.2, x, y);
  ctx.quadraticCurveTo(x + size * 0.4, y - wing * 1.2, x + size, y - wing);
}

/** Geese in a V, crossing the sky. */
function flock(ctx: Ctx, W: number, horizon: number, progress: number, alpha: number): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  const lead = -0.1 * W + progress * 1.2 * W;
  for (let i = 0; i < 7; i++) {
    const row = Math.ceil(i / 2);
    const side = i % 2 ? 1 : -1;
    bird(ctx, lead - row * 30, horizon * 0.45 + side * row * 14, 13, progress * 70 + i);
  }
  ctx.stroke();
  ctx.restore();
}

/** A seagull wheeling over the riders, after grandma's baguette. */
function seagull(ctx: Ctx, W: number, horizon: number, time: number, alpha: number): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  const x = W * 0.42 + Math.sin(time * 1.3) * W * 0.12;
  // Well above the skyline, which climbs over the camera's horizon on a rise.
  const y = horizon * 0.4 + Math.sin(time * 2.1) * horizon * 0.1;
  bird(ctx, x, y, Math.max(24, W * 0.032), time * 9);
  ctx.stroke();
  ctx.restore();
}

/** Small marks beside grandma for what happens to her: a flat tyre hisses, a selfie flashes. */
export function drawGrandmaMarks(
  ctx: Ctx,
  view: WorldView,
  x: number,
  y: number,
  pxPerM: number,
): void {
  for (const e of view.events) {
    if (e.kind === 'puncture' && e.progress < 0.7) {
      ctx.save();
      ctx.strokeStyle = INK;
      ctx.lineWidth = Math.max(1, pxPerM * 0.03);
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = -0.4 - i * 0.45 + Math.sin(view.time * 20 + i) * 0.1;
        const r0 = pxPerM * 0.28;
        const r1 = pxPerM * (0.45 + 0.12 * Math.sin(view.time * 30 + i * 2));
        ctx.moveTo(x + Math.cos(a) * r0, y - pxPerM * 0.1 + Math.sin(a) * r0);
        ctx.lineTo(x + Math.cos(a) * r1, y - pxPerM * 0.1 + Math.sin(a) * r1);
      }
      ctx.stroke();
      ctx.restore();
    }
    if (e.kind === 'selfie') {
      const flash = Math.max(0, Math.sin(e.progress * Math.PI * 6));
      if (flash < 0.6) continue;
      ctx.save();
      ctx.globalAlpha = (flash - 0.6) * 2.5;
      ctx.fillStyle = '#fff8d6';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.2;
      const cx = x - pxPerM * 0.5;
      const cy = y - pxPerM * 1.75;
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const r = pxPerM * (i % 2 ? 0.14 : 0.36);
        ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}
