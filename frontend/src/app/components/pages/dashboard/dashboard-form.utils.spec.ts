import { describe, expect, it } from 'vitest';
import { PmcDataPoint } from '../../../services/metrics.service';
import { formSnapshot, formState } from './dashboard-form.utils';

const point = (date: string, ctl: number, atl: number, predicted = false): PmcDataPoint => ({
  date,
  ctl,
  atl,
  tsb: ctl - atl,
  dailyTss: 0,
  predicted,
});

describe('formState', () => {
  it('maps TSB to its band', () => {
    expect(formState(null)).toBeNull();
    expect(formState(6)).toBe('fresh');
    expect(formState(0)).toBe('neutral');
    expect(formState(-5)).toBe('productive');
    expect(formState(-11)).toBe('stressed');
  });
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
