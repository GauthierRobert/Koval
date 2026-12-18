/**
 * The land that stands higher than the road (see `sketch-land`), painted over the flat
 * ground: for each strip of road and each side, the fields from the verge out to the edge of
 * the screen as one shape that follows the heights, the sides of the hills in light or in
 * shade, a pencil line along each ridge, and what lies on the fields (rows, furrows, hedges,
 * brush marks, flowers) draped over them.
 *
 * Strips are painted far to near, so a hill hides the road and the hills behind it; nothing
 * here goes below the flat ground of its strip, so the flat ground never needs painting
 * again. A fill costs about as much for one shape as for fifty (see `FillBatch`): strips are
 * painted a stretch of road at a time, one fill for all its shapes of a colour. Within a
 * stretch the order of two colours is lost, which would only show where two hills a few
 * dozen metres apart in depth overlap. What stands on the land or rides behind it is drawn
 * afterwards, cut at the top of the land in front of it (`topAt`).
 */
import { FillBatch } from './sketch-batch';
import { Course, ROAD_HALF_M, Terrain } from './sketch-course';
import {
  DETAIL_M,
  FIELD_M,
  GROUND_LAYERS,
  HEDGE_GONE_M,
  INNER_M,
  ROW_GAP_M,
  ROW_M,
  ROW_MIN_PX,
  Screen,
  drawMarks,
  fieldIndex,
  inStrip,
  roadVisibility,
  rowsOf,
  sideBit,
  stripTones,
} from './sketch-fields';
import { Ctx, GRAPHITE, INK, hash, mix } from './sketch-ink';
import { LAND_FROM_M, LandShape, VERGE_M, landHeight, landShapeAt } from './sketch-land';
import type { Look } from './sketch-looks';
import type { Slice } from './sketch-projection';

/** The raised land starts this far inside the level ground, under the edge of the verge. */
const UNDER_VERGE_M = 1;
/** Where the land's height is taken across the fields, metres from the road's middle. */
const OUTS = [
  LAND_FROM_M - UNDER_VERGE_M,
  LAND_FROM_M,
  9,
  14,
  20,
  INNER_M,
  36,
  50,
  70,
  100,
  150,
  240,
  400,
  700,
];
const INNER_AT = OUTS.indexOf(INNER_M);
/** One more point than `OUTS`: the land at the edge of the screen. */
const POINTS = OUTS.length + 1;
/** A shape reaches this far past the edge of the screen, px. */
const PAST_EDGE_PX = 8;
/** Hills grow out of the flat over the last part of the road that is drawn, not pop up. */
const GROWS_OVER = 0.3;
/**
 * Strips painted together: a stretch this long, metres of road, for strips nearer than each
 * distance (the last: any farther).
 */
const STRETCHES_M = [
  [150, 96],
  [500, 168],
  [Infinity, 336],
] as const;
/**
 * A side of a hill steep enough across the fields is in light or in shade: two washes each
 * way, and none on gentle ground. A veil over the picture is the dearest paint there is, so
 * only the sides that show the shape of the land get one.
 */
const SLOPES = [0.09, 0.2];
const SHADE_ALPHA = [0.09, 0.16];
const GLOW_ALPHA = [0.08, 0.14];
/** No wash right under the lens, where a strip is half the screen: all of it from the second on. */
const SHADE_FROM_M = [20, 80];
/** Past this the sides of the hills are one tone: the haze has them. */
const SHADE_GONE_M = 800;
const RIDGE_GONE_M = 900;
/** A ridge: the land behind it is turned away from the lens by this much, px. */
const RIDGE_PX = 0.5;
const FURROWS_M = [7, 11.5, 17, 25];
const FURROW_GONE_M = 600;
/** The top of the land is kept for this many columns of the screen (see `topAt`). */
const COLUMNS = 64;
/**
 * A drawing is not cut by the land within this many metres in front of it: that is the
 * slope it stands on, and its foot would lose a line of pixels to it.
 */
const OWN_GROUND_M = 14;

/** One side of the land across a slice of road, as it is on screen. */
interface Edge {
  shape: LandShape;
  /** Points held, from the verge out. */
  n: number;
  outs: Float32Array;
  hs: Float32Array;
  xs: Float32Array;
  ys: Float32Array;
}

