import { describe, expect, it } from 'vitest';
import { rideShortcutFor } from './ride-shortcuts';

const key = (init: KeyboardEventInit, target?: HTMLElement) => {
  const event = new KeyboardEvent('keydown', init);
  if (target) Object.defineProperty(event, 'target', { value: target });
  return event;
};

describe('rideShortcutFor', () => {
  it('maps arrows to ±1 % intensity and Shift+arrows to ±5 %', () => {
    expect(rideShortcutFor(key({ key: 'ArrowUp' }))).toEqual({ action: 'intensity', delta: 1 });
    expect(rideShortcutFor(key({ key: 'ArrowDown', shiftKey: true }))).toEqual({
      action: 'intensity',
      delta: -5,
    });
  });

  it('maps Page Up/Down to the slope, E to extend and B to the previous block', () => {
    expect(rideShortcutFor(key({ key: 'PageDown' }))).toEqual({ action: 'grade', delta: -1 });
    expect(rideShortcutFor(key({ key: 'e' }))?.action).toBe('extend');
    expect(rideShortcutFor(key({ key: 'B' }))?.action).toBe('previous');
  });

  it('ignores typing, browser shortcuts and held letter keys', () => {
    expect(rideShortcutFor(key({ key: 'ArrowUp' }, document.createElement('input')))).toBeNull();
    expect(rideShortcutFor(key({ key: 'b', ctrlKey: true }))).toBeNull();
    expect(rideShortcutFor(key({ key: 'e', repeat: true }))).toBeNull();
    expect(rideShortcutFor(key({ key: 'ArrowUp', repeat: true }))?.action).toBe('intensity');
    expect(rideShortcutFor(key({ key: 'x' }))).toBeNull();
  });
});
