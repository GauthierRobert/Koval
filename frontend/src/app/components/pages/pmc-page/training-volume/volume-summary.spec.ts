import { describe, expect, it } from 'vitest';
import { VolumeEntry } from '../../../../services/analytics.service';
import { fillPeriods } from '../../../shared/volume-chart/volume-chart.utils';
import { volumeSummary } from './volume-summary';

const entry = (period: string, hours: number): VolumeEntry => ({
  period,
  totalTss: 0,
  totalDurationSeconds: hours * 3600,
  totalDistanceMeters: 0,
  sportTss: {},
  sportDurationSeconds: {},
  sportDistanceMeters: {},
});

describe('fillPeriods', () => {
  it('lists every week of the span, empty weeks included', () => {
    const span = { from: '2026-03-04', to: '2026-03-18', groupBy: 'week' as const };
    expect(fillPeriods([entry('2026-W11', 2)], span).map((e) => e.totalDurationSeconds)).toEqual([
      0, 7200, 0,
    ]);
  });

  it('lists months when grouped by month', () => {
    const span = { from: '2025-11-30', to: '2026-01-02', groupBy: 'month' as const };
    expect(fillPeriods([], span).map((e) => e.period)).toEqual(['2025-11', '2025-12', '2026-01']);
  });
});

describe('volumeSummary', () => {
  const today = new Date(2026, 2, 18, 12);

  it('averages finished weeks, resting weeks included, and leaves the running one apart', () => {
    const span = { from: '2026-03-04', to: '2026-03-18', groupBy: 'week' as const };
    const data = [entry('2026-W11', 6), entry('2026-W12', 1)];
    expect(volumeSummary(data, span, 'time', today)).toEqual({
      key: 'ANALYTICS.VOLUME_AVERAGE_WEEK_CURRENT',
      params: { average: '3h 00m', current: '1h 00m' },
    });
  });

  it('gives only the average for a past range', () => {
    const span = { from: '2026-01-01', to: '2026-01-31', groupBy: 'month' as const };
    expect(volumeSummary([entry('2026-01', 20)], span, 'time', today)?.key).toBe(
      'ANALYTICS.VOLUME_AVERAGE_MONTH',
    );
  });
});
