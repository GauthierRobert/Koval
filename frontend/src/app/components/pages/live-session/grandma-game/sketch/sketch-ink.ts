/**
 * Hand-drawn ink primitives for Canvas 2D, after rough.js: every line is drawn twice, slightly
 * bowed, with jittered and overshooting ends; circles are wobbly loops that do not quite
 * close; tone is laid with hatching. All randomness is seeded, so a drawing is the same
 * on every frame and only changes when the seed does (the "line boil").
 */
export const INK = '#2a2622';
export const PAPER = '#f6f1e6';
export const GRAPHITE = '#77716a';
export const PENCIL = '#a7a094';

const RGB = new Map<string, [number, number, number]>();

function rgbOf(hex: string): [number, number, number] {
  let rgb = RGB.get(hex);
  if (!rgb) {
    const n = Number.parseInt(hex.slice(1), 16);
    rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    RGB.set(hex, rgb);
  }
  return rgb;
}

/** Two `#rrggbb` colours mixed: `t` = 0 gives `a`, 1 gives `b`. A `#rrggbb` colour. */
export function mix(a: string, b: string, t: number): string {
  const [ar, ag, ab] = rgbOf(a);
  const [br, bg, bb] = rgbOf(b);
  const k = Math.min(1, Math.max(0, t));
  const c = (x: number, y: number) => Math.round(x + (y - x) * k);
  // Hex, so that a mixed colour can be mixed again.
  return `#${((c(ar, br) << 16) | (c(ag, bg) << 8) | c(ab, bb)).toString(16).padStart(6, '0')}`;
}

/**
 * A rounded path guided by `pts` (x, y pairs): it runs through the middle of each side and
 * bends toward each point, as a hand rounds off the corners of a shape.
 */
export function smoothPath(pts: readonly number[], closed: boolean): Path2D {
  const path = new Path2D();
  traceSmooth(path, pts, closed);
  return path;
}

function traceSmooth(
  to: {
    moveTo(x: number, y: number): void;
    lineTo(x: number, y: number): void;
    quadraticCurveTo(a: number, b: number, x: number, y: number): void;
  },
  pts: readonly number[],
  closed: boolean,
): void {
  const n = pts.length / 2;
  if (n < 2) return;
  const mid = (i: number, j: number) => [
    (pts[i * 2] + pts[j * 2]) / 2,
    (pts[i * 2 + 1] + pts[j * 2 + 1]) / 2,
  ];
  if (closed) {
    const [sx, sy] = mid(n - 1, 0);
    to.moveTo(sx, sy);
    for (let i = 0; i < n; i++) {
      const [mx, my] = mid(i, (i + 1) % n);
      to.quadraticCurveTo(pts[i * 2], pts[i * 2 + 1], mx, my);
    }
    return;
  }
  to.moveTo(pts[0], pts[1]);
  for (let i = 1; i < n - 1; i++) {
    const [mx, my] = mid(i, i + 1);
    to.quadraticCurveTo(pts[i * 2], pts[i * 2 + 1], mx, my);
  }
  to.lineTo(pts[n * 2 - 2], pts[n * 2 - 1]);
}

export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type Surface = HTMLCanvasElement | OffscreenCanvas;

