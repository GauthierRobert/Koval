/**
 * The sprite sheet: every baked drawing of the sketch world (scenery, riders) sits on one
 * large canvas and is copied from there. One image for the graphics card instead of hundreds,
 * and a memory cost fixed by the sheet's size. Drawings are packed as they are first needed;
 * a full sheet is wiped when the next frame begins and refilled with what is on screen.
 *
 * Never wiped in the middle of a frame: a slot handed out earlier in that frame (the drawing
 * about to be stamped, the rider pose kept between baking frames) would then point at cleared
 * pixels, or at whatever was packed there since, and a scrap of another drawing would show.
 */
import { Ctx, Surface, context2d, makeSurface } from './sketch-ink';

export interface Slot {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Clear pixels kept around each drawing, so a scaled copy never picks up its neighbour. */
const PAD = 2;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Places rectangles on a square sheet. It keeps the list of free rectangles: a drawing goes
 * in the one it fits most snugly, and what is left of that one is cut in two. Drawings of
 * very different sizes (a far bush, a near church, the riders) then share the sheet without
 * much waste. Nothing is ever freed one by one: a full sheet is reset. Pure.
 */
export class SheetPacker {
  private free: Rect[];

  constructor(readonly side: number) {
    this.free = [{ x: 0, y: 0, w: side, h: side }];
  }

  place(w: number, h: number): { x: number; y: number } | null {
    const pw = w + PAD;
    const ph = h + PAD;
    let at = -1;
    let snug = Infinity;
    this.free.forEach((r, i) => {
      if (pw > r.w || ph > r.h) return;
      const spare = Math.min(r.w - pw, r.h - ph);
      if (spare < snug) [at, snug] = [i, spare];
    });
    if (at < 0) return null;
    const r = this.free[at];
    // Cut so that the larger leftover stays in one piece.
    const tall = r.w - pw > r.h - ph;
    const right = { x: r.x + pw, y: r.y, w: r.w - pw, h: tall ? r.h : ph };
    const below = { x: r.x, y: r.y + ph, w: tall ? pw : r.w, h: r.h - ph };
    this.free.splice(at, 1, ...[right, below].filter((f) => f.w > PAD && f.h > PAD));
    return { x: r.x, y: r.y };
  }

  reset(): void {
    this.free = [{ x: 0, y: 0, w: this.side, h: this.side }];
  }
}

/** New drawings join the sheet on one frame in this many. */
const BAKE_EVERY = 8;

export class Atlas {
  readonly canvas: Surface;
  /** How many times the sheet filled up and was wiped. */
  wipes = 0;
  private readonly ctx: Ctx | null;
  private readonly packer: SheetPacker;
  private readonly slots = new Map<string, Slot>();
  private frame = 0;
  /** A drawing did not fit: the sheet is wiped when the next frame begins. */
  private full = false;
  /** The frame the sheet was last wiped on. */
  private wipedOn = -1;

  /** Call once per frame, before anything is drawn: a sheet found full is wiped now. */
  beginFrame(): void {
    this.frame++;
    if (this.full) this.wipe();
  }

  /**
   * True on the frames when new drawings may be added. Every change to the sheet makes the
   * browser copy all of it before the next stamp (megabytes, on a machine without a
   * graphics card): changes are gathered on one frame in a few, and what is missing in
   * between borrows a drawing that is already there.
   */
  get open(): boolean {
    return this.frame % BAKE_EVERY === 0;
  }

  constructor(readonly side: number) {
    this.canvas = makeSurface(side, side);
    this.ctx = context2d(this.canvas);
    this.packer = new SheetPacker(side);
  }

  get(key: string): Slot | undefined {
    return this.slots.get(key);
  }

  /**
   * Draws a new `w` × `h` px drawing on the sheet. `paint` gets a context whose origin is
   * the drawing's top-left corner, clipped to its box. Null when the sheet is full: it is wiped
   * when the next frame begins, unless it was already wiped on this one (a fresh sheet that
   * cannot take it would only be wiped again on every frame).
   */
  add(key: string, w: number, h: number, paint: (ctx: Ctx) => void): Slot | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    const at = this.packer.place(w, h);
    if (!at) {
      if (this.wipedOn !== this.frame) this.full = true;
      return null;
    }
    const slot: Slot = { x: at.x, y: at.y, w, h };
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, at.x, at.y);
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    paint(ctx);
    ctx.restore();
    this.slots.set(key, slot);
    return slot;
  }

  wipe(): void {
    this.wipes++;
    this.full = false;
    this.wipedOn = this.frame;
    this.packer.reset();
    this.slots.clear();
    if (!this.ctx) return;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.side, this.side);
  }
}

/** Side of the sheet for a screen: room for the near scenery and both riders, capped. */
export function atlasSide(width: number, height: number, dpr: number): number {
  const wanted = Math.max(width, height) * dpr * 1.45;
  return Math.min(4096, Math.max(1024, Math.ceil(wanted / 256) * 256));
}
