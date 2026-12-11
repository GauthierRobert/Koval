import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Atlas } from './sketch-atlas';

/** Just enough of a 2D context for the sheet: it only clips, paints and clears. */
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
  };
}

describe('Atlas', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => fakeContext() as unknown as CanvasRenderingContext2D,
    );
  });
  afterEach(() => vi.restoreAllMocks());

  it('never wipes in the middle of a frame: slots handed out stay valid until it ends', () => {
    const atlas = new Atlas(1024);
    atlas.beginFrame();
    const first = atlas.add('a', 1000, 600, () => undefined);
    expect(first).not.toBeNull();
    // Does not fit: refused, and the first drawing is still on the sheet.
    expect(atlas.add('b', 1000, 600, () => undefined)).toBeNull();
    expect(atlas.get('a')).toBe(first);
    expect(atlas.wipes).toBe(0);
    // The next frame starts on a clean sheet.
    atlas.beginFrame();
    expect(atlas.wipes).toBe(1);
    expect(atlas.get('a')).toBeUndefined();
    expect(atlas.add('b', 1000, 600, () => undefined)).not.toBeNull();
  });

  it('does not wipe again for a drawing that a fresh sheet cannot take', () => {
    const atlas = new Atlas(1024);
    atlas.beginFrame();
    atlas.add('a', 1000, 600, () => undefined);
    atlas.add('b', 1000, 600, () => undefined);
    atlas.beginFrame();
    expect(atlas.wipes).toBe(1);
    // Fills the fresh sheet on the frame it was wiped, then overflows it.
    atlas.add('c', 1000, 600, () => undefined);
    expect(atlas.add('d', 1000, 600, () => undefined)).toBeNull();
    atlas.beginFrame();
    expect(atlas.wipes).toBe(1);
    expect(atlas.get('c')).toBeDefined();
  });
});
