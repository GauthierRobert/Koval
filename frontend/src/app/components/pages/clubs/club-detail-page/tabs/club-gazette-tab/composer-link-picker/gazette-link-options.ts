export interface LinkCandidate {
  id: string;
  title: string;
  date?: string | null;
}

export interface LinkOption {
  id: string;
  title: string;
  date: string;
}

/** Local ISO date-time with second precision, so plain dates and date-times compare as text. */
function normalize(value: string): string {
  const v = value.length === 10 ? `${value}T00:00:00` : value;
  return v.slice(0, 19);
}

/**
 * Keeps candidates dated inside the gazette period [start, end) — the same window the
 * backend enforces — newest first.
 */
export function buildLinkOptions(
  candidates: LinkCandidate[],
  periodStart: string,
  periodEnd: string,
): LinkOption[] {
  const start = normalize(periodStart);
  const end = normalize(periodEnd);
  return candidates
    .filter((c): c is LinkOption => !!c.date)
    .filter((c) => {
      const d = normalize(c.date);
      return d >= start && d < end;
    })
    .sort((a, b) => normalize(b.date).localeCompare(normalize(a.date)));
}
