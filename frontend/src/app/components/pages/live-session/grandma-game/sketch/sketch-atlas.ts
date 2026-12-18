/**
 * The sprite sheet: every baked drawing of the sketch world (scenery, riders) sits on a few
 * large canvases, its pages, and is copied from there. A handful of images for the graphics
 * card instead of hundreds, and a memory cost fixed by the sheet's size. Drawings are packed
 * as they are first needed.
 *
 * Changing a canvas that was just copied from makes the browser duplicate all of it first
 * (megabytes, on a machine without a graphics card: 25 ms for one page-sized sheet). So:
 * - a new drawing is not inked when it is asked for, in the middle of a frame, but when the
 *   next frame begins, with all the others, before anything is stamped: one duplication for
 *   the lot, where each drawing used to cost its own;
 * - the sheet is cut in four pages, and new drawings go to the page being filled: only that
 *   quarter is duplicated;
 * - new drawings are only taken on one frame in a few (`open`).
 * What is missing meanwhile borrows a drawing that is already there.
 *
 * A full sheet is tidied when the next frame begins: the drawings used in the last couple of
 * seconds are copied, as they are, onto fresh pages, and the rest is let go. Nothing has to
 * be inked again, so the ride does not stutter each time the scenery has filled the sheet
 * (every few hundred metres of road); inking everything on screen again took half a second.
 *
 * Never tidied or wiped in the middle of a frame: a slot handed out earlier in that frame (the
 * drawing about to be stamped) would then point at cleared pixels, or at whatever was packed
 * there since, and a scrap of another drawing would show.
 */
import { Ctx, Surface, context2d, makeSurface } from './sketch-ink';

export interface Slot {
  /** The page the drawing is on. A tidy-up moves it: read it when stamping, never keep it. */
  sheet: Surface;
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
 * Places rectangles on a square page. It keeps the list of free rectangles: a drawing goes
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

/** New drawings join the sheet this often at most, ms (one frame in eight at 60 a second). */
const BAKE_INTERVAL_MS = 130;
/** A drawing used within this long survives a tidy-up, ms (by the clock: frames may be slow). */
const KEEP_MS = 2000;
/** A sheet that fills again right after a tidy-up is left alone for this long, ms. */
const TIDY_MIN_MS = 500;
/** Share of the sheet still in use after a tidy-up above which it is too small. */
const CROWDED = 0.62;
/** Pages across and down. */
const PAGES_ACROSS = 2;
/**
 * A sheet asked to shrink does so this much later, ms: by then the drawings of the size
 * before, which stand in while those of the new size are inked, are no longer needed.
 */
const SHRINK_AFTER_MS = 4000;

/** A slot and when it was last asked for (the frame's time, ms). */
interface Held extends Slot {
  used: number;
}

interface Page {
  canvas: Surface;
  ctx: Ctx;
  packer: SheetPacker;
}

/** A drawing asked for during a frame, inked when the next one begins. */
interface Waiting {
  w: number;
  h: number;
  paint: (ctx: Ctx) => void;
}

export class Atlas {
  /** How many times the sheet was emptied: everything has to be inked again. */
  wipes = 0;
  /** How many times a full sheet was tidied (see the file comment). */
  tidies = 0;
  /** Changes whenever drawings may have moved or gone: a slot kept from before is stale. */
  generation = 0;
  /** The last tidy-up left the sheet mostly in use: it is too small for this much detail. */
  crowded = false;
  /** True while a picture is prepared out of sight: ink what it needs at once. */
  eager = false;
  /** Side of one page, px. */
  private pageSide: number;
  /** Side of a square with the area of all the pages, px. */
  private wide: number;
  /** The side asked for (see `resize`) and when it applies, ms; 0: none. */
  private resizeTo = 0;
  private resizeAt = 0;
  /** Pages are made as they are needed: a bare landscape never fills the four. */
  private pages: Page[] = [];
  /** The page new drawings go to first. */
  private writing = 0;
  private readonly slots = new Map<string, Held>();
  private readonly waiting = new Map<string, Waiting>();
  private waitingPx = 0;
  /** When the frame being drawn began, ms. */
  private now = 0;
  /** A drawing did not fit: the sheet is tidied when a next frame begins. */
  private full = false;
  private tidiedOn = Number.NEGATIVE_INFINITY;
  private opened = Number.NEGATIVE_INFINITY;
  private openNow = true;

