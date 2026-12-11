/**
 * What is inked on the ground of one road strip, between two projected cross-sections: field
 * furrows, the wobbly road edges and centre dashes, cobbles, a fence and grass along the
 * verges.
 */
import { ROAD_HALF_M } from './sketch-course';
import { Ctx, GRAPHITE, INK, hash, noise1 } from './sketch-ink';
import type { Look } from './sketch-looks';
import { STRIP_M, Slice } from './sketch-projection';

const FURROWS_M = [7, 11.5, 17, 25];

/** True when `lateral` metres from the road (signed) is water on this route. */
function wet(look: Look, lateral: number): boolean {
  const w = look.water;
  if (!w || Math.sign(lateral) !== w.side) return false;
  return Math.abs(lateral) >= w.from - 2 && (w.to === null || Math.abs(lateral) <= w.to + 2);
}

/** Field furrows beside the road, running to the horizon: the strongest depth cue. */
export function drawFurrows(ctx: Ctx, far: Slice, near: Slice, fade: number, look: Look): void {
  ctx.globalAlpha = fade * 0.45;
  ctx.strokeStyle = GRAPHITE;
  ctx.lineWidth = Math.max(0.4, near.s * 0.025);
  ctx.beginPath();
  for (const lat of FURROWS_M) {
    for (const side of [-1, 1]) {
      if (wet(look, side * lat)) continue;
      const w = noise1(far.d * 0.03 + lat, 7) * 0.4;
      ctx.moveTo(far.x + side * (lat + w) * far.s, far.y);
      ctx.lineTo(near.x + side * (lat + w) * near.s, near.y);
    }
  }
  ctx.stroke();
}

/** Road edges and centre dashes in wobbly ink, doubled near the riders. */
export function drawEdges(
  ctx: Ctx,
  far: Slice,
  near: Slice,
  fade: number,
  boilFrame: number,
): void {
  const boil = boilFrame * 11;
  const edge = (sl: Slice, side: number, extra: number) =>
    sl.x + side * (ROAD_HALF_M + (noise1(sl.d * 0.07 + side * 37, boil) * 0.09 + extra)) * sl.s;
  const width = Math.max(0.35, Math.min(3.4, near.s * 0.055));
  const strip = Math.round(far.d / STRIP_M);
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.globalAlpha = fade;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (const side of [-1, 1]) {
    ctx.moveTo(edge(far, side, 0), far.y);
    ctx.lineTo(edge(near, side, 0), near.y);
  }
  // Centre dashes only where they are more than specks, and never on cobbles.
  if (strip % 3 === 0 && far.z < 220 && !far.cobbled) {
    const wob = (sl: Slice) => sl.x + noise1(sl.d * 0.1, boil + 3) * 0.05 * sl.s;
    ctx.moveTo(wob(far), far.y);
    ctx.lineTo(wob(near), near.y);
  }
  ctx.stroke();
  if (far.z < 90) {
    // The second, lighter pass of a pen going over its line.
    ctx.globalAlpha = fade * 0.5;
    ctx.lineWidth = width * 0.55;
    ctx.beginPath();
    for (const side of [-1, 1]) {
      ctx.moveTo(edge(far, side, 0.07), far.y);
      ctx.lineTo(edge(near, side, 0.07), near.y);
    }
    ctx.stroke();
  }
}

/** Cobblestones: staggered rows of little arcs across the road. */
export function drawCobbles(ctx: Ctx, far: Slice, near: Slice): void {
  ctx.globalAlpha = Math.min(0.8, 30 / far.z + 0.25);
  ctx.strokeStyle = GRAPHITE;
  ctx.lineWidth = Math.max(0.5, near.s * 0.018);
  ctx.beginPath();
  const rows = far.z < 40 ? 6 : far.z < 80 ? 3 : 2;
  const row0 = Math.round(far.d / STRIP_M) * 7;
  for (let r = 0; r < rows; r++) {
    const t = (r + 0.5) / rows;
    const x = far.x + (near.x - far.x) * t;
    const y = far.y + (near.y - far.y) * t;
    const s = far.s + (near.s - far.s) * t;
    const stone = 0.62;
    const shift = ((row0 + r) % 2) * stone * 0.5;
    for (let lat = -ROAD_HALF_M + shift + 0.1; lat < ROAD_HALF_M - 0.3; lat += stone) {
      const w = stone * 0.42 * s;
      const cx = x + (lat + stone / 2) * s;
      ctx.moveTo(cx - w, y);
      ctx.quadraticCurveTo(cx, y - w * 0.5, cx + w, y);
    }
  }
  ctx.stroke();
}

/** A wooden fence on the right verge, on and off along the open roads: posts and two rails. */
export function drawFence(ctx: Ctx, far: Slice, near: Slice, fade: number): void {
  if (noise1(far.d * 0.004, 21) < 0.05) return;
  const lat = ROAD_HALF_M + 2.2;
  const fx = far.x + lat * far.s;
  const nx = near.x + lat * near.s;
  ctx.globalAlpha = fade * 0.9;
  ctx.strokeStyle = INK;
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(0.5, near.s * 0.04);
  ctx.beginPath();
  ctx.moveTo(nx, near.y);
  ctx.lineTo(nx + noise1(near.d, 4) * 0.03 * near.s, near.y - 1.1 * near.s);
  for (const h of [0.55, 0.95]) {
    ctx.moveTo(fx, far.y - h * far.s);
    ctx.lineTo(nx, near.y - h * near.s + noise1(near.d * 0.5 + h, 6) * 0.04 * near.s);
  }
  ctx.stroke();
}

/** Grass ticks along the verges. */
export function drawGrass(ctx: Ctx, far: Slice, near: Slice, look: Look): void {
  ctx.globalAlpha = 0.7;
  ctx.strokeStyle = GRAPHITE;
  ctx.lineWidth = Math.max(0.5, near.s * 0.025);
  ctx.beginPath();
  for (const side of [-1, 1]) {
    const r = hash(Math.round(far.d) * 2 + side);
    const lat = ROAD_HALF_M + 0.6 + r * 1.8;
    if (wet(look, side * lat)) continue;
    const gx = near.x + side * lat * near.s;
    ctx.moveTo(gx, near.y);
    ctx.lineTo(gx + side * (0.03 + r * 0.08) * near.s, near.y - (0.2 + r * 0.15) * near.s);
    ctx.moveTo(gx + 0.12 * near.s, near.y);
    ctx.lineTo(gx + 0.16 * near.s, near.y - 0.18 * near.s);
  }
  ctx.stroke();
}
