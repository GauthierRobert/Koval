import { describe, expect, it } from 'vitest';
import { compareRange } from './power-compare.util';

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
