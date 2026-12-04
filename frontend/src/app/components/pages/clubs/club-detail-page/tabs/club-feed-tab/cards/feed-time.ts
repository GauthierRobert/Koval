import { uiLocale } from '../../../../../../../utils/locale.util';

const UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['minute', 60],
  ['hour', 24],
  ['day', 7],
];

/**
 * Compact, localised "time ago" for feed items ("now", "5 min ago", "3h ago", "2 days ago").
 * Older than a week falls back to a short date ("Dec 1").
 */
export function feedTimeAgo(dateStr: string | null | undefined): string {
  if (!dateStr) return '';
  const then = new Date(dateStr).getTime();
  if (isNaN(then)) return '';
  const locale = uiLocale();
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'narrow' });
  let value = Math.round((Date.now() - then) / 60000);
  if (value < 1) return rtf.format(0, 'second');
  for (const [unit, size] of UNITS) {
    if (value < size) return rtf.format(-value, unit);
    value = Math.floor(value / size);
  }
  return new Date(then).toLocaleDateString(locale, { month: 'short', day: 'numeric' });
}
