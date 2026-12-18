/**
 * The live markers of the sketch world, drawn every frame with the hand-drawn pen: the arch
 * over a hard block's start, the signposts, grandma's speech bubble and the windmill's
 * turning sails. The pen's seed changes with the boil frame, so they shimmer like the baked
 * scenery.
 */
import { Ctx, INK, PAPER, Pen, hash } from './sketch-ink';
import type { Birds } from './sketch-looks';

/** Lettering smaller than this on a banner cannot be read from the saddle, px. */
const BANNER_READS_PX = 11;

/** `text` cut in two at the space nearest its middle (as it is when it has none). */
export function twoLines(text: string): string[] {
  const mid = text.length / 2;
  let at = -1;
  for (let i = text.indexOf(' '); i >= 0; i = text.indexOf(' ', i + 1))
    if (at < 0 || Math.abs(i - mid) < Math.abs(at - mid)) at = i;
  return at < 0 ? [text] : [text.slice(0, at), text.slice(at + 1)];
}

/**
 * An arch over the road at a hard block's start or a summit, its words on the banner. A name
 * too long for one line at a readable size ("Côte de la Roche-aux-Faucons") is written on two
 * and the banner is as much taller: it used to be squeezed to seven pixels.
 */
export function drawArch(
  ctx: Ctx,
  x: number,
  y: number,
  pxPerM: number,
  halfWidthM: number,
  text: string,
  color: string,
  boil: number,
): void {
  const half = halfWidthM * pxPerM;
  const top = y - 5.2 * pxPerM;
  const line = Math.max(8, 1.1 * pxPerM);
  const room = half * 2 - line * 0.5;
  let font = Math.round(line * 0.62);
  let lines = [text];
  if (font >= 6) {
    ctx.font = `800 ${font}px Inter, sans-serif`;
    const wide = ctx.measureText(text).width;
    const two = twoLines(text);
    if (
      wide > room &&
      two.length > 1 &&
      font * (room / wide) < Math.max(BANNER_READS_PX, font * 0.8)
    )
      lines = two;
    // Written smaller when it still does not fit, and only squeezed once small letters do not.
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
    if (widest > room) font = Math.max(6, Math.round(font * Math.max(0.6, room / widest)));
  }
  const band = lines.length > 1 ? line * 0.5 + font * 2.25 : line;
  const lw = Math.max(0.8, Math.min(3, pxPerM * 0.05));
  const pen = new Pen(ctx, 991 + boil * 13);
  pen.line(x - half, y, x - half, top - band, { width: lw });
  pen.line(x + half, y, x + half, top - band, { width: lw });
  // Banner in a watercolour wash: two offset passes, darker where they overlap.
  // Within the alpha it is drawn at: far off it comes out of the haze with its poles.
  const alpha = ctx.globalAlpha;
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha * 0.75;
  ctx.fillRect(x - half, top - band, half * 2, band);
  ctx.globalAlpha = alpha * 0.25;
  ctx.fillRect(x - half + line * 0.15, top - band + line * 0.1, half * 2 - line * 0.3, band * 0.95);
  ctx.restore();
  pen.poly([x - half, top - band, x + half, top - band, x + half, top, x - half, top], true, {
    width: lw,
  });
  if (font < 6) return;
  ctx.font = `800 ${font}px Inter, sans-serif`;
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lead = font * 1.12;
  const first = top - band / 2 - ((lines.length - 1) * lead) / 2;
  lines.forEach((l, i) => ctx.fillText(l, x, first + i * lead, room));
}

/** A plate keeps this far from the screen's edges, px. */
const PLATE_MARGIN = 6;
/** What a plate says before and after this is written on two lines. */
const PLATE_BREAK = '  ';

/** A rectangle on screen, px. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The largest lettering of a signpost on a screen `screenW` px wide, px. */
export function signFontCap(screenW: number): number {
  return Math.round(Math.min(22, Math.max(15, screenW / 68)));
}

/**
 * A signpost by the road at an easy block's start, a climb's foot or before a junction: a
 * plate on a post, on two lines when it says two things (the place, then where the road
 * goes). The plate stays between the screen's left edge and `rightMost` px while its post
 * does, slid along the post: on a narrow phone a climb's name and figures used to run off
 * the right edge, and on a desktop the second half sat under the map. Its lettering stops
 * growing at a size that reads well: nearer, a sign used to shout over the whole roadside.
 * Returns where the plate is, or null when the sign is too far to have one.
 */
