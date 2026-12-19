/**
 * Reads the scenery drawings from their SVG files (art/*.svg) and inks them with the
 * hand-drawn pen: the files hold clean shapes, the wobble, the doubled lines and the hatching
 * are added here, when a drawing is baked onto the sprite sheet. The small subset of SVG
 * understood, and the data- attributes for shade and shadows, are described in art/README.md.
 * The parser is a few regular expressions, not a DOM: it also runs in a worker.
 */
import { GRAPHITE, INK, PAPER, Pen, StrokeStyle, smoothPath } from './sketch-ink';

export interface ArtNode {
  tag: string;
  attrs: Record<string, string>;
  children: ArtNode[];
  text: string;
}

export interface Art {
  /** Real height of 100 units, metres (sky drawings: px at size 1). */
  heightM: number;
  /** Box in units around the foot: left, top, right, bottom. */
  box: readonly [number, number, number, number];
  attrs: Record<string, string>;
  nodes: ArtNode[];
}

/** Stroke width, in units, of a line of normal weight in the files. */
const NORMAL_STROKE = 2;
const TOKEN = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([A-Za-z][\w-]*)([^<>]*?)(\/?)>|([^<]+)/g;
const ATTR = /([\w:-]+)\s*=\s*"([^"]*)"/g;

export function parseArt(svg: string): Art {
  const root: ArtNode = { tag: '', attrs: {}, children: [], text: '' };
  const stack = [root];
  for (const m of svg.matchAll(TOKEN)) {
    const [, closing, tag, rawAttrs, selfClosing, text] = m;
    const top = stack[stack.length - 1];
    if (text !== undefined) top.text += text.trim();
    if (!tag) continue;
    if (closing) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const attrs: Record<string, string> = {};
    for (const a of rawAttrs.matchAll(ATTR)) attrs[a[1]] = a[2];
    const node: ArtNode = { tag, attrs, children: [], text: '' };
    top.children.push(node);
    if (!selfClosing) stack.push(node);
  }
  const svgNode = root.children.find((n) => n.tag === 'svg');
  const view = numbers(svgNode?.attrs['viewBox']);
  if (!svgNode || view.length !== 4) throw new Error('Sketch art: no <svg viewBox>');
  return {
    heightM: num(svgNode.attrs['data-height-m'], 1),
    box: [view[0], view[1], view[0] + view[2], view[1] + view[3]],
    attrs: svgNode.attrs,
    nodes: svgNode.children,
  };
}

/**
 * Inks a drawing in a context already scaled to its units. `lw` is the width of a normal
 * line in units; `color` replaces `currentColor`.
 */
/**
 * `recolor`, when given, changes the drawing's own colours as it is painted (the season's
 * leaves, lit windows: see `sketch-seasons`).
 */
export function paintArt(
  pen: Pen,
  art: Art,
  lw: number,
  color: string,
  recolor?: ((color: string) => string) | null,
): void {
  const part = { n: 0 };
  for (const node of art.nodes) paintNode(pen, node, lw, color, part, recolor ?? undefined);
}

/** Hatch lines sit on a grid of this many units per unit of `data-hatch-gap`. */
const HATCH_GRID = 1.1;

