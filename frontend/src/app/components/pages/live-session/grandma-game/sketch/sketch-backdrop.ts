/**
 * What is painted once per screen size and then only copied: the sky (a blue wash paling to
 * the horizon, wetter in places, warm around the sun) and the panorama on the horizon (far
 * blue mountains, nearer green hills, seamless so it can scroll as the road turns).
 */
import {
  Ctx,
  GRAPHITE,
  PENCIL,
  Pen,
  Surface,
  context2d,
  hash,
  makeSurface,
  mix,
} from './sketch-ink';
import type { Light, Look } from './sketch-looks';

function canvasOf(w: number, h: number, opaque = false): [Surface, Ctx | null] {
  const c = makeSurface(Math.ceil(w), Math.ceil(h));
  return [c, context2d(c, opaque)];
}

/** The sky from the top of the screen down to the horizon, `width` × `height` px. */
export function bakeSky(width: number, height: number, dpr: number, light: Light): Surface {
  const [c, ctx] = canvasOf(width * dpr, height * dpr, true);
  if (!ctx) return c;
  ctx.scale(dpr, dpr);
  const wash = ctx.createLinearGradient(0, 0, 0, height);
  wash.addColorStop(0, light.sky[0]);
  wash.addColorStop(0.55, light.sky[1]);
  wash.addColorStop(1, light.sky[2]);
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, width, height);
  // Where the brush carried more water, the colour lifted: pale blooms, a few deeper pools.
  for (let i = 0; i < 26; i++) {
    const x = hash(i * 7 + 1) * width;
    const y = hash(i * 7 + 2) * height * 0.85;
    const r = (0.08 + hash(i * 7 + 3) * 0.16) * width;
    const deep = i % 5 === 0;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, deep ? 'rgba(90,110,150,0.14)' : 'rgba(255,255,255,0.2)');
    g.addColorStop(1, deep ? 'rgba(90,110,150,0)' : 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.45);
    ctx.translate(-x, -y);
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.restore();
  }
  if (light.sun) {
    // The sun warms its corner of the sky.
    const sx = width * light.sun.x;
    // The sky is baked taller than any camera shows and hangs from the horizon: the glow
    // sits where the sun is drawn on the default camera.
    const sy = height * (light.sun.y * 2 + 0.2);
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, Math.min(width, height) * 0.75);
    glow.addColorStop(0, light.glow);
    glow.addColorStop(1, light.glow.replace(/[\d.]+\)$/, '0)'));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  }
  return c;
}

export const PANORAMA_W = 2400;

/** Periodic ridge height over the panorama width, in [0, 1]. */
function ridge(x: number, seed: number, sharp: number): number {
  const t = (x / PANORAMA_W) * Math.PI * 2;
  let v = 0;
  const parts: [number, number][] = [
    [2, 0.4],
    [3, 0.25],
    [7, 0.18],
    [13, 0.1],
    [29, 0.05 * sharp],
  ];
  for (const [k, a] of parts) v += a * Math.sin(k * t + seed * k * 1.3);
  return Math.min(1, Math.max(0, 0.5 + v * 0.9));
}

interface Range {
  seed: number;
  /** Crest line: `base` + up to `amp`, as shares of the height from the top. */
  base: number;
  amp: number;
  sharp: number;
  fill: string;
  ink: string;
  shadeGap: number;
}

/** Far to near: the air between pales and blues what is far away. */
function rangesOf(look: Look): Range[] {
  const h = look.hills.height;
  // Flat country keeps a low line of far woods; the Alps fill the panorama.
  const tall = 0.25 + h * 0.75;
  return [
    {
      seed: 4,
      base: 1 - 0.92 * tall,
      amp: 0.72 * tall,
      sharp: 0.6 + h * 1.4,
      fill: look.hills.far,
      ink: mix(look.hills.far, '#3c4658', 0.35),
      shadeGap: 6,
    },
    {
      seed: 9,
      base: 1 - 0.58 * tall,
      amp: 0.44 * tall,
      sharp: 0.4 + h,
      fill: look.hills.mid,
      ink: mix(look.hills.mid, '#3c4a40', 0.35),
      shadeGap: 4.5,
    },
    {
      seed: 15,
      base: 0.72,
      amp: 0.24,
      sharp: 0.4,
      fill: look.hills.near,
      ink: PENCIL,
      shadeGap: 0,
    },
  ];
}

