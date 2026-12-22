import { describe, expect, it } from 'vitest';
import { placeMarkers } from './marker-lanes';

const marker = (pct: number, label: string) => ({ index: pct, pct, label });
const rows = (placed: ReturnType<typeof placeMarkers>) =>
  Object.fromEntries(placed.map((m) => [m.label.slice(0, 5), m.lane]));

describe('placeMarkers', () => {
  it('keeps names that do not touch on one row', () => {
    const placed = placeMarkers([marker(10, 'Gent'), marker(60, 'Namur')], 800);
    expect(placed.map((m) => m.lane)).toEqual([0, 0]);
  });

  it('puts a name above the markers whose line it spans', () => {
    const placed = placeMarkers(
      [marker(52, 'Olympic triathlon Namur'), marker(50, 'Liège-Bastogne-Liège Challenge')],
      800,
    );
    expect(rows(placed)).toEqual({ Liège: 0, Olymp: 1 });
  });

  it('puts a name written to the left above the markers left of it', () => {
    const placed = placeMarkers(
      [
        marker(86, 'Today'),
        marker(85, 'Olympic triathlon Namur'),
        marker(98, 'Liège-Bastogne-Liège Challenge'),
      ],
      800,
    );
    // "Today" and the race before it sit on both sides of their lines, on the same row.
    expect(rows(placed)).toEqual({ Liège: 0, Olymp: 1, Today: 1 });
  });

  it('writes a name to the left of its line near the right edge', () => {
    expect(placeMarkers([marker(96, 'Olympic triathlon Namur')], 800)[0].flip).toBe(true);
  });

  it('cuts a name only when neither side has room', () => {
    const [placed] = placeMarkers([marker(50, 'Liège-Bastogne-Liège Challenge')], 300);
    expect(placed.maxWidth).toBeLessThan(150);
  });

  it('places markers of the same day on their own rows', () => {
    const placed = placeMarkers([marker(50, 'Gent'), marker(50, 'Namur')], 800);
    expect(placed.map((m) => m.lane).sort()).toEqual([0, 1]);
  });
});
