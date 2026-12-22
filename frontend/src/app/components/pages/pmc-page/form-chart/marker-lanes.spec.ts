import { describe, expect, it } from 'vitest';
import { placeMarkers } from './marker-lanes';

const marker = (pct: number, label: string) => ({ index: pct, pct, label });

describe('placeMarkers', () => {
  it('keeps names that do not touch on one row', () => {
    const placed = placeMarkers([marker(10, 'Gent'), marker(60, 'Namur')], 800);
    expect(placed.map((m) => m.lane)).toEqual([0, 0]);
  });

  it('moves a name that would cover its neighbour to the next row', () => {
    const placed = placeMarkers(
      [marker(52, 'Olympic triathlon Namur'), marker(50, 'Liège-Bastogne-Liège Challenge')],
      800,
    );
    expect(placed.map((m) => [m.label.slice(0, 5), m.lane])).toEqual([
      ['Liège', 0],
      ['Olymp', 1],
    ]);
  });

  it('writes a name to the left of its line near the right edge', () => {
    expect(placeMarkers([marker(96, 'Olympic triathlon Namur')], 800)[0].flip).toBe(true);
  });
});
