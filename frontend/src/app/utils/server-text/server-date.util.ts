const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A day the backend writes for people: "10 Nov", "Thu 24 Dec, 18:00". */
export const SERVER_DAY = new RegExp(
  `(?:[A-Z][a-z]{2} )?\\b(\\d{1,2}) (${MONTHS.join('|')})(?:, (\\d{2}):(\\d{2}))?`,
);

/** The date of such a text. It has no year: the one closest to `near` is meant. */
export function parseServerDay(text: string, near = new Date()): Date | null {
  const match = SERVER_DAY.exec(text);
  if (!match) return null;
  const [, day, month, hours, minutes] = match;
  const inYear = (year: number) =>
    new Date(year, MONTHS.indexOf(month), +day, +(hours ?? 0), +(minutes ?? 0));
  const distance = (d: Date) => Math.abs(d.getTime() - near.getTime());
  return [-1, 0, 1]
    .map((offset) => inYear(near.getFullYear() + offset))
    .reduce((a, b) => (distance(b) < distance(a) ? b : a));
}
