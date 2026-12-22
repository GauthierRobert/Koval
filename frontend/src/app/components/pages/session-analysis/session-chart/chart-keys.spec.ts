import { describe, expect, it } from 'vitest';
import { chartKey, extendedRange, KeyContext, keyStep, KeyPress } from './chart-keys';

const press = (key: string, shiftKey = false): KeyPress => ({
  key,
  shiftKey,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
});

/** A 90 min ride, one record per second. */
const ride: KeyContext = {
  xs: Float64Array.from({ length: 5401 }, (_, i) => i),
  window: [0, 5400],
  index: null,
  distance: false,
};

describe('keyStep', () => {
  it('goes minute by minute on a long ride and finer once zoomed in', () => {
    expect(keyStep([0, 5400], false)).toBe(60);
    expect(keyStep([0, 6 * 3600], false)).toBe(60);
    expect(keyStep([0, 300], false)).toBe(2);
    expect(keyStep([0, 10], true)).toBe(0.1);
  });
});

describe('chartKey', () => {
  it('reads whole minutes, wherever the pointer left the cursor', () => {
    expect(chartKey(press('ArrowRight'), ride)).toEqual({ kind: 'move', index: 0 });
    expect(chartKey(press('ArrowRight'), { ...ride, index: 0 })).toEqual({
      kind: 'move',
      index: 60,
    });
    expect(chartKey(press('ArrowRight'), { ...ride, index: 95 })).toEqual({
      kind: 'move',
      index: 120,
    });
    expect(chartKey(press('ArrowLeft'), { ...ride, index: 95 })).toEqual({
      kind: 'move',
      index: 60,
    });
    expect(chartKey(press('PageUp'), { ...ride, index: 60 })).toEqual({ kind: 'move', index: 660 });
  });

  it('stays inside the ride', () => {
    expect(chartKey(press('ArrowLeft'), { ...ride, index: 0 })).toEqual({ kind: 'move', index: 0 });
    expect(chartKey(press('End'), ride)).toEqual({ kind: 'move', index: 5400 });
  });

  it('always moves when records are further apart than a step', () => {
    const sparse = { ...ride, xs: Float64Array.from([0, 300, 900]), index: 0 };
    expect(chartKey(press('ArrowRight'), sparse)).toEqual({ kind: 'move', index: 1 });
  });

  it('selects with Shift, zooms, resets and clears', () => {
    expect(chartKey(press('ArrowRight', true), { ...ride, index: 60 })).toEqual({
      kind: 'extend',
      index: 120,
    });
    expect(chartKey(press('+'), ride)).toEqual({ kind: 'zoom', factor: 0.5 });
    expect(chartKey(press('0'), ride)).toEqual({ kind: 'reset' });
    expect(chartKey(press('Escape'), ride)).toEqual({ kind: 'clear' });
  });

  it('leaves the browser its shortcuts', () => {
    expect(chartKey({ ...press('0'), ctrlKey: true }, ride)).toBeNull();
    expect(chartKey(press('Tab'), ride)).toBeNull();
  });
});

describe('extendedRange', () => {
  it('starts, grows, shrinks and turns around on the end that moves', () => {
    expect(extendedRange(null, 60, 120)).toEqual({ startIdx: 60, endIdx: 120 });
    expect(extendedRange({ startIdx: 60, endIdx: 120 }, 120, 180)).toEqual({
      startIdx: 60,
      endIdx: 180,
    });
    expect(extendedRange({ startIdx: 60, endIdx: 120 }, 60, 0)).toEqual({
      startIdx: 0,
      endIdx: 120,
    });
    expect(extendedRange({ startIdx: 60, endIdx: 120 }, 120, 60)).toBeNull();
  });
});