function newEdge(): Edge {
  return {
    shape: { roll: 0, bank: 0 },
    n: 0,
    outs: new Float32Array(POINTS),
    hs: new Float32Array(POINTS),
    xs: new Float32Array(POINTS),
    ys: new Float32Array(POINTS),
  };
}

/** How much of its height the land has `z` metres away, of a road drawn `drawM` far. */
export function landGrown(z: number, drawM: number): number {
  return Math.min(1, Math.max(0, (drawM - z) / (drawM * GROWS_OVER)));
}

export interface LandPaint {
  /** The colours of the land at a road distance, in the light of the hour. */
  lookAt(d: number): Look;
  /** What darkens a side in shade, and what warms one in the light. */
  shade: string;
  glow: string;
}

/** Shapes of one colour: each a count of points, then their x and y. */
interface Wash {
  color: string;
  alpha: number;
  pts: number[];
}

/** Lines of one pen: each a count of points, then their x and y. */
interface Lines extends Wash {
  width: number;
}

/** Traces shapes or lines held as a count of points, then their x and y. */
function trace(ctx: Ctx, pts: readonly number[], closed: boolean): void {
  for (let i = 0; i < pts.length;) {
    const n = pts[i++];
    ctx.moveTo(pts[i], pts[i + 1]);
    for (let k = 1; k < n; k++) ctx.lineTo(pts[i + k * 2], pts[i + k * 2 + 1]);
    if (closed) ctx.closePath();
    i += n * 2;
  }
}

export class RaisedLand {
  /** Two per slice: its left side, then its right. */
  private edges: Edge[] = [];
  private slices: Slice[] = [];
  private course: Course | null = null;
  private screen: Screen | null = null;
  private paint: LandPaint | null = null;
  /** For each slice, the top of the land no farther than it, column by column. */
  private tops = new Float32Array(0);
  /** What the stretch being painted holds, in painting order. */
  private readonly washes = new Map<string, Wash>();
  private readonly shades = new Map<string, Wash>();
  private readonly hedgerows = new Map<string, Wash>();
  private readonly pens = new Map<string, Lines>();
  private readonly later: ((ctx: Ctx) => void)[] = [];
  private readonly marks = new FillBatch(GROUND_LAYERS);
  /** The strip being added: the one beyond slice `at - 1`. */
  private at = 1;

  /** Measures the land along the road of this frame; `paintAll` then paints it. */
  prepare(course: Course, slices: Slice[], screen: Screen, paint: LandPaint): void {
    this.course = course;
    this.slices = slices;
    this.screen = screen;
    this.paint = paint;
    while (this.edges.length < slices.length * 2) this.edges.push(newEdge());
    if (this.tops.length < slices.length * COLUMNS)
      this.tops = new Float32Array(slices.length * COLUMNS);
    for (let i = 0; i < slices.length; i++) {
      for (const side of [-1, 1]) this.measure(slices[i], side, this.edge(i, side), screen);
      this.skyline(i, screen.width);
    }
  }

  /** The sides (`LEFT`, `RIGHT`) where the strip beyond slice `i - 1` has raised land. */
  raised(i: number): number {
    let sides = 0;
    for (const side of [-1, 1])
      if (this.high(this.edge(i, side)) || this.high(this.edge(i - 1, side)))
        sides |= sideBit(side);
    return sides;
  }

  /** Paints all the raised land of the frame, far to near. */
  paintAll(ctx: Ctx): void {
    const slices = this.slices;
    let from = Infinity;
    for (let i = slices.length - 1; i > 0; i--) {
      const far = slices[i];
      const long = STRETCHES_M.find(([within]) => far.z < within)![1];
      if (from - slices[i - 1].d > long) {
        this.flush(ctx);
        from = far.d;
      }
      this.strip(i);
    }
    this.flush(ctx);
  }

