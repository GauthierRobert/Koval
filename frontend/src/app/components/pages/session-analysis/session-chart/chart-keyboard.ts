import { chartKey, extendedRange } from './chart-keys';
import { zoomWindow } from './chart-layout';

type Range = { startIdx: number; endIdx: number };

/** What the keyboard needs from the timeline it drives. */
export interface KeyboardChart {
  xs(): Float64Array;
  window(): [number, number];
  hoverIdx(): number | null;
  selection(): Range | null;
  zoomed(): boolean;
  distance(): boolean;
  moveCursor(index: number | null): void;
  select(range: Range | null): void;
  setView(from: number, to: number): void;
  resetZoom(): void;
}

/** One key press on the timeline: reads a moment, selects a section or changes the zoom. */
export function handleChartKey(e: KeyboardEvent, chart: KeyboardChart): void {
  const index = chart.hoverIdx();
  const xs = chart.xs();
  const [x0, x1] = chart.window();
  const key = chartKey(e, { xs, window: [x0, x1], index, distance: chart.distance() });
  if (!key) return;
  if (key.kind === 'clear') {
    if (chart.selection()) chart.select(null);
    chart.moveCursor(null);
    return;
  }
  e.preventDefault();
  if (key.kind === 'reset') return chart.resetZoom();
  if (key.kind === 'zoom') {
    const at = index === null ? (x0 + x1) / 2 : xs[index];
    return chart.setView(...zoomWindow([x0, x1], at, key.factor));
  }
  if (key.kind === 'extend') {
    chart.select(extendedRange(chart.selection(), index ?? key.index, key.index));
  } else if (chart.selection()) {
    chart.select(null);
  }
  chart.moveCursor(key.index);
  // A zoomed view follows the cursor out of its edges.
  const x = xs[key.index];
  if (chart.zoomed() && (x < x0 || x > x1)) chart.setView(x - (x1 - x0) / 2, x + (x1 - x0) / 2);
}
