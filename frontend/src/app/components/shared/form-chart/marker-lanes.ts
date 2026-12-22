import { PmcDataPoint } from '../../../services/metrics.service';
import { goalDate, RaceGoal } from '../../../services/race-goal.service';

/** A race on the chart: position in the visible days, and its name. */
export interface ChartMarker {
  index: number;
  label: string;
}

export interface PlacedMarker extends ChartMarker {
  /** Position across the plot, in percent. */
  pct: number;
  /** Row of the name above the plot, 0 on top. Its line starts there. */
  lane: number;
  /** The name sits left of its line, because it would run past the right edge. */
  flip: boolean;
  /** Room for the name, in px: it is cut only when neither side of its line has room for all of it. */
  maxWidth: number;
}

/** Longest name shown in full, in px. */
const LABEL_MAX_WIDTH = 260;
const CHAR_WIDTH = 6.6;
const GAP = 14;

/** The races that fall on one of the visible days. */
export function raceMarkers(points: PmcDataPoint[], goals: readonly RaceGoal[]): ChartMarker[] {
  const index = new Map(points.map((p, i) => [p.date, i]));
  return goals.flatMap((g) => {
    const i = index.get(goalDate(g) ?? '');
    return i === undefined ? [] : [{ index: i, label: g.title }];
  });
}

/**
 * Gives every name a row above the plot where it touches no other name and no line. A line runs
 * from its own name down to the plot, so a name that spans another marker's line goes above it.
 */
export function placeMarkers<T extends ChartMarker & { pct: number }>(
  markers: readonly T[],
  plotWidth: number,
): (T & PlacedMarker)[] {
  const waiting = markers
    .map((marker) => {
      const x = (marker.pct / 100) * plotWidth;
      const wanted = Math.min(LABEL_MAX_WIDTH, marker.label.length * CHAR_WIDTH) + GAP;
      const right = plotWidth - x;
      const flip = wanted > right && x > right;
      const width = Math.min(wanted, flip ? x : right);
      return { marker, x, flip, width, from: flip ? x - width : x, to: flip ? x : x + width };
    })
    .sort((a, b) => a.x - b.x);

  type Label = (typeof waiting)[number];
  const spans = (label: Label, x: number) => label.from < x && x < label.to;
  const rows: Label[][] = [];
  while (waiting.length) {
    // Next from the top: a name whose line no waiting name still has to pass over.
    const free = waiting.findIndex((m) => !waiting.some((o) => o !== m && spans(o, m.x)));
    const [next] = waiting.splice(Math.max(0, free), 1);
    const touches = (row: Label[]) =>
      row.some((o) => spans(o, next.x) || (next.from < o.to && next.to > o.from));
    let lane = rows.length;
    while (lane > 0 && !touches(rows[lane - 1])) lane--;
    (rows[lane] ??= []).push(next);
  }
  return rows.flatMap((row, lane) =>
    row.map(({ marker, flip, width }) => ({ ...marker, lane, flip, maxWidth: width - GAP })),
  );
}
