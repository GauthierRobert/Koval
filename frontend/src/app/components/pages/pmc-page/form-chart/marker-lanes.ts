/** A race on the chart: position in the visible days, and its name. */
export interface ChartMarker {
  index: number;
  label: string;
}

export interface PlacedMarker extends ChartMarker {
  /** Position across the plot, in percent. */
  pct: number;
  /** Row of the name above the plot, 0 first. */
  lane: number;
  /** The name sits left of its line, because it would run past the right edge. */
  flip: boolean;
}

/** Room for a name, in px: also the `max-width` of `.vline-label`. */
export const LABEL_MAX_WIDTH = 170;
const CHAR_WIDTH = 6.4;
const GAP = 14;

/**
 * Gives every race name a row where it touches no other name: same row when there is room,
 * the next one otherwise.
 */
export function placeMarkers(
  markers: (ChartMarker & { pct: number })[],
  plotWidth: number,
): PlacedMarker[] {
  const lanes: { from: number; to: number }[][] = [];
  return [...markers]
    .sort((a, b) => a.pct - b.pct)
    .map((marker) => {
      const width = Math.min(LABEL_MAX_WIDTH, marker.label.length * CHAR_WIDTH) + GAP;
      const x = (marker.pct / 100) * plotWidth;
      const flip = x + width > plotWidth && x - width > 0;
      const span = flip ? { from: x - width, to: x } : { from: x, to: x + width };
      let lane = lanes.findIndex((taken) =>
        taken.every((t) => span.from >= t.to || span.to <= t.from),
      );
      if (lane < 0) lane = lanes.push([]) - 1;
      lanes[lane].push(span);
      return { ...marker, lane, flip };
    });
}