export function drawSignpost(
  ctx: Ctx,
  x: number,
  y: number,
  pxPerM: number,
  text: string,
  boil: number,
  screenW = Infinity,
  rightMost = screenW,
): Box | null {
  const pen = new Pen(ctx, 577 + boil * 13);
  const lw = Math.max(0.7, Math.min(2.4, pxPerM * 0.04));
  const font = Math.min(signFontCap(screenW), Math.round(0.55 * pxPerM * 0.62));
  const lineH = font / 0.62;
  const lines = text.split(PLATE_BREAK).filter((l) => l.trim());
  const plateH = lineH * (1 + (Math.min(2, lines.length) - 1) * 0.86);
  const h = 2.4 * pxPerM;
  pen.line(x, y, x, y - h, { width: lw });
  if (font < 5 || !lines.length) return null;
  if (lines.length > 2) lines.splice(1, lines.length - 1, lines.slice(1).join(' '));
  ctx.font = `700 ${font}px Inter, sans-serif`;
  const edge = Math.min(screenW, rightMost) - PLATE_MARGIN;
  const room = edge - PLATE_MARGIN;
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const w = Math.min(room, widest + lineH * 0.8);
  let left = x - w * 0.1;
  // Slid along its post, never off it.
  if (x > PLATE_MARGIN && x < edge) left = Math.max(x - w, PLATE_MARGIN, Math.min(left, edge - w));
  const top = y - h - plateH;
  ctx.fillStyle = PAPER;
  ctx.fillRect(left, top, w, plateH);
  pen.poly([left, top, left + w, top, left + w, top + plateH, left, top + plateH], true, {
    width: lw,
  });
  ctx.fillStyle = INK;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const lead = lineH * 0.86;
  const first = top + plateH / 2 - ((lines.length - 1) * lead) / 2;
  lines.forEach((l, i) => ctx.fillText(l, left + lineH * 0.4, first + i * lead, w - lineH * 0.8));
  return { left, top, right: left + w, bottom: top + plateH };
}

/** The windmill's sails, turning around the hub at (x, y). */
export function drawSails(
  ctx: Ctx,
  x: number,
  y: number,
  len: number,
  angle: number,
  boil: number,
): void {
  const pen = new Pen(ctx, 313 + boil * 13);
  const lw = Math.max(0.7, Math.min(2.2, len / 30));
  for (let i = 0; i < 4; i++) {
    const a = angle + (i * Math.PI) / 2;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const nx = -sin * len * 0.13;
    const ny = cos * len * 0.13;
    pen.line(x, y, x + cos * len, y + sin * len, { width: lw });
    const inner = [x + cos * len * 0.3, y + sin * len * 0.3];
    pen.poly(
      [
        inner[0],
        inner[1],
        x + cos * len,
        y + sin * len,
        x + cos * len + nx,
        y + sin * len + ny,
        inner[0] + nx,
        inner[1] + ny,
      ],
      true,
      { width: lw * 0.6, double: false },
    );
  }
  pen.disc(x, y, len * 0.06, len * 0.06, { width: lw });
}

/**
 * Where a speech bubble this tall starts, px: above its speaker at `y`, and never over
 * `minTop` (what the cards cover at the top of the screen), where it comes down over the
 * speaker instead. Pure.
 */
export function bubbleTop(y: number, height: number, minTop: number): number {
  return Math.max(8, minTop + 6, y - height - 18);
}

/** The gap kept between a bubble and what it steps aside for, and the screen's edge, px. */
const BUBBLE_GAP = 8;

/**
 * How far sideways a bubble steps so that it does not cover a signpost's plate, px: the
 * shorter way that keeps it whole on a screen `screenW` px wide (the way it already leans,
 * `leaning`, when both do), and 0 when nothing is covered or neither way fits: her words
 * come first, and what the sign says is on the junction card too. Pure.
 */
export function bubbleDodge(
  bubble: Box,
  plates: readonly Box[],
  screenW: number,
  leaning = 0,
): number {
  const fits = (dx: number) =>
    bubble.left + dx >= BUBBLE_GAP && bubble.right + dx <= screenW - BUBBLE_GAP;
  for (const plate of plates) {
    if (plate.bottom <= bubble.top || plate.top >= bubble.bottom) continue;
    if (plate.right <= bubble.left || plate.left >= bubble.right) continue;
    const ways = [plate.left - BUBBLE_GAP - bubble.right, plate.right + BUBBLE_GAP - bubble.left]
      .filter(fits)
      .sort((a, b) => Math.abs(a) - Math.abs(b));
    return ways.find((dx) => dx * leaning > 0) ?? ways[0] ?? 0;
  }
  return 0;
}

/**
 * A speech bubble above (x, y), its tail pointing down at it (see `bubbleTop`), drawn
 * `shift` px aside. Returns where it stands without that step (see `bubbleDodge`).
 */
