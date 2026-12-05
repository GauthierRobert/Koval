import { describe, expect, it } from 'vitest';
import { SheetDragTracker, sheetDragOffset, shouldDismissSheet } from './sheet-drag';

describe('sheet drag', () => {
  it('follows the finger downward and resists upward', () => {
    expect(sheetDragOffset(80)).toBe(80);
    expect(sheetDragOffset(-100)).toBe(-20);
  });

  it('closes after a long drag, a flick, but never a tap or an upward drag', () => {
    expect(shouldDismissSheet(130, 0, 800)).toBe(true);
    expect(shouldDismissSheet(60, 0, 180)).toBe(true); // short sheet: 30% of 180 = 54
    expect(shouldDismissSheet(40, 0.9, 800)).toBe(true);
    expect(shouldDismissSheet(10, 2, 800)).toBe(false);
    expect(shouldDismissSheet(60, 0.1, 800)).toBe(false);
    expect(shouldDismissSheet(-50, 3, 800)).toBe(false);
  });

  it('measures release velocity over recent samples only', () => {
    const t = new SheetDragTracker(100, 0);
    t.move(110, 500); // slow start, dropped once newer samples arrive
    t.move(120, 600);
    t.move(180, 650);
    expect(t.velocity()).toBeCloseTo((180 - 120) / 50, 5);
  });
});
