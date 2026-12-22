import { toDateKey } from '../../../../utils/date.utils';

/** Rolling windows offered by the analytics pages, in days. One vocabulary for all of them. */
export type PeriodDays = 42 | 90 | 182 | 365 | 730 | 1095;

/** Translation key of each window ("6 weeks", "3 months"…). */
export const PERIOD_LABEL_KEYS: Record<PeriodDays, string> = {
  42: 'PERIOD.W6',
  90: 'PERIOD.M3',
  182: 'PERIOD.M6',
  365: 'PERIOD.Y1',
  730: 'PERIOD.Y2',
  1095: 'PERIOD.Y3',
};

/** The same windows named in a sentence or a column ("Last 6 weeks"). */
export const PERIOD_LAST_KEYS: Record<PeriodDays, string> = {
  42: 'PERIOD.LAST_W6',
  90: 'PERIOD.LAST_M3',
  182: 'PERIOD.LAST_M6',
  365: 'PERIOD.LAST_Y1',
  730: 'PERIOD.LAST_Y2',
  1095: 'PERIOD.LAST_Y3',
};

/** `YYYY-MM-DD` range of a window ending today. */
export function periodRange(days: number, today = new Date()): { from: string; to: string } {
  const from = new Date(today);
  from.setDate(from.getDate() - days);
  return { from: toDateKey(from), to: toDateKey(today) };
}

/** The offered window closest to `days`: charts saved with an older set of ranges still open. */
export function nearestPeriod(days: number, periods: readonly PeriodDays[]): PeriodDays {
  return periods.reduce((a, b) => (Math.abs(b - days) < Math.abs(a - days) ? b : a));
}
