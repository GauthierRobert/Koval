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