  /** `side`: the side of a square with the area of all the pages. */
  constructor(side: number) {
    this.wide = side;
    this.pageSide = Math.ceil(side / PAGES_ACROSS);
  }

  get side(): number {
    return this.wide;
  }

  /**
   * Another size of sheet, for a picture that changed size or sharpness. The drawings stay:
   * when the next frame begins those in use are moved onto pages of the new size (a larger
   * sheet at once, a smaller one a few seconds later, see `SHRINK_AFTER_MS`), so nothing has
   * to be inked again just because the sheet changed.
   */
  resize(side: number, now = performance.now()): void {
    this.resizeTo = side === this.wide ? 0 : side;
    this.resizeAt = side > this.wide ? now : now + SHRINK_AFTER_MS;
  }

  /**
   * Call once per frame, before anything is drawn: a sheet found full is tidied, then the
   * drawings asked for during the last frame are inked.
   */
  beginFrame(now = performance.now()): void {
    this.now = now;
    // By the clock, not by counting frames: a slow machine draws few frames a second and
    // would otherwise wait eight of them, most of a second, for each batch of drawings.
    this.openNow = now - this.opened >= BAKE_INTERVAL_MS - 4;
    if (this.openNow) this.opened = now;
    if (this.resizeTo && now >= this.resizeAt) {
      this.wide = this.resizeTo;
      this.pageSide = Math.ceil(this.wide / PAGES_ACROSS);
      this.resizeTo = 0;
      this.tidy();
      // Two sizes of every drawing share the sheet for a moment: that says nothing of its room.
      this.crowded = false;
    } else if (this.full && now - this.tidiedOn >= TIDY_MIN_MS) this.tidy();
    for (const [key, d] of this.waiting)
      if (d.w <= this.largest && d.h <= this.largest) this.ink(key, d.w, d.h, d.paint);
    this.waiting.clear();
    this.waitingPx = 0;
  }

  /** True on the frames when new drawings may be asked for (see the file comment). */
  get open(): boolean {
    return this.eager || this.openNow;
  }

  /** Drawings on the sheet. */
  get size(): number {
    return this.slots.size;
  }

  /** The widest or tallest drawing a page takes, px. */
  get largest(): number {
    return this.pageSide - PAD;
  }

  /** Pixels of the drawings waiting to be inked: what the next frame will have to pay for. */
  get waitingArea(): number {
    return this.waitingPx;
  }

  /** The drawing baked under `key`, if any. Asking for it keeps it through a tidy-up. */
  get(key: string): Slot | undefined {
    const slot = this.slots.get(key);
    if (slot) slot.used = this.now;
    return slot;
  }

  /** True when `key` was asked for and is waiting for the next frame to be inked. */
  awaits(key: string): boolean {
    return this.waiting.has(key);
  }

  /**
   * Asks for a new `w` × `h` px drawing. `paint` gets a context whose origin is the
   * drawing's top-left corner, clipped to its box. It is inked when the next frame begins
   * and can be had with `get` from then on: this returns null, and the caller shows
   * something else meanwhile. Only while `eager` is it inked at once and returned.
   */
  add(key: string, w: number, h: number, paint: (ctx: Ctx) => void): Slot | null {
    // Larger than a page: it will never fit, and no tidy-up would help.
    if (w > this.largest || h > this.largest) return null;
    if (this.eager) return this.ink(key, w, h, paint);
    if (!this.waiting.has(key)) {
      this.waiting.set(key, { w, h, paint });
      this.waitingPx += w * h;
    }
    return null;
  }