/**
 * The panorama: `height` px tall (its bottom sits on the horizon), PANORAMA_W wide, tiling
 * seamlessly. Each range is a flat wash with hatched shade on the slopes turned from the
 * light; the nearest hills carry a few trees and melt into the far fields.
 */
export function bakePanorama(height: number, dpr: number, look: Look): Surface {
  const [c, ctx] = canvasOf(PANORAMA_W * dpr, height * dpr);
  if (!ctx) return c;
  ctx.scale(dpr, dpr);
  const pen = new Pen(ctx, 77);
  const ranges = rangesOf(look);
  for (const range of ranges) {
    const yAt = (x: number) =>
      (range.base + (1 - ridge(x, range.seed, range.sharp)) * range.amp) * height;
    const line = new Path2D();
    const body = new Path2D();
    body.moveTo(0, height);
    for (let x = 0; x <= PANORAMA_W; x += 6) {
      const y = yAt(x);
      if (x === 0) line.moveTo(x, y);
      else line.lineTo(x, y);
      body.lineTo(x, y);
    }
    body.lineTo(PANORAMA_W, height);
    body.closePath();
    const fade = ctx.createLinearGradient(0, range.base * height, 0, height);
    fade.addColorStop(0, range.fill);
    fade.addColorStop(1, look.haze);
    ctx.fillStyle = fade;
    ctx.fill(body);
    if (look.hills.snow && range === ranges[0]) snowCaps(ctx, body, yAt, height);
    if (range.shadeGap) {
      // Shade: hatch the slopes going down to the right, a band below the crest line.
      const shade = new Path2D();
      const band = height * 0.2;
      for (let x = 0; x < PANORAMA_W; x += 6) {
        const y0 = yAt(x);
        const y1 = yAt(x + 6);
        if (y1 <= y0 + 0.3) continue;
        shade.moveTo(x, y0);
        shade.lineTo(x + 6.5, y1);
        shade.lineTo(x + 6.5, y1 + band);
        shade.lineTo(x, y0 + band);
        shade.closePath();
      }
      ctx.save();
      ctx.clip(body);
      const style = { width: 0.6, color: range.ink, rough: 0.4 };
      pen.hatch(0, 0, PANORAMA_W, height, range.shadeGap, 1.15, style, shade);
      ctx.restore();
    } else {
      // The nearest hills: a scatter of far trees, mere ticks of the pen.
      ctx.strokeStyle = GRAPHITE;
      ctx.fillStyle = '#93b387';
      ctx.lineWidth = 0.7;
      for (let i = 0; i < 150; i++) {
        const x = hash(i * 3 + 5) * PANORAMA_W;
        const y = yAt(x) + (0.05 + hash(i * 3 + 6) * 0.5) * (height - yAt(x));
        const r = 1.2 + hash(i * 3 + 7) * 2.2;
        ctx.beginPath();
        ctx.arc(x, y - r, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.5;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = range.ink;
    ctx.lineJoin = 'round';
    ctx.stroke(line);
  }
  return c;
}

/** Snow on what stands above the snow line of the far range. */
function snowCaps(ctx: Ctx, body: Path2D, yAt: (x: number) => number, height: number): void {
  const line = height * 0.42;
  ctx.save();
  ctx.clip(body);
  ctx.fillStyle = '#f4f6f8';
  ctx.beginPath();
  for (let x = 0; x <= PANORAMA_W; x += 6) {
    // A ragged lower edge: snow lies deeper in the gullies.
    const y = Math.max(yAt(x), line + Math.sin(x * 0.11) * 5 + Math.sin(x * 0.037) * 9);
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.lineTo(PANORAMA_W, 0);
  ctx.lineTo(0, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