/** A drawing surface that works on the page and in a worker (no document there). */
export function makeSurface(width: number, height: number): Surface {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

/**
 * `opaque`: nothing shows through this surface (the picture itself, the sky). The browser
 * then copies it without blending, which is several times faster without a graphics card.
 */
export function context2d(surface: Surface, opaque = false): Ctx | null {
  return (surface as HTMLCanvasElement).getContext('2d', { alpha: !opaque }) as Ctx | null;
}

/** Deterministic hash of an integer to [0, 1). */
export function hash(n: number): number {
  let t = (n | 0) + 0x6d2b79f5;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Smooth 1D value noise in [-1, 1]. */
export function noise1(x: number, seed = 0): number {
  const i = Math.floor(x);
  const f = x - i;
  const a = hash(i * 374761 + seed * 668265) * 2 - 1;
  const b = hash((i + 1) * 374761 + seed * 668265) * 2 - 1;
  const u = f * f * (3 - 2 * f);
  return a + (b - a) * u;
}

export interface StrokeStyle {
  /** Line width, px. */
  width?: number;
  color?: string;
  /** 0: ruler-straight, 1: loose hand. */
  rough?: number;
  /** A second, thinner pass beside the first. Default true. */
  double?: boolean;
}

/** A seeded pen that draws in the current transform of a 2D context. */
export class Pen {
  private state: number;
  private readonly seed: number;

  constructor(
    readonly ctx: Ctx,
    seed: number,
  ) {
    this.seed = seed >>> 0 || 1;
    this.state = this.seed;
  }

  /**
   * Restarts the hand at a point that depends only on the pen's seed and `part`. Called
   * before each part of a drawing, the part is traced the same way whatever was drawn
   * before it: a drawing baked at several sizes is then the same drawing at each of them.
   */
  restart(part: number): void {
    this.state = (this.seed + Math.imul(part + 1, 0x9e3779b1)) >>> 0 || 1;
  }

  rand(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    return hash(this.state);
  }

  /** Signed random in [-1, 1]. */
  private r(): number {
    return this.rand() * 2 - 1;
  }

  line(x1: number, y1: number, x2: number, y2: number, style: StrokeStyle = {}): void {
    this.passes(style, (rough) => this.bowed(x1, y1, x2, y2, rough));
  }

  /** An open or closed polyline, each segment bowed. */
  poly(points: readonly number[], closed: boolean, style: StrokeStyle = {}): void {
    this.passes(style, (rough) => {
      const n = points.length / 2;
      const last = closed ? n : n - 1;
      for (let i = 0; i < last; i++) {
        const j = (i + 1) % n;
        this.bowed(points[i * 2], points[i * 2 + 1], points[j * 2], points[j * 2 + 1], rough);
      }
    });
  }

  /** A rounded line guided by `points` (see `smoothPath`), each point nudged by the hand. */
  curve(points: readonly number[], closed: boolean, style: StrokeStyle = {}): void {
    let size = 0;
    for (let i = 2; i < points.length; i += 2)
      size = Math.max(size, Math.hypot(points[i] - points[0], points[i + 1] - points[1]));
    this.passes(style, (rough) => {
      const j = Math.min(1.6, size * 0.012 + 0.2) * rough;
      traceSmooth(
        this.ctx,
        points.map((v) => v + this.r() * j),
        closed,
      );
    });
  }

  /**
   * Watercolour inside `path`: a wash that sits a little off the line, pigment pooled along
   * its edge, and a bloom or two where the brush was wetter. `size` is the shape's extent.
   */
  wash(path: Path2D, color: string, [left, top, right, bottom]: readonly number[]): void {
    const ctx = this.ctx;
    const w = right - left;
    const h = bottom - top;
    const size = Math.max(w, h);
    const alpha = ctx.globalAlpha;
    ctx.save();
    ctx.translate(this.r() * size * 0.02, this.r() * size * 0.02);
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha * 0.62;
    ctx.fill(path);
    ctx.clip(path);
    ctx.globalAlpha = alpha * 0.3;
    ctx.strokeStyle = color;
    ctx.lineWidth = size * 0.07;
    ctx.stroke(path);
    ctx.globalAlpha = alpha * 0.14;
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      ctx.ellipse(
        left + this.rand() * w,
        top + this.rand() * h,
        size * (0.15 + this.rand() * 0.2),
        size * (0.1 + this.rand() * 0.15),
        this.rand() * 3,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    ctx.restore();
  }

  /** A closed shape painted in watercolour over paper, then inked. */
  painted(points: readonly number[], style: StrokeStyle, color: string): void {
    const path = new Path2D();
    path.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) path.lineTo(points[i], points[i + 1]);
    path.closePath();
    this.ctx.fillStyle = PAPER;
    this.ctx.fill(path);
    const xs = points.filter((_, i) => i % 2 === 0);
    const ys = points.filter((_, i) => i % 2 === 1);
    this.wash(path, color, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
    this.poly(points, true, style);
  }

  /** A wobbly ellipse that overshoots its start, as a quick hand draws it. */
  ellipse(cx: number, cy: number, rx: number, ry: number, style: StrokeStyle = {}): void {
    this.passes(style, (rough) => this.loop(cx, cy, rx, ry, rough));
  }

  /** Fill a shape with paper (to hide what is behind it), then ink its outline. */
  shape(points: readonly number[], style: StrokeStyle = {}, fill = PAPER): void {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    this.poly(points, true, style);
  }

  disc(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    style: StrokeStyle = {},
    fill = PAPER,
  ): void {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    this.ellipse(cx, cy, rx, ry, style);
  }

  /**
   * Parallel hatch lines across the box (x, y, w, h), clipped to `clip` if given: the pen's
   * way of laying a tone. `gap` is the spacing, `angle` the direction (radians).
   */
  hatch(
    x: number,
    y: number,
    w: number,
    h: number,
    gap: number,
    angle: number,
    style: StrokeStyle = {},
    clip?: Path2D,
    grid?: number,
  ): void {
    const ctx = this.ctx;
    ctx.save();
    if (clip) ctx.clip(clip);
    const cx = x + w / 2;
    const cy = y + h / 2;
    const reach = Math.hypot(w, h) / 2;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const s = { double: false, rough: 0.6, ...style };
    const stroke = (t: number) => {
      const px = cx - dy * t;
      const py = cy + dx * t;
      this.line(px - dx * reach, py - dy * reach, px + dx * reach, py + dy * reach, s);
    };
    if (grid) {
      // Lines sit on a fixed grid and a wider `gap` only skips some of them (every 2nd,
      // 4th…): the same shading at every size, thinned out when small.
      const stride = 2 ** Math.max(0, Math.round(Math.log2(gap / grid)));
      const last = Math.floor(reach / grid);
      for (let k = -last; k <= last; k++) {
        if (((k % stride) + stride) % stride !== 0) continue;
        this.restart(7000 + k);
        stroke((k + this.r() * 0.2) * grid);
      }
    } else for (let t = -reach; t <= reach; t += gap * (0.8 + this.rand() * 0.4)) stroke(t);
    ctx.restore();
  }

  private passes(style: StrokeStyle, draw: (rough: number) => void): void {
    const ctx = this.ctx;
    const width = style.width ?? 1.6;
    const rough = style.rough ?? 1;
    ctx.strokeStyle = style.color ?? INK;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = width;
    ctx.beginPath();
    draw(rough);
    ctx.stroke();
    if (style.double !== false && rough > 0) {
      const alpha = ctx.globalAlpha;
      ctx.globalAlpha = alpha * 0.55;
      ctx.lineWidth = width * 0.6;
      ctx.beginPath();
      draw(rough * 1.3);
      ctx.stroke();
      ctx.globalAlpha = alpha;
    }
  }

  /** One segment: ends jittered and a little long, the middle bowed off the straight line. */
  private bowed(x1: number, y1: number, x2: number, y2: number, rough: number): void {
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 0.01) return;
    const j = Math.min(2.2, len * 0.025 + 0.25) * rough;
    const over = 1 + this.rand() * 0.04 * rough;
    const ux = (x2 - x1) / len;
    const uy = (y2 - y1) / len;
    const ax = x1 + this.r() * j - ux * len * (over - 1);
    const ay = y1 + this.r() * j - uy * len * (over - 1);
    const bx = x2 + this.r() * j + ux * len * (over - 1);
    const by = y2 + this.r() * j + uy * len * (over - 1);
    const bow = this.r() * Math.min(3, len * 0.03) * rough;
    const mx = (ax + bx) / 2 - uy * bow;
    const my = (ay + by) / 2 + ux * bow;
    this.ctx.moveTo(ax, ay);
    this.ctx.quadraticCurveTo(mx, my, bx, by);
  }

  private loop(cx: number, cy: number, rx: number, ry: number, rough: number): void {
    const steps = 10;
    const start = this.rand() * Math.PI * 2;
    const sweep = Math.PI * 2 + (0.25 + this.rand() * 0.35) * rough;
    const pts: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const a = start + (sweep * i) / steps;
      const k = 1 + this.r() * 0.05 * rough;
      pts.push(cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k);
    }
    const ctx = this.ctx;
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length - 2; i += 2) {
      const mx = (pts[i] + pts[i + 2]) / 2;
      const my = (pts[i + 1] + pts[i + 3]) / 2;
      ctx.quadraticCurveTo(pts[i], pts[i + 1], mx, my);
    }
    ctx.lineTo(pts[pts.length - 2], pts[pts.length - 1]);
  }
}
