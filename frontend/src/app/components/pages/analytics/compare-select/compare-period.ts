import { toDateKey } from '../../../../utils/date.utils';

export type ComparePeriod = 'NONE' | 'PREVIOUS' | 'LAST_YEAR';

/**
 * The range a period is compared with: the same number of days just before it, or the same
 * dates one year earlier. Dates are `YYYY-MM-DD`, inclusive; null for no comparison.
 */
export function compareRange(
  from: string,
  to: string,
  mode: ComparePeriod,
): { from: string; to: string } | null {
  if (mode === 'NONE') return null;
  const start = new Date(from + 'T12:00:00');
  const end = new Date(to + 'T12:00:00');
  if (mode === 'LAST_YEAR') {
    start.setFullYear(start.getFullYear() - 1);
    end.setFullYear(end.getFullYear() - 1);
    return { from: toDateKey(start), to: toDateKey(end) };
  }
  const days = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  const prevEnd = new Date(start);
  prevEnd.setDate(prevEnd.getDate() - 1);
  const prevStart = new Date(prevEnd);
  prevStart.setDate(prevStart.getDate() - (days - 1));
  return { from: toDateKey(prevStart), to: toDateKey(prevEnd) };
}

/** Translation key of each choice: in the menu, in the legend and in a sentence. */
export const COMPARE_KEYS: Record<ComparePeriod, string> = {
  NONE: 'POWER.COMPARE_NONE',
  PREVIOUS: 'POWER.COMPARE_PREVIOUS',
  LAST_YEAR: 'POWER.COMPARE_LAST_YEAR',
};

/**
 * "5min 312 → 320 W, 20min 284 → 292 W": what changed between two sets of bests, for the
 * efforts that say most about form (5, 20 and 60 minutes). Empty when none is in both.
 */
export function compareList<T extends { durationSeconds: number }>(
  before: T[],
  now: T[],
  label: (seconds: number) => string,
  value: (record: T) => string,
  unit: string,
): string {
  return [300, 1200, 3600]
    .map((d) => {
      const a = before.find((r) => r.durationSeconds === d);
      const b = now.find((r) => r.durationSeconds === d);
      return a && b ? `${label(d)} ${value(a)} → ${value(b)}${unit}` : null;
    })
    .filter((text) => text !== null)
    .join(', ');
}