function paintNode(
  pen: Pen,
  node: ArtNode,
  lw: number,
  color: string,
  part: { n: number },
  recolor?: (color: string) => string,
): void {
  const a = node.attrs;
  // Each part is traced on its own: see `Pen.restart`.
  pen.restart(part.n++);
  const ctx = pen.ctx;
  const paint = (value: string | undefined) =>
    value === 'currentColor' ? color : value && recolor ? recolor(value) : value;
  const weight = lw * (num(a['stroke-width'], NORMAL_STROKE) / NORMAL_STROKE);
  const style: StrokeStyle = { width: weight };
  if (a['stroke'] && a['stroke'] !== 'none') style.color = paint(a['stroke']);
  if (a['data-double'] === 'false') style.double = false;
  if (a['data-rough']) style.rough = num(a['data-rough'], 1);
  const fill = a['fill'] && a['fill'] !== 'none' ? paint(a['fill']) : undefined;
  const inked = a['stroke'] !== 'none';
  const washed = a['data-wash'] === 'true';
  /** Flat colour, or watercolour over paper (`data-wash`). */
  const colour = (path: Path2D, box: number[]) => {
    if (!fill) return;
    fillPath(pen, path, washed ? PAPER : fill);
    if (washed) pen.wash(path, fill, box);
  };

  if (node.tag === 'g') {
    if (a['data-role'] === 'blob') blob(pen, node, weight, lw, fill ?? PAPER, washed, style.color);
    else for (const child of node.children) paintNode(pen, child, lw, color, part, recolor);
    return;
  }
  if (a['data-role'] === 'shadow') return shadow(pen, num(a['cx'], 0), num(a['rx'], 10), lw);

  if (node.tag === 'line') {
    pen.line(num(a['x1'], 0), num(a['y1'], 0), num(a['x2'], 0), num(a['y2'], 0), style);
  } else if (node.tag === 'polyline' || node.tag === 'polygon') {
    const pts = numbers(a['points']);
    if (pts.length < 4) return;
    const closed = node.tag === 'polygon';
    const smooth = a['data-smooth'] === 'true';
    const shape = smooth ? smoothPath(pts, true) : polyPath(pts, true);
    colour(shape, bounds(pts));
    if (inked && smooth) pen.curve(pts, closed, style);
    else if (inked) pen.poly(pts, closed, style);
    hatchInside(pen, a, lw, shape, bounds(pts), paint);
  } else if (node.tag === 'ellipse' || node.tag === 'circle') {
    const cx = num(a['cx'], 0);
    const cy = num(a['cy'], 0);
    const rx = num(a['rx'] ?? a['r'], 1);
    const ry = num(a['ry'] ?? a['r'], 1);
    const turn = (num(/rotate\(\s*(-?[\d.]+)/.exec(a['transform'] ?? '')?.[1], 0) * Math.PI) / 180;
    const path = new Path2D();
    path.ellipse(cx, cy, rx, ry, turn, 0, Math.PI * 2);
    const box = [cx - rx, cy - ry, cx + rx, cy + ry];
    colour(path, box);
    if (inked && turn) {
      // The pen follows the turned ellipse.
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(turn);
      pen.ellipse(0, 0, rx, ry, style);
      ctx.restore();
    } else if (inked) pen.ellipse(cx, cy, rx, ry, style);
    hatchInside(pen, a, lw, path, box, paint);
  } else if (node.tag === 'path') {
    // Curves are filled as they are; the ink line goes on a polyline or polygon beside them.
    if (fill && a['d']) fillPath(pen, new Path2D(a['d']), fill);
  } else if (node.tag === 'text') {
    ctx.font = `${a['font-weight'] ?? '700'} ${num(a['font-size'], 10)}px Inter, sans-serif`;
    ctx.fillStyle = fill ?? INK;
    ctx.textAlign = a['text-anchor'] === 'middle' ? 'center' : 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(node.text, num(a['x'], 0), num(a['y'], 0));
  }
}

function fillPath(pen: Pen, path: Path2D, fill: string): void {
  pen.ctx.fillStyle = fill;
  pen.ctx.fill(path);
}

/**
 * Shade inside a shape (`data-hatch-gap`): hatch lines from `data-hatch-from` (default: its
 * left side) to its right side. The light comes from the upper left.
 */
function hatchInside(
  pen: Pen,
  a: Record<string, string>,
  lw: number,
  shape: Path2D,
  [left, top, right, bottom]: number[],
  paint: (value: string | undefined) => string | undefined = (v) => v,
): void {
  if (!a['data-hatch-gap']) return;
  const from = num(a['data-hatch-from'], left);
  const band = new Path2D();
  band.rect(from, top, right - from, bottom - top);
  pen.ctx.save();
  pen.ctx.clip(shape);
  pen.hatch(
    from,
    top,
    right - from,
    bottom - top,
    num(a['data-hatch-gap'], 4) * lw,
    num(a['data-hatch-angle'], 1.1),
    { width: lw * num(a['data-hatch-weight'], 0.55), color: paint(a['data-hatch-color']) },
    band,
    num(a['data-hatch-gap'], 4) * HATCH_GRID,
  );
  pen.ctx.restore();
}

/** A hatched shadow on the ground, cast to the right. */
function shadow(pen: Pen, cx: number, rx: number, lw: number): void {
  const clip = new Path2D();
  clip.ellipse(cx, 1, rx, rx * 0.16, 0, 0, Math.PI * 2);
  const style = { width: lw * 0.6, color: GRAPHITE };
  pen.hatch(cx - rx, -rx * 0.2, rx * 2, rx * 0.4, 3.2 * lw, -0.35, style, clip, 3.2 * HATCH_GRID);
}

/** Overlapping circles read as one mass (a tree's crown, a cloud), shaded on the right. */
function blob(
  pen: Pen,
  group: ArtNode,
  weight: number,
  lw: number,
  fill: string,
  washed: boolean,
  ink = INK,
): void {
  const discs = group.children
    .filter((n) => n.tag === 'circle')
    .map((n) => [num(n.attrs['cx'], 0), num(n.attrs['cy'], 0), num(n.attrs['r'], 1)]);
  if (!discs.length) return;
  const circles = (scale: number) => {
    const path = new Path2D();
    for (const [x, y, r] of discs) {
      path.moveTo(x + r * scale, y);
      path.arc(x, y, r * scale, 0, Math.PI * 2);
    }
    return path;
  };
  const whole = circles(1);
  const base = washed ? PAPER : fill;
  fillPath(pen, whole, base);
  for (const [x, y, r] of discs) pen.ellipse(x, y, r, r * 0.95, { width: weight, color: ink });
  // Paper over the inner outlines so the crown reads as one mass.
  fillPath(pen, circles(0.8), base);
  const top = Math.min(...discs.map(([, y, r]) => y - r));
  const bottom = Math.max(...discs.map(([, y, r]) => y + r));
  const right = Math.max(...discs.map(([x, , r]) => x + r));
  const left = Math.min(...discs.map(([x, , r]) => x - r));
  if (washed) pen.wash(whole, fill, [left, top, right, bottom]);
  const from = num(group.attrs['data-hatch-from'], right);
  if (from >= right) return;
  // Each clump is shaded on its lower right only: a crescent, the disc less the same disc
  // moved toward the light. Clumps toward the shaded side (`data-hatch-from`) get it.
  const style = { width: weight * 0.32, color: GRAPHITE };
  const ctx = pen.ctx;
  for (const [x, y, r] of discs) {
    if (x + r * 0.5 < from) continue;
    const crescent = new Path2D();
    crescent.arc(x, y, r, 0, Math.PI * 2);
    crescent.moveTo(x - r * 0.3 + r * 0.92, y - r * 0.32);
    crescent.arc(x - r * 0.3, y - r * 0.32, r * 0.92, 0, Math.PI * 2);
    ctx.save();
    ctx.clip(whole);
    ctx.clip(crescent, 'evenodd');
    pen.hatch(x - r, y - r, r * 2, r * 2, 3.4 * lw, 1.05, style, undefined, 3.4 * HATCH_GRID);
    ctx.restore();
  }
}

function polyPath(pts: readonly number[], closed: boolean): Path2D {
  const path = new Path2D();
  path.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) path.lineTo(pts[i], pts[i + 1]);
  if (closed) path.closePath();
  return path;
}

function bounds(pts: readonly number[]): number[] {
  const xs = pts.filter((_, i) => i % 2 === 0);
  const ys = pts.filter((_, i) => i % 2 === 1);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function num(value: string | undefined, fallback: number): number {
  const n = value === undefined ? Number.NaN : Number.parseFloat(value);
  return Number.isFinite(n) ? n : fallback;
}

function numbers(value: string | undefined): number[] {
  return (value ?? '')
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
}
