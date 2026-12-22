import { describe, expect, it } from 'vitest';
import { nearestPeriod, periodRange } from './period';

describe('periodRange', () => {
  it('ends today and starts the given number of days before', () => {
    expect(periodRange(42, new Date(2026, 2, 15))).toEqual({
      from: '2026-02-01',
      to: '2026-03-15',
    });
  });
});

describe('nearestPeriod', () => {
  it('maps a saved range that is no longer offered to the closest one', () => {
    expect(nearestPeriod(180, [90, 182, 365])).toBe(182);
  });
});
