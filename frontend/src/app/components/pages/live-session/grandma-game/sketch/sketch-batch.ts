/**
 * Collects flat fills (quads, rectangles, discs) and paints them in as few canvas calls as
 * possible: one `fill()` per layer, colour and opacity, instead of one per shape. A canvas
 * fill costs about the same for one shape as for fifty, wherever the drawing is rasterised
 * (a graphics card, or the browser's GPU process in software), so the painted ground of a
 * frame goes from hundreds of fills to a few dozen.
 *
 * Layers keep the painting order of what overlaps: everything on a lower layer is painted
 * before anything on a higher one. Within a layer, shapes must not overlap (or not visibly):
 * their order is lost. Shapes of one fill are joined (non-zero), so two that overlap are not
 * painted twice: a translucent stroke does not darken where two strips meet.
 */
import type { Ctx } from './sketch-ink';

/** Opacity is rounded to this many steps: shapes a hair apart in opacity share a fill. */
const ALPHA_STEPS = 16;
/** Kept between frames so steady scenes allocate nothing; dropped past this many keys. */
const MAX_KEYS = 600;

const QUAD = 0;
const DISC = 1;

/** One fill: a colour, an opacity, and the shapes to paint with them. */
interface Run {
  color: string;
  alpha: number;
  /** Shapes as numbers: a tag, then its coordinates. */
  ops: number[];
}

export class FillBatch {
  private readonly layers: Map<string, Run>[];
  private size = 0;
  /** True once a shape was added since the last flush. */
  private pending = false;

  constructor(layerCount: number) {
    this.layers = Array.from({ length: layerCount }, () => new Map<string, Run>());
  }

  get empty(): boolean {
    return !this.pending;
  }

  /** A quad between two screen rows: `[farLeft, farRight, nearLeft, nearRight]` x's. */
  quad(
    layer: number,
    color: string,
    alpha: number,
    [fl, fr, nl, nr]: readonly number[],
    top: number,
    bottom: number,
  ): void {
    const ops = this.run(layer, color, alpha);
    if (ops) ops.push(QUAD, fl, top, fr, top, nr, bottom, nl, bottom);
  }

  rect(layer: number, color: string, alpha: number, x: number, y: number, w: number, h: number) {
    if (!(w > 0 && h > 0)) return;
    const ops = this.run(layer, color, alpha);
    if (ops) ops.push(QUAD, x, y, x + w, y, x + w, y + h, x, y + h);
  }

  disc(layer: number, color: string, alpha: number, x: number, y: number, r: number): void {
    const ops = this.run(layer, color, alpha);
    if (ops) ops.push(DISC, x, y, r);
  }

  /** Paints everything collected, layer by layer, and empties the batch. */
  flush(ctx: Ctx): void {
    if (!this.pending) return;
    this.pending = false;
    for (const layer of this.layers) {
      for (const run of layer.values()) {
        const ops = run.ops;
        if (!ops.length) continue;
        ctx.globalAlpha = run.alpha;
        ctx.fillStyle = run.color;
        ctx.beginPath();
        for (let i = 0; i < ops.length;) {
          if (ops[i] === QUAD) {
            ctx.moveTo(ops[i + 1], ops[i + 2]);
            ctx.lineTo(ops[i + 3], ops[i + 4]);
            ctx.lineTo(ops[i + 5], ops[i + 6]);
            ctx.lineTo(ops[i + 7], ops[i + 8]);
            ctx.closePath();
            i += 9;
          } else {
            const [x, y, r] = [ops[i + 1], ops[i + 2], ops[i + 3]];
            ctx.moveTo(x + r, y);
            ctx.arc(x, y, r, 0, Math.PI * 2);
            i += 4;
          }
        }
        ctx.fill();
        ops.length = 0;
      }
    }
    ctx.globalAlpha = 1;
    if (this.size > MAX_KEYS) {
      for (const layer of this.layers) layer.clear();
      this.size = 0;
    }
  }

  private run(layer: number, color: string, alpha: number): number[] | null {
    const a = Math.round(Math.min(1, alpha) * ALPHA_STEPS) / ALPHA_STEPS;
    if (a <= 0) return null;
    const runs = this.layers[layer];
    const key = a === 1 ? color : `${color}|${a}`;
    let run = runs.get(key);
    if (!run) {
      run = { color, alpha: a, ops: [] };
      runs.set(key, run);
      this.size++;
    }
    this.pending = true;
    return run.ops;
  }
}
