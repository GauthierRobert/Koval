/**
 * Human-readable label for a volume period key as emitted by the backend:
 * `YYYY-Www` (ISO week) → "Oct 5 – 11, 2026" style range, `YYYY-MM` → "October 2026".
 * Unknown formats are returned unchanged.
 */
export function formatPeriodLabel(period: string, locale = 'en'): string {
  const week = period.match(/^(\d{4})-W(\d{1,2})$/);
  if (week) {
    const monday = isoWeekMonday(Number(week[1]), Number(week[2]));
    const sunday = new Date(monday);
    sunday.setUTCDate(monday.getUTCDate() + 6);
    const fmt = new Intl.DateTimeFormat(locale, {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
    return `${fmt.format(monday)} – ${fmt.format(sunday)}`;
  }
  const month = period.match(/^(\d{4})-(\d{2})$/);
  if (month) {
    const d = new Date(Date.UTC(Number(month[1]), Number(month[2]) - 1, 1));
    return new Intl.DateTimeFormat(locale, {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(d);
  }
  return period;
}

/** Monday (UTC) of the given ISO-8601 week. */
export function isoWeekMonday(year: number, week: number): Date {
  // Jan 4th is always in ISO week 1.
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Weekday = jan4.getUTCDay() || 7;
  const monday = new Date(jan4);
  monday.setUTCDate(jan4.getUTCDate() - (jan4Weekday - 1) + (week - 1) * 7);
  return monday;
}
