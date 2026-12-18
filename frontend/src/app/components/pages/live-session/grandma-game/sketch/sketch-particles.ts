/**
 * What drifts in a region's air, or water, over the whole picture: bubbles rising and
 * shafts of light under the sea, snow over the ice, sparkles above the clouds, leaves
 * falling in the jungle, cherry petals in Japan, sparks over the lava. Each is a handful of
 * cheap shapes placed from a hash of its index and the time: no state, so it never stutters
 * when frames are slow.
 */
import { Ctx, hash } from './sketch-ink';
import type { Look } from './sketch-looks';

export function drawAmbient(
  ctx: Ctx,
  W: number,
  H: number,
  horizon: number,
  time: number,
  look: Look,
  /** False on a slow machine: fewer of everything. */
  rich: boolean,
): void {
  const p = look.particles ?? {};
  const k = rich ? 1 : 0.45;
  ctx.save();
  if (look.rays) rays(ctx, W, horizon, time, look.rays);
  if (p.bubbles) bubbles(ctx, W, H, time, p.bubbles * k);
  if (p.snow) snow(ctx, W, H, time, p.snow * k);
  if (p.sparkles) sparkles(ctx, W, horizon, time, p.sparkles * k);
  if (p.leaves) leaves(ctx, W, H, time, p.leaves * k, LEAVES, 5);
  if (p.petals) leaves(ctx, W, H, time, p.petals * k * 1.6, PETALS, 3.4);
  if (p.embers) embers(ctx, W, H, time, p.embers * k);
  ctx.restore();
}

/** Light falling through the water from the surface, swaying slowly. */
function rays(ctx: Ctx, W: number, horizon: number, time: number, amount: number): void {
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    const x = (hash(i * 13 + 1) * 1.2 - 0.1) * W + Math.sin(time * 0.3 + i) * W * 0.03;
    const w = W * (0.03 + hash(i * 13 + 2) * 0.06);
    const lean = W * 0.18;
    const g = ctx.createLinearGradient(0, 0, 0, horizon * 1.6);
    const a = amount * (0.1 + 0.06 * Math.sin(time * 0.7 + i * 2));
    g.addColorStop(0, `rgba(235,250,255,${a})`);
    g.addColorStop(1, 'rgba(235,250,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + w, 0);
    ctx.lineTo(x + w + lean, horizon * 1.6);
    ctx.lineTo(x + lean - w, horizon * 1.6);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
}

function bubbles(ctx: Ctx, W: number, H: number, time: number, amount: number): void {
  const count = Math.round(70 * amount);
  ctx.strokeStyle = 'rgba(245,252,255,0.75)';
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  for (let i = 0; i < count; i++) {
    const rise = (time * (0.06 + hash(i * 5) * 0.1) + hash(i * 5 + 1)) % 1;
    const r = 1.5 + hash(i * 5 + 2) * 4.5;
    const x = hash(i * 5 + 3) * W + Math.sin(time * 2 + i) * 6;
    const y = H * (1.05 - rise * 1.15);
    ctx.globalAlpha = Math.min(1, rise * 6, (1 - rise) * 4);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // The glint.
    ctx.beginPath();
    ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.25, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function snow(ctx: Ctx, W: number, H: number, time: number, amount: number): void {
  const count = Math.round(140 * amount);
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < count; i++) {
    const fall = (time * (0.05 + hash(i * 3) * 0.07) + hash(i * 3 + 1)) % 1;
    const r = 0.8 + hash(i * 3 + 2) * 2;
    const x = (hash(i * 7) * W + Math.sin(time * 0.8 + i) * 14 + fall * 40) % W;
    ctx.globalAlpha = 0.85 * Math.min(1, fall * 8, (1 - fall) * 8);
    ctx.beginPath();
    ctx.arc(x, fall * (H + 20) - 10, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Twinkling stars of light in the sky above the clouds. */
function sparkles(ctx: Ctx, W: number, horizon: number, time: number, amount: number): void {
  const count = Math.round(36 * amount);
  ctx.strokeStyle = '#fff6cf';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < count; i++) {
    const twinkle = Math.sin(time * (1.5 + hash(i) * 2) + i * 7);
    if (twinkle < 0.2) continue;
    const x = hash(i * 11) * W;
    const y = hash(i * 11 + 1) * horizon * 1.3;
    const r = (2 + hash(i * 11 + 2) * 4) * twinkle;
    ctx.globalAlpha = twinkle;
    ctx.beginPath();
    ctx.moveTo(x - r, y);
    ctx.lineTo(x + r, y);
    ctx.moveTo(x, y - r);
    ctx.lineTo(x, y + r);
    ctx.stroke();
  }
}

const LEAVES = ['#6f9f4a', '#9fb34f', '#c8a43c', '#5f8f3f'];
const PETALS = ['#f6c3d3', '#fbdbe4', '#f0a9c0', '#ffffff'];

/** Leaves falling in the jungle; cherry petals, smaller and paler, in the spring. */
function leaves(
  ctx: Ctx,
  W: number,
  H: number,
  time: number,
  amount: number,
  colors: readonly string[],
  size: number,
): void {
  const count = Math.round(22 * amount);
  for (let i = 0; i < count; i++) {
    const fall = (time * (0.04 + hash(i * 3) * 0.05) + hash(i * 3 + 1)) % 1;
    const x = (hash(i * 7) * W + Math.sin(time * 1.3 + i) * 30) % W;
    const y = fall * (H + 40) - 20;
    ctx.globalAlpha = 0.9 * Math.min(1, fall * 8, (1 - fall) * 8);
    ctx.fillStyle = colors[i % colors.length];
    ctx.beginPath();
    ctx.ellipse(x, y, size, size * 0.44, time * 2 + i, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Sparks rising from the lava, glowing and dying on the way up. */
function embers(ctx: Ctx, W: number, H: number, time: number, amount: number): void {
  const count = Math.round(40 * amount);
  for (let i = 0; i < count; i++) {
    const rise = (time * (0.05 + hash(i * 5) * 0.09) + hash(i * 5 + 1)) % 1;
    const x = (hash(i * 5 + 3) * W + Math.sin(time * 1.4 + i) * 18 + rise * 30) % W;
    const y = H * (1.02 - rise * 0.95);
    ctx.globalAlpha = 0.85 * Math.min(1, rise * 6, (1 - rise) * 2.5);
    ctx.fillStyle = i % 3 ? '#f6a13c' : '#f6d27a';
    ctx.beginPath();
    ctx.arc(x, y, 1 + hash(i * 5 + 2) * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
}
