import { describe, expect, it } from 'vitest';
import { projectPmc, projectPmcFromSchedule } from './training-math.util';
import { PmcDataPoint } from './metrics.service';
import {
  addDaysToDate,
  dateToDays,
  daysToDate,
} from '../components/shared/pmc-chart/pmc-chart.utils';

const seed = (date: string): PmcDataPoint[] => [
  { date, ctl: 50, atl: 60, tsb: -10, dailyTss: 80, predicted: false },
];

describe('PMC projection dates', () => {
  it('projectPmc emits strictly consecutive calendar days across the March DST switch', () => {
    const out = projectPmc(seed('2026-03-25'), 60, 10);
    expect(out.map((p) => p.date)).toEqual([
      '2026-03-26',
      '2026-03-27',
      '2026-03-28',
      '2026-03-29',
      '2026-03-30',
      '2026-03-31',
      '2026-04-01',
      '2026-04-02',
      '2026-04-03',
      '2026-04-04',
    ]);
  });

  it('projectPmcFromSchedule looks up scheduled TSS by the projected day key', () => {
    const scheduled = new Map<string, Record<string, number>>([['2026-10-26', { CYCLING: 100 }]]);
    const out = projectPmcFromSchedule(seed('2026-10-24'), scheduled, 3);
    expect(out.map((p) => p.date)).toEqual(['2026-10-25', '2026-10-26', '2026-10-27']);
    expect(out.map((p) => p.dailyTss)).toEqual([0, 100, 0]);
  });
});

describe('pmc-chart day arithmetic', () => {
  it('dateToDays and daysToDate round-trip regardless of timezone', () => {
    for (const d of ['2026-01-01', '2026-03-29', '2026-10-25', '2026-12-31']) {
      expect(daysToDate(dateToDays(d))).toBe(d);
    }
  });

  it('addDaysToDate shifts by whole calendar days', () => {
    expect(addDaysToDate('2026-03-28', 2)).toBe('2026-03-30');
    expect(addDaysToDate('2026-01-01', -1)).toBe('2025-12-31');
  });
});