export function drawBubble(
  ctx: Ctx,
  x: number,
  y: number,
  text: string,
  maxWidth: number,
  screenWidth: number,
  boil: number,
  minTop = 0,
  shift = 0,
): Box {
  ctx.save();
  // Readable from the saddle: the lettering grows with the screen.
  const size = Math.round(Math.min(20, Math.max(14, screenWidth / 80)));
  const lead = Math.round(size * 1.3);
  const pad = Math.round(size * 0.9);
  ctx.font = `600 ${size}px Inter, sans-serif`;
  const lines: string[] = [];
  let cur = '';
  for (const w of text.split(' ')) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width > maxWidth && cur) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  const width = Math.max(...lines.map((l) => ctx.measureText(l).width)) + pad * 2;
  const height = lines.length * lead + pad * 1.2;
  const home = Math.max(BUBBLE_GAP, Math.min(screenWidth - width - BUBBLE_GAP, x - width / 2));
  const left = home + shift;
  const top = bubbleTop(y, height, minTop);
  const bottom = top + height;
  const right = left + width;
  const tx = Math.min(Math.max(x, left + 22), right - 22);
  const r = Math.min(12, height / 3);
  const c = r * 0.3;
  const pen = new Pen(ctx, 4242 + boil * 13);
  // The balloon, its corners rounded off.
  pen.shape(
    [
      left + r,
      top,
      right - r,
      top,
      right - c,
      top + c,
      right,
      top + r,
      right,
      bottom - r,
      right - c,
      bottom - c,
      right - r,
      bottom,
      tx + 8,
      bottom,
      x,
      Math.max(bottom + 6, y - 2),
      tx - 8,
      bottom,
      left + r,
      bottom,
      left + c,
      bottom - c,
      left,
      bottom - r,
      left,
      top + r,
      left + c,
      top + c,
    ],
    { width: 1.9, rough: 0.6 },
  );
  ctx.fillStyle = INK;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  lines.forEach((l, i) => ctx.fillText(l, left + pad, top + pad * 0.6 + i * lead));
  ctx.restore();
  return { left: home, top, right: home + width, bottom };
}

/**
 * Comic speed streaks: short pencil strokes rushing out from the vanishing point toward the
 * screen edges, stronger as `intensity` (0 to 1) grows. Only the outer ring of the screen,
 * so the road and the riders stay clear.
 */
export function drawSpeedStreaks(
  ctx: Ctx,
  width: number,
  height: number,
  cx: number,
  cy: number,
  time: number,
  intensity: number,
): void {
  if (intensity <= 0.05) return;
  const reach = Math.hypot(width, height) * 0.5;
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineCap = 'round';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 26; i++) {
    const angle = hash(i * 7 + 1) * Math.PI * 2;
    const u = (hash(i * 7 + 2) + time * (0.9 + hash(i * 7 + 3) * 0.6)) % 1;
    const r0 = reach * (0.35 + u * 0.5);
    const len = reach * (0.06 + 0.08 * intensity) * (0.5 + u);
    ctx.globalAlpha = intensity * 0.45 * Math.sin(u * Math.PI);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * r0, cy + Math.sin(angle) * r0 * 0.8);
    ctx.lineTo(cx + Math.cos(angle) * (r0 + len), cy + Math.sin(angle) * (r0 + len) * 0.8);
    ctx.stroke();
  }
  ctx.restore();
}

/** Two small flocks drifting across the sky, wings flapping. */
export function drawBirds(
  ctx: Ctx,
  W: number,
  H: number,
  time: number,
  turn: number,
  kind: Birds = 'flock',
): void {
  if (kind === 'none') return;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.3;
  ctx.lineCap = 'round';
  ctx.globalAlpha = 0.8;
  ctx.beginPath();
  if (kind === 'soaring') {
    // Two big birds wheeling on still wings, each on its own slow circle, tilting as they turn.
    for (let b = 0; b < 2; b++) {
      const a = time * (0.22 + b * 0.07) + b * 2.4;
      const cx = W * (0.28 + b * 0.36) + turn * 0.3 * (b ? 1 : -1);
      const span = W + 200;
      const x = ((((cx + Math.cos(a) * W * 0.07) % span) + span) % span) - 100;
      const y = H * (0.12 + b * 0.05) + Math.sin(a) * H * 0.03;
      const w = 9 - b * 2;
      const tilt = Math.cos(a) * 0.35;
      ctx.moveTo(x - w, y - w * (0.15 + tilt));
      ctx.quadraticCurveTo(x - w * 0.5, y - w * 0.45, x, y);
      ctx.quadraticCurveTo(x + w * 0.5, y - w * 0.45, x + w, y - w * (0.15 - tilt));
    }
    ctx.stroke();
    return;
  }
  for (let flock = 0; flock < 2; flock++) {
    const span = W + 300;
    const fx =
      ((((flock * W * 0.55 + time * (14 + flock * 5) + turn * 0.3) % span) + span) % span) - 150;
    const fy = H * (0.13 + flock * 0.09) + Math.sin(time * 0.4 + flock * 2) * 8;
    for (let b = 0; b < 4 - flock; b++) {
      const bx = fx - b * 16;
      const by = fy + Math.abs(b - 1) * 7 + b * 2;
      const w = 6 - flock;
      const flap = Math.sin(time * 7 + b * 1.7 + flock) * 0.6;
      ctx.moveTo(bx - w, by - w * flap);
      ctx.quadraticCurveTo(bx - w * 0.4, by - w * 0.6, bx, by);
      ctx.quadraticCurveTo(bx + w * 0.4, by - w * 0.6, bx + w, by - w * flap);
    }
  }
  ctx.stroke();
}
