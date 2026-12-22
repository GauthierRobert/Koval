import { describe, expect, it } from 'vitest';
import { PmcDataPoint } from '../../../services/metrics.service';
import { formSnapshot, formTrend } from './dashboard-form.utils';

const point = (date: string, ctl: number, atl: number, predicted = false): PmcDataPoint => ({
  date,
  ctl,
  atl,
  tsb: ctl - atl,
  dailyTss: 0,
  predicted,
});

describe('formSnapshot', () => {
  it('is empty without PMC data', () => {
    const s = formSnapshot([], '2026-12-04');
    expect(s.ctl).toBeNull();
    expect(s.state).toBeNull();
    expect(s.ctlDelta).toBeNull();
    expect(s.rampPct).toBeNull();
  });

  it('reads today and the 7-day trend, ignoring predicted points', () => {
    const pmc = [
      point('2026-11-26', 50, 60),
      point('2026-11-27', 52, 58),
      point('2026-12-04', 55, 49),
      point('2026-12-05', 70, 70, true),
    ];
    const s = formSnapshot(pmc, '2026-12-04');
    expect(s.ctl).toBe(55);
    expect(s.tsb).toBe(6);
    expect(s.state).toBe('fresh');
    expect(s.ctlDelta).toBe(3); // vs 2026-11-27, the first day within 7 days
    expect(s.atlDelta).toBe(-9);
    expect(s.rampPct).toBeCloseTo((3 / 55) * 100);
  });
});

describe('formTrend', () => {
  const days = (tsb: number[]): PmcDataPoint[] =>
    tsb.map(
      (v, i) => ({ date: `2026-12-${String(i + 1).padStart(2, '0')}`, tsb: v }) as PmcDataPoint,
    );

  it('draws the form from oldest to today, with zero in view', () => {
    const trend = formTrend(days([-20, -10, 0, 0, 0, 5, 10, 99]), '2026-12-07');
    expect(trend).toMatchObject({ low: -20, high: 10, last: { x: 100, y: 0 } });
    expect(trend?.points.startsWith('0,100 ')).toBe(true);
    expect(trend?.zeroY).toBeCloseTo(33.3, 1);
    // Always below zero: the zero line is the top edge.
    expect(formTrend(days([-9, -8, -7, -6, -5, -4, -3]), '2026-12-07')?.zeroY).toBe(0);
  });

  it('needs a week of it', () => {
    expect(formTrend(days([1, 2, 3, 4, 5, 6]), '2026-12-31')).toBeNull();
  });
});
