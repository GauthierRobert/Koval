import { describe, expect, it } from 'vitest';
import { compareList, compareRange } from './compare-period';

describe('compareRange', () => {
  it('returns nothing without comparison', () => {
    expect(compareRange('2026-03-01', '2026-03-31', 'NONE')).toBeNull();
  });

  it('takes the same number of days just before the period', () => {
    expect(compareRange('2026-03-01', '2026-03-31', 'PREVIOUS')).toEqual({
      from: '2026-01-29',
      to: '2026-02-28',
    });
  });

  it('takes the same dates one year earlier', () => {
    expect(compareRange('2026-01-01', '2026-06-30', 'LAST_YEAR')).toEqual({
      from: '2025-01-01',
      to: '2025-06-30',
    });
  });
});

describe('compareList', () => {
  const rec = (durationSeconds: number, watts: number) => ({ durationSeconds, watts });

  it('lists the 5, 20 and 60 minute bests present in both periods', () => {
    const text = compareList(
      [rec(300, 312), rec(1200, 284)],
      [rec(300, 320), rec(1200, 292), rec(3600, 250)],
      (d) => `${d / 60}min`,
      (r) => `${r.watts}`,
      ' W',
    );
    expect(text).toBe('5min 312 → 320 W, 20min 284 → 292 W');
    expect(compareList([], [rec(300, 320)], String, (r) => `${r.watts}`, ' W')).toBe('');
  });
});