  /**
   * The top of the raised land in front of road distance `d` at screen `x`, px from the top
   * of the screen: what is behind it shows only above. Infinity where none stands in the way.
   */
  topAt(x: number, d: number): number {
    const slices = this.slices;
    const before = d - OWN_GROUND_M;
    if (!slices.length || slices[0].d >= before) return Infinity;
    let lo = 0;
    let hi = slices.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (slices[mid].d < before) lo = mid;
      else hi = mid - 1;
    }
    const column = Math.floor((x / this.screen!.width) * COLUMNS);
    if (column < 0 || column >= COLUMNS) return Infinity;
    return this.tops[lo * COLUMNS + column];
  }

  private edge(i: number, side: number): Edge {
    return this.edges[i * 2 + (side < 0 ? 0 : 1)];
  }

  private high(e: Edge): boolean {
    return e.shape.roll > 0 || e.shape.bank > 0;
  }

  private measure(sl: Slice, side: number, e: Edge, screen: Screen): void {
    const grown = landGrown(sl.z, screen.drawM);
    const shape = landShapeAt(this.course!, sl.d, side);
    e.shape = { roll: shape.roll * grown, bank: shape.bank * grown };
    const edgeX = side > 0 ? screen.width + PAST_EDGE_PX : -PAST_EDGE_PX;
    const put = (k: number, out: number) => {
      const h = landHeight(e.shape, sl.d, side, out);
      e.outs[k] = out;
      e.hs[k] = h;
      e.xs[k] = sl.x + side * out * sl.s;
      e.ys[k] = sl.y - h * sl.s;
      return side > 0 ? e.xs[k] >= edgeX : e.xs[k] <= edgeX;
    };
    e.n = 0;
    for (let k = 0; k < OUTS.length; k++) {
      e.n = k + 1;
      if (put(k, OUTS[k])) return;
    }
    // A screen wider than the last point: the land at its edge.
    put(OUTS.length, Math.abs(edgeX - sl.x) / sl.s);
    e.n = POINTS;
  }

  /** The top of the land up to slice `i`, in each column of the screen. */
  private skyline(i: number, width: number): void {
    const tops = this.tops;
    const at = i * COLUMNS;
    if (i === 0) tops.fill(Infinity, 0, COLUMNS);
    else tops.copyWithin(at, at - COLUMNS, at);
    const wide = width / COLUMNS;
    for (const side of [-1, 1]) {
      const e = this.edge(i, side);
      if (!this.high(e)) continue;
      for (let k = 1; k < e.n; k++) {
        const [x0, x1] = side > 0 ? [e.xs[k - 1], e.xs[k]] : [e.xs[k], e.xs[k - 1]];
        const [y0, y1] = side > 0 ? [e.ys[k - 1], e.ys[k]] : [e.ys[k], e.ys[k - 1]];
        const first = Math.max(0, Math.ceil(x0 / wide - 0.5));
        const last = Math.min(COLUMNS - 1, Math.floor(x1 / wide - 0.5));
        for (let c = first; c <= last; c++) {
          const t = x1 > x0 ? ((c + 0.5) * wide - x0) / (x1 - x0) : 0;
          const y = y0 + (y1 - y0) * t;
          if (y < tops[at + c]) tops[at + c] = y;
        }
      }
    }
  }

  private wash(into: Map<string, Wash>, color: string, alpha: number): number[] {
    const a = Math.round(Math.min(1, alpha) * 16) / 16;
    const key = `${color}|${a}`;
    let w = into.get(key);
    if (!w) into.set(key, (w = { color, alpha: a, pts: [] }));
    return w.pts;
  }

  private pen(color: string, alpha: number, width: number): number[] {
    const a = Math.round(Math.min(1, alpha) * 4) / 4;
    const w = width < 2 ? Math.round(width * 4) / 4 : Math.round(width);
    const key = `${color}|${a}|${w}`;
    let l = this.pens.get(key);
    if (!l) this.pens.set(key, (l = { color, alpha: a, width: w, pts: [] }));
    return l.pts;
  }

  /** Paints the stretch collected: the fields, their light and shade, then what lies on them. */
  private flush(ctx: Ctx): void {
    for (const washes of [this.washes, this.shades, this.hedgerows]) {
      for (const w of washes.values()) {
        if (!w.alpha) continue;
        ctx.globalAlpha = w.alpha;
        ctx.fillStyle = w.color;
        ctx.beginPath();
        trace(ctx, w.pts, true);
        ctx.fill();
      }
      washes.clear();
    }
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    for (const l of this.pens.values()) {
      if (!l.alpha) continue;
      ctx.globalAlpha = l.alpha;
      ctx.strokeStyle = l.color;
      ctx.lineWidth = l.width;
      ctx.beginPath();
      trace(ctx, l.pts, false);
      ctx.stroke();
    }
    this.pens.clear();
    for (const draw of this.later) draw(ctx);
    this.later.length = 0;
    ctx.globalAlpha = 1;
    this.marks.flush(ctx);
  }

  /** The strip between slice `i` and the nearer one, added to the stretch. */
  private strip(i: number): void {
    const far = this.slices[i];
    const near = this.slices[i - 1];
    const sides = this.raised(i);
    if (!sides) return;
    this.at = i;
    const screen = this.screen!;
    const look = this.paint!.lookAt(far.d);
    const clip = Math.min(far.clip, screen.height);
    const { paint, baseOf } = stripTones(far, screen, look);
    const open = far.terrain === Terrain.Open;
    const detailed = roadVisibility(far.z) > 0 && far.z < DETAIL_M;
    const fade = Math.min(1, (DETAIL_M - far.z) / 120);
    const s = (far.s + near.s) / 2;
    for (const side of [-1, 1]) {
      if (!(sides & sideBit(side))) continue;
      const a = this.edge(i, side);
      const b = this.edge(i - 1, side);
      if (!this.above(a, b, clip)) continue;
      // Where the field by the road is painted in full, the one beyond starts at its edge.
      const solid = detailed && fade >= 1;
      const beyond = this.wash(this.washes, paint(baseOf(side, 1)), 1);
      this.shape(beyond, a, b, clip, solid ? INNER_AT : 0, POINTS);
      if (!detailed) continue;
      // The field by the road, and what is planted in it.
      const crop = open ? rowsOf(look, fieldIndex(far.d, side, 0), side) : null;
      const base = baseOf(side, 0);
      const soil = crop ? mix(base, '#4f6b3a', 0.22) : base;
      const flower = crop ? mix(crop, base, 0.16) : base;
      const fine = ROW_GAP_M * s >= ROW_MIN_PX;
      const ground = crop && !fine ? mix(flower, soil, ROW_GAP_M / (ROW_M + ROW_GAP_M)) : soil;
      this.shape(this.wash(this.washes, paint(ground), fade), a, b, clip, 0, INNER_AT);
      if (crop && fine) this.rows(far, near, a, b, side, paint(flower), fade, clip);
    }
    if (far.z < SHADE_GONE_M) this.shading(i, sides, far.z, clip);
    if (far.z < RIDGE_GONE_M) this.ridges(i, sides, far, clip);
    // A strip behind a crest of the road shows what stands above the crest, nothing more.
    if (!detailed || near.y > far.clip + 1) return;
    if (open && look.furrows && !look.rows && far.z < FURROW_GONE_M) this.furrows(far, near, sides);
    if (open && look.hedge && !look.ditches && far.z < HEDGE_GONE_M)
      this.hedges(far, near, sides, look, paint);
    drawMarks(this.marks, far, near, screen, look, sides, this.lift);
  }

  /** The land's height where something lies on it, metres, as the shapes have it. */
  private readonly lift = (d: number, side: number, out: number): number => {
    // The shape of the land there, between those of the two ends of the strip being painted.
    const far = this.slices[this.at];
    const near = this.slices[this.at - 1];
    const a = this.edge(this.at, side).shape;
    const b = this.edge(this.at - 1, side).shape;
    const t = Math.min(1, Math.max(0, (d - near.d) / (far.d - near.d || 1)));
    const shape = { roll: b.roll + (a.roll - b.roll) * t, bank: b.bank + (a.bank - b.bank) * t };
    return landHeight(shape, d, side, out);
  };

  /** True when some of the land between two edges shows above `clip`. */
  private above(a: Edge, b: Edge, clip: number): boolean {
    if (!this.high(a) && !this.high(b)) return false;
    for (let k = 0; k < a.n; k++) if (a.ys[k] < clip) return true;
    for (let k = 0; k < b.n; k++) if (b.ys[k] < clip) return true;
    return false;
  }

  /**
   * The land between points `from` and `to` of two edges, as one shape: out along the far
   * edge (a pixel higher, under the strip beyond: no seam between the two), back along the
   * near one. Nothing below `clip`, where nearer ground is.
   */
  private shape(pts: number[], a: Edge, b: Edge, clip: number, from: number, to: number): void {
    const firstA = Math.min(from, a.n - 1);
    const firstB = Math.min(from, b.n - 1);
    const lastA = Math.min(to, a.n - 1);
    const lastB = Math.min(to, b.n - 1);
    pts.push(lastA - firstA + lastB - firstB + 2);
    for (let k = firstA; k <= lastA; k++) pts.push(a.xs[k], Math.min(clip, a.ys[k] - 1));
    for (let k = lastB; k >= firstB; k--) pts.push(b.xs[k], Math.min(clip, b.ys[k]));
  }

  /** The sides of the hills: those that face the light a little warmer, the others in shade. */
  private shading(i: number, sides: number, z: number, clip: number): void {
    const near = Math.min(1, (z - SHADE_FROM_M[0]) / (SHADE_FROM_M[1] - SHADE_FROM_M[0]));
    const seen = Math.round(Math.min(near, (SHADE_GONE_M - z) / 250) * 8) / 8;
    if (seen <= 0) return;
    const { shade, glow } = this.paint!;
    for (const side of [-1, 1]) {
      if (!(sides & sideBit(side))) continue;
      const a = this.edge(i, side);
      const b = this.edge(i - 1, side);
      const n = Math.min(a.n, b.n) - 1;
      for (let k = 0; k < n; k++) {
        // Rising to the right of the screen, a side faces the light, which is on the left.
        const rise = (a.hs[k + 1] - a.hs[k] + b.hs[k + 1] - b.hs[k]) / 2;
        const slope = (side * rise) / (a.outs[k + 1] - a.outs[k]);
        const steep = SLOPES.findIndex((limit) => Math.abs(slope) < limit);
        const level = steep < 0 ? SLOPES.length : steep;
        if (!level) continue;
        const lit = slope > 0;
        const alpha = seen * (lit ? GLOW_ALPHA : SHADE_ALPHA)[level - 1];
        const into = this.wash(this.shades, lit ? glow : shade, alpha);
        into.push(
          4,
          a.xs[k],
          Math.min(clip, a.ys[k]),
          a.xs[k + 1],
          Math.min(clip, a.ys[k + 1]),
          b.xs[k + 1],
          Math.min(clip, b.ys[k + 1]),
          b.xs[k],
          Math.min(clip, b.ys[k]),
        );
      }
    }
  }

  /**
   * How much the land between slices `i` and `i - 1`, from point `k` to the next, faces the
   * lens: px, positive when its upper side is seen, negative when it is turned away (the far
   * side of a hill, or ground that stands above the eye).
   */
  private facing(i: number, side: number, k: number): number {
    const a = this.edge(i, side);
    const b = this.edge(i - 1, side);
    if (k + 1 >= a.n || k + 1 >= b.n) return 0;
    const cross =
      (a.xs[k + 1] - b.xs[k]) * (b.ys[k + 1] - a.ys[k]) -
      (a.ys[k + 1] - b.ys[k]) * (b.xs[k + 1] - a.xs[k]);
    const wide = Math.abs(a.xs[k + 1] - a.xs[k]) + Math.abs(b.xs[k + 1] - b.xs[k]) + 1;
    return (side * cross) / wide;
  }

  /**
   * A pencil line along the far edge of the strip wherever it is the skyline of a hill: the
   * land faces the lens on this side of the edge and is turned away on the other.
   */
  private ridges(i: number, sides: number, far: Slice, clip: number): void {
    if (i + 1 >= this.slices.length) return;
    const alpha = 0.5 * Math.min(1, (RIDGE_GONE_M - far.z) / 300);
    const pts = this.pen(INK, alpha, 1);
    for (const side of [-1, 1]) {
      if (!(sides & sideBit(side))) continue;
      const a = this.edge(i, side);
      let count = -1;
      for (let k = 0; k + 1 < a.n; k++) {
        const ridge =
          this.facing(i, side, k) > 0 &&
          this.facing(i + 1, side, k) < -RIDGE_PX &&
          a.ys[k] < clip &&
          a.ys[k + 1] < clip;
        if (!ridge) {
          count = -1;
          continue;
        }
        if (count < 0) {
          count = pts.length;
          pts.push(1, a.xs[k], a.ys[k]);
        }
        pts.push(a.xs[k + 1], a.ys[k + 1]);
        pts[count]++;
      }
    }
  }

  /** Where a point of a strip's land is on screen: at road distance `d`, `out` metres out. */
  private place(far: Slice, near: Slice, d: number, side: number, out: number) {
    const p = inStrip(far, near, d);
    return { x: p.x + side * out * p.s, y: p.y - this.lift(d, side, out) * p.s, s: p.s };
  }

  /** Rows planted along the road, each a stripe over the swell of its field. */
  private rows(
    far: Slice,
    near: Slice,
    a: Edge,
    b: Edge,
    side: number,
    color: string,
    alpha: number,
    clip: number,
  ): void {
    const from = ROAD_HALF_M + VERGE_M + 0.8;
    const pts = this.wash(this.washes, color, alpha);
    const corner = (sl: Slice, e: Edge, out: number) =>
      pts.push(
        sl.x + side * out * sl.s,
        Math.min(clip, sl.y - landHeight(e.shape, sl.d, side, out) * sl.s),
      );
    for (let out = from; out < INNER_M; out += ROW_M + ROW_GAP_M) {
      const end = Math.min(INNER_M, out + ROW_M);
      pts.push(4);
      corner(far, a, out);
      corner(far, a, end);
      corner(near, b, end);
      corner(near, b, out);
    }
  }

  /**
   * Furrows of the ploughed fields by the road, over the swell of the land. Thin shapes, not
   * strokes of the pen: all those of a stretch are one fill, whatever their widths.
   */
  private furrows(far: Slice, near: Slice, sides: number): void {
    const gone = Math.min(1, Math.max(0, (FURROW_GONE_M - far.z) / (FURROW_GONE_M * 0.45)));
    const half = (sl: Slice) => Math.max(sl.s * 0.025, 0.55 * gone) / 2;
    const [wf, wn] = [half(far), half(near)];
    const pts = this.wash(this.shades, GRAPHITE, 0.42);
    for (const side of [-1, 1]) {
      if (!(sides & sideBit(side))) continue;
      for (const out of FURROWS_M) {
        const p = this.place(far, near, far.d, side, out);
        const q = this.place(far, near, near.d, side, out);
        pts.push(4, p.x - wf, p.y, p.x + wf, p.y, q.x + wn, q.y, q.x - wn, q.y);
      }
    }
  }

  /** Hedges between the fields, running up and down the land they part. */
  private hedges(
    far: Slice,
    near: Slice,
    sides: number,
    look: Look,
    paint: (c: string) => string,
  ): void {
    const dark = paint(look.hedge!);
    const light = paint(mix(look.hedge!, '#e8f0c0', 0.25));
    const alpha = Math.min(1, (HEDGE_GONE_M - far.z) / 100);
    for (const side of [-1, 1]) {
      if (!(sides & sideBit(side))) continue;
      for (const band of [0, 1]) {
        // Borders of this band's fields inside the strip (as `drawHedges` has them).
        const off = side * 48 + band * 24;
        const first = Math.ceil((near.d + off) / FIELD_M) * FIELD_M - off;
        const from = band === 0 ? LAND_FROM_M : INNER_M;
        const to = band === 0 ? INNER_M : 120;
        for (let d = first; d < far.d; d += FIELD_M) {
          const outs = [from, ...OUTS.filter((o) => o > from && o < to), to];
          const line = outs.map((out) => this.place(far, near, d, side, out));
          const s = line[0].s;
          const thick = Math.max(1, 0.9 * s);
          // A band standing on the line of the border: `low` to `high` px above it.
          const band = (pts: number[], low: number, high: number) => {
            pts.push(line.length * 2);
            for (const p of line) pts.push(p.x, p.y - low);
            for (let k = line.length - 1; k >= 0; k--) pts.push(line[k].x, line[k].y - high);
          };
          band(this.wash(this.hedgerows, dark, alpha), 0, thick);
          if (s < 4) continue;
          // Near: the bushes' round tops, and the light on them.
          const r = 0.55 * s;
          const tops: number[] = [];
          for (let k = from + 0.6; k < Math.min(to, 60); k += 1.1) {
            const p = this.place(far, near, d, side, k);
            tops.push(p.x, p.y - thick - r * (0.2 + hash(Math.round(d) * 7 + k * 13) * 0.5));
          }
          const lit: number[] = [];
          band(lit, thick - Math.max(0.6, thick * 0.25), thick);
          this.later.push((ctx) => {
            ctx.globalAlpha = alpha;
            ctx.fillStyle = dark;
            ctx.beginPath();
            for (let k = 0; k < tops.length; k += 2) {
              ctx.moveTo(tops[k] + r, tops[k + 1]);
              ctx.arc(tops[k], tops[k + 1], r, 0, Math.PI * 2);
            }
            ctx.fill();
            ctx.fillStyle = light;
            ctx.beginPath();
            trace(ctx, lit, true);
            ctx.fill();
          });
        }
      }
    }
  }
}