  /** Empties the sheet: every drawing is inked again (another light, another font). */
  wipe(): void {
    this.wipes++;
    this.generation++;
    this.full = false;
    this.crowded = false;
    this.writing = 0;
    this.slots.clear();
    this.waiting.clear();
    this.waitingPx = 0;
    for (const page of this.pages) {
      page.packer.reset();
      page.ctx.setTransform(1, 0, 0, 1, 0, 0);
      page.ctx.clearRect(0, 0, this.pageSide, this.pageSide);
    }
  }

  /** The sheet is replaced by another: its pages' memory goes back now. */
  release(): void {
    this.slots.clear();
    this.waiting.clear();
    for (const page of this.pages) page.canvas.width = page.canvas.height = 0;
    this.pages = [];
  }

  /** Inks a drawing on a page. Null when no page has room: the sheet is full. */
  private ink(key: string, w: number, h: number, paint: (ctx: Ctx) => void): Slot | null {
    const at = this.place(w, h);
    if (!at) {
      this.full = true;
      return null;
    }
    const { ctx, canvas } = at.page;
    const slot: Held = { sheet: canvas, x: at.x, y: at.y, w, h, used: this.now };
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

  /**
   * Room for a drawing: on the page being filled, else on another (and it becomes the one
   * being filled: the drawings of one frame then land together), else on a new page.
   */
  private place(w: number, h: number): { page: Page; x: number; y: number } | null {
    const n = this.pages.length;
    for (let i = 0; i < n; i++) {
      const index = (this.writing + i) % n;
      const at = this.pages[index].packer.place(w, h);
      if (!at) continue;
      this.writing = index;
      return { page: this.pages[index], ...at };
    }
    if (n >= PAGES_ACROSS * PAGES_ACROSS) return null;
    const canvas = makeSurface(this.pageSide, this.pageSide);
    const ctx = context2d(canvas);
    if (!ctx) return null;
    const page = { canvas, ctx, packer: new SheetPacker(this.pageSide) };
    this.pages.push(page);
    this.writing = n;
    const at = page.packer.place(w, h);
    return at && { page, ...at };
  }

  /**
   * Moves the drawings still in use onto fresh pages, the tallest first (they pack best),
   * and lets the others go. The slots are moved in place: one handed out earlier and kept
   * (a rider's last pose) still points at its drawing.
   */
  private tidy(): void {
    const old = this.pages;
    const from = this.now - KEEP_MS;
    const kept = [...this.slots].filter(([, s]) => s.used >= from).sort((a, b) => b[1].h - a[1].h);
    this.pages = [];
    this.writing = 0;
    this.slots.clear();
    let area = 0;
    for (const [key, slot] of kept) {
      const at = this.place(slot.w, slot.h);
      if (!at) continue;
      const { x, y, w, h } = slot;
      at.page.ctx.drawImage(slot.sheet, x, y, w, h, at.x, at.y, w, h);
      slot.sheet = at.page.canvas;
      slot.x = at.x;
      slot.y = at.y;
      this.slots.set(key, slot);
      area += (w + PAD) * (h + PAD);
    }
    // The old pages' memory goes back now, not when the collector gets to it.
    for (const page of old) page.canvas.width = page.canvas.height = 0;
    this.full = false;
    this.tidiedOn = this.now;
    this.tidies++;
    this.generation++;
    this.crowded = area > (this.pageSide * PAGES_ACROSS) ** 2 * CROWDED;
  }
}

/**
 * The smallest sheet: a small screen still shows a forest of a dozen kinds of trees, each at
 * several sizes. Its pages are only made as they fill (4 MB each at this size).
 */
const MIN_SIDE = 2048;

/**
 * Side of the sheet for a screen: room for the near scenery and both riders, capped. The
 * riders' size follows the screen's height and every pedal position of both is kept (a
 * quarter of the sheet on a wide screen): a tall, narrow screen needs a sheet sized by its
 * height, or the riders leave the scenery no room and it is drawn coarser and coarser.
 */
export function atlasSide(width: number, height: number, dpr: number): number {
  const wanted = Math.max(Math.max(width, height) * 1.45, height * 2.26) * dpr;
  return Math.min(4096, Math.max(MIN_SIDE, Math.ceil(wanted / 256) * 256));
}
