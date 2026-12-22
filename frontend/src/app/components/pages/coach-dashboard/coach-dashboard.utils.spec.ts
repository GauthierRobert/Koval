import { describe, expect, it } from 'vitest';
import { PmcDataPoint } from '../../../services/metrics.service';
import { deriveAthleteMetrics } from './coach-dashboard.utils';

describe('deriveAthleteMetrics', () => {
  const day = (ctl: number, predicted = false) =>
    ({ ctl, atl: ctl, tsb: 0, predicted }) as unknown as PmcDataPoint;

  it('compares the last real day with the one a week before, like the Form page', () => {
    const days = [10, 20, 21, 22, 23, 24, 25, 26, 27].map((ctl) => day(ctl));
    expect(deriveAthleteMetrics([...days, day(99, true)])).toMatchObject({ ctl: 27, ctlTrend: 7 });
  });

  it('has no trend with less than a week of data', () => {
    expect(deriveAthleteMetrics([day(10), day(20)])?.ctlTrend).toBe(0);
  });
});
