import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Atlas, atlasSide } from './sketch-atlas';

/** Just enough of a 2D context for the sheet: it clips, paints, copies and clears. */
function fakeContext() {
  const noop = () => undefined;
  return {
    save: noop,
    restore: noop,
    setTransform: noop,
    beginPath: noop,
    rect: noop,
    clip: noop,
    clearRect: vi.fn(),
    drawImage: vi.fn(),
  };
}

const nothing = () => undefined;

/** One frame of a ride, `ms` after the last: long enough for the sheet to take drawings. */
function frames(atlas: Atlas, count: number, clock: { now: number }, ms = 200): void {
  for (let i = 0; i < count; i++) atlas.beginFrame((clock.now += ms));
}

describe('Atlas', () => {
  let contexts: ReturnType<typeof fakeContext>[];
  beforeEach(() => {
    contexts = [];
    const make = () => {
      const ctx = fakeContext();
      contexts.push(ctx);
      return ctx as unknown as CanvasRenderingContext2D;
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(make);
    if (typeof OffscreenCanvas !== 'undefined')
      vi.spyOn(OffscreenCanvas.prototype, 'getContext').mockImplementation(
        make as unknown as OffscreenCanvas['getContext'],
      );
  });
  afterEach(() => vi.restoreAllMocks());

  it('inks a drawing when the next frame begins, never in the middle of one', () => {
    const atlas = new Atlas(1024);
    const clock = { now: 0 };
    frames(atlas, 1, clock);
    const paint = vi.fn();
    // Asked for during the frame: nothing yet, the caller shows something else.
    expect(atlas.add('a', 100, 80, paint)).toBeNull();
    expect(atlas.get('a')).toBeUndefined();
    expect(atlas.awaits('a')).toBe(true);
    expect(atlas.waitingArea).toBe(8000);
    expect(paint).not.toHaveBeenCalled();
    // Asked again in the same frame: still one drawing.
    atlas.add('a', 100, 80, paint);
    expect(atlas.waitingArea).toBe(8000);
    frames(atlas, 1, clock);
    expect(paint).toHaveBeenCalledTimes(1);
    expect(atlas.get('a')).toMatchObject({ w: 100, h: 80 });
    expect(atlas.awaits('a')).toBe(false);
    expect(atlas.waitingArea).toBe(0);
  });

  it('inks at once while a picture is prepared out of sight', () => {
    const atlas = new Atlas(1024);
    atlas.beginFrame(0);
    atlas.eager = true;
    const paint = vi.fn();
    const slot = atlas.add('a', 100, 80, paint);
    expect(paint).toHaveBeenCalledTimes(1);
    expect(slot).not.toBeNull();
    expect(atlas.get('a')).toBe(slot);
  });

  it('opens for new drawings by the clock, not on every frame', () => {
    const atlas = new Atlas(1024);
    atlas.beginFrame(1000);
    expect(atlas.open).toBe(true);
    atlas.beginFrame(1016);
    expect(atlas.open).toBe(false);
    atlas.beginFrame(1140);
    expect(atlas.open).toBe(true);
  });

  it('fills one page after the other', () => {
    const atlas = new Atlas(1024);
    atlas.beginFrame(0);
    atlas.eager = true;
    // A page is 512 px: each of these takes most of one.
    const sheets = ['a', 'b', 'c', 'd'].map((key) => atlas.add(key, 400, 400, nothing)!.sheet);
    expect(new Set(sheets).size).toBe(4);
    // Small ones still fit beside them.
    expect(atlas.add('e', 60, 60, nothing)).not.toBeNull();
    // No fifth page.
    expect(atlas.add('f', 400, 400, nothing)).toBeNull();
  });

  it('tidies a full sheet when a frame begins: what was just used stays, the rest goes', () => {
    const atlas = new Atlas(1024);
    const clock = { now: 0 };
    atlas.eager = true;
    frames(atlas, 1, clock);
    const stale = atlas.add('stale', 400, 400, nothing)!;
    const kept = atlas.add('kept', 400, 400, nothing)!;
    atlas.add('c', 400, 400, nothing);
    atlas.add('d', 400, 400, nothing);
    // More than two seconds of ride during which only `kept` is drawn.
    for (let i = 0; i < 130; i++) {
      frames(atlas, 1, clock, 16);
      atlas.get('kept');
    }
    // Does not fit: refused, and nothing moves before the frame ends.
    expect(atlas.add('new', 400, 400, nothing)).toBeNull();
    expect(atlas.get('kept')).toBe(kept);
    expect(atlas.tidies).toBe(0);
    const generation = atlas.generation;
    frames(atlas, 1, clock, 16);
    expect(atlas.tidies).toBe(1);
    expect(atlas.wipes).toBe(0);
    expect(atlas.generation).toBe(generation + 1);
    expect(atlas.crowded).toBe(false);
    // The same slot object, moved to a fresh page: a reference kept by a caller still works.
    expect(atlas.get('kept')).toBe(kept);
    expect(kept.sheet).not.toBe(stale.sheet);
    expect(contexts.some((ctx) => ctx.drawImage.mock.calls.length === 1)).toBe(true);
    expect(atlas.get('stale')).toBeUndefined();
    expect(atlas.add('new', 400, 400, nothing)).not.toBeNull();
  });

  it('reports a sheet still mostly in use after a tidy-up as crowded', () => {
    const atlas = new Atlas(1024);
    const clock = { now: 0 };
    atlas.eager = true;
    frames(atlas, 1, clock);
    const keys = ['a', 'b', 'c', 'd'];
    for (const key of keys) atlas.add(key, 500, 500, nothing);
    expect(atlas.add('e', 500, 500, nothing)).toBeNull();
    frames(atlas, 1, clock);
    expect(atlas.tidies).toBe(1);
    expect(atlas.crowded).toBe(true);
    for (const key of keys) expect(atlas.get(key)).toBeDefined();
  });

  it('does not tidy again and again for a sheet that stays full', () => {
    const atlas = new Atlas(1024);
    const clock = { now: 0 };
    atlas.eager = true;
    frames(atlas, 1, clock);
    for (const key of ['a', 'b', 'c', 'd']) atlas.add(key, 500, 500, nothing);
    atlas.add('e', 500, 500, nothing);
    frames(atlas, 1, clock);
    expect(atlas.tidies).toBe(1);
    for (let i = 0; i < 10; i++) {
      for (const key of ['a', 'b', 'c', 'd']) atlas.get(key);
      atlas.add('e', 500, 500, nothing);
      frames(atlas, 1, clock, 16);
    }
    expect(atlas.tidies).toBe(1);
  });

  it('refuses a drawing larger than a page without calling the sheet full', () => {
    const atlas = new Atlas(1024);
    const clock = { now: 0 };
    atlas.eager = true;
    frames(atlas, 1, clock);
    expect(atlas.largest).toBe(510);
    expect(atlas.add('wide', 600, 100, nothing)).toBeNull();
    frames(atlas, 40, clock, 16);
    expect(atlas.tidies).toBe(0);
  });

  it('keeps what was used in the last seconds however slow the frames are', () => {
    const atlas = new Atlas(1024);
    const clock = { now: 0 };
    atlas.eager = true;
    frames(atlas, 1, clock);
    for (const key of ['a', 'b', 'c', 'd']) atlas.add(key, 400, 400, nothing);
    // Ten frames a second: `a` was last drawn three seconds ago, `b` half a second ago.
    frames(atlas, 25, clock, 100);
    atlas.get('b');
    frames(atlas, 5, clock, 100);
    atlas.add('e', 400, 400, nothing);
    frames(atlas, 1, clock, 100);
    expect(atlas.tidies).toBe(1);
    expect(atlas.get('a')).toBeUndefined();
    expect(atlas.get('b')).toBeDefined();
  });

  it('grows at the next frame and keeps its drawings', () => {
    const atlas = new Atlas(1024);
    const clock = { now: 0 };
    frames(atlas, 1, clock);
    atlas.add('a', 100, 80, nothing);
    frames(atlas, 1, clock);
    atlas.resize(2048, clock.now);
    expect(atlas.side).toBe(1024);
    atlas.get('a');
    frames(atlas, 1, clock);
    expect(atlas.side).toBe(2048);
    expect(atlas.get('a')).toMatchObject({ w: 100, h: 80 });
    expect(atlas.crowded).toBe(false);
  });

  it('shrinks only seconds later, and not at all when the size comes back', () => {
    const atlas = new Atlas(2048);
    const clock = { now: 0 };
    frames(atlas, 1, clock);
    atlas.resize(1024, clock.now);
    frames(atlas, 10, clock);
    expect(atlas.side).toBe(2048);
    frames(atlas, 12, clock);
    expect(atlas.side).toBe(1024);
    atlas.resize(512, clock.now);
    atlas.resize(1024, clock.now);
    frames(atlas, 30, clock);
    expect(atlas.side).toBe(1024);
  });

  it('wipes everything, waiting drawings included', () => {
    const atlas = new Atlas(1024);
    const clock = { now: 0 };
    frames(atlas, 1, clock);
    atlas.add('a', 100, 80, nothing);
    frames(atlas, 1, clock);
    const paint = vi.fn();
    atlas.add('b', 100, 80, paint);
    atlas.wipe();
    expect(atlas.wipes).toBe(1);
    expect(atlas.size).toBe(0);
    frames(atlas, 1, clock);
    expect(paint).not.toHaveBeenCalled();
    expect(atlas.get('a')).toBeUndefined();
  });
});

describe('atlasSide', () => {
  it('sizes the sheet by the longer side on a wide screen', () => {
    expect(atlasSide(1440, 900, 1)).toBe(2304);
  });

  it('gives a tall screen the room its riders take', () => {
    // 844 px tall: the riders are as large as on a 844 px tall wide screen.
    expect(atlasSide(390, 844, 1.25)).toBe(2560);
    expect(atlasSide(390, 844, 1.25)).toBeGreaterThanOrEqual(atlasSide(1350, 844, 1.25));
  });

  it('stays within what a phone can hold', () => {
    expect(atlasSide(3840, 2160, 2)).toBe(4096);
    expect(atlasSide(320, 240, 1)).toBe(2048);
  });
});
