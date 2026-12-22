import {
  Columns,
  formatPaceValue,
  MetricKey,
  nearestIndex,
  niceTicks,
  timeTicks,
} from '../analysis/series';
import { formatEffortDuration } from '../../../../utils/effort-duration.util';

/** One horizontal band of the stacked chart: a single metric with its own y-scale. */
export interface Lane {
  key: MetricKey;
  top: number;
  height: number;
  lo: number;
  hi: number;
  /** Pace lanes: smaller values (faster) plot higher. */
  invert: boolean;
  ticks: number[];
}

/** Relative lane heights: the primary metric gets the room. */
const LANE_WEIGHT: Record<MetricKey, number> = {
  power: 3,
  hr: 2,
  speed: 2,
  cadence: 1.5,
  elevation: 1.2,
};

export const LANE_GAP = 14;

/** Room at the top of a lane for its name, so no line runs through it. */
const LANE_TITLE = 14;

/**
 * Height of the plot area for the visible lanes: tall enough for the primary lane to read,
 * short enough that five lanes still fit a laptop screen without scrolling the chart.
 */
export function plotHeight(keys: MetricKey[], compact: boolean): number {
  const unit = compact ? 40 : 52;
  const weights = keys.reduce((a, k) => a + LANE_WEIGHT[k], 0);
  return Math.round(weights * unit + Math.max(0, keys.length - 1) * LANE_GAP);
}

/** The lane kept pinned at the top of the page while scrolling: power, else speed / pace. */
export function primaryLane(keys: MetricKey[]): MetricKey | null {
  if (keys.includes('power')) return 'power';
  if (keys.includes('speed')) return 'speed';
  return null;
}

/** Height of the pinned primary lane; it keeps it while the page scrolls. */
export function pinnedHeight(compact: boolean): number {
  return compact ? 110 : 156;
}

/**
 * Stacks the lanes top to bottom and fits each y-scale to what is visible in the current window
 * (so zooming into an interval rescales its lanes). `refs` adds values that must stay in view,
 * e.g. FTP on the power lane.
 */
export function layoutLanes(
  keys: MetricKey[],
  columns: Partial<Record<MetricKey, Columns>>,
  height: number,
  paceMode: 'none' | 'km' | '100m',
  refs: Partial<Record<MetricKey, number>> = {},
): Lane[] {
  const weights = keys.reduce((a, k) => a + LANE_WEIGHT[k], 0);
  const free = height - Math.max(0, keys.length - 1) * LANE_GAP;
  let top = 0;
  return keys.map((key) => {
    const h = Math.round((free * LANE_WEIGHT[key]) / weights);
    const invert = key === 'speed' && paceMode !== 'none';
    const [lo, hi] = laneRange(key, columns[key]?.mean, invert, refs[key]);
    const lane: Lane = { key, top, height: h, lo, hi, invert, ticks: laneTicks(lo, hi, invert, h) };
    top += h + LANE_GAP;
    return lane;
  });
}

function laneRange(
  key: MetricKey,
  mean: Float32Array | undefined,
  invert: boolean,
  ref: number | undefined,
): [number, number] {
  const vals: number[] = [];
  if (mean) for (const v of mean) if (!Number.isNaN(v)) vals.push(v);
  if (!vals.length) return [0, 1];
  vals.sort((a, b) => a - b);
  const q = (p: number) => vals[Math.min(vals.length - 1, Math.floor(p * (vals.length - 1)))];
  const max = vals[vals.length - 1];
  const min = vals[0];
  switch (key) {
    case 'power':
    case 'cadence': {
      const top = Math.max(max, ref ?? 0) * 1.08;
      return [0, Math.max(top, 10)];
    }
    case 'hr': {
      const lo = Math.floor((min - 6) / 10) * 10;
      return [Math.max(40, lo), Math.ceil((max + 4) / 10) * 10];
    }
    case 'speed': {
      if (!invert) return [0, Math.max(5, max * 1.08)];
      // Pace: clip the slowest tail (stops, walking breaks) so running pace keeps its detail.
      const fast = q(0.01);
      const slow = q(0.97);
      const pad = Math.max(10, (slow - fast) * 0.1);
      return [Math.max(0, fast - pad), slow + pad];
    }
    case 'elevation': {
      const span = Math.max(30, max - min);
      const mid = (max + min) / 2;
      return [mid - span * 0.6, mid + span * 0.6];
    }
  }
}

function laneTicks(lo: number, hi: number, invert: boolean, height: number): number[] {
  const count = height < 70 ? 2 : 3;
  if (invert) {
    const step = [10, 15, 30, 60, 120].find((s) => (hi - lo) / s <= count + 1) ?? 120;
    const out: number[] = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v);
    return out;
  }
  return niceTicks(lo, hi, count).filter((v) => v > lo && v < hi);
}

/** y pixel of a value inside its lane. */
export function laneY(lane: Lane, v: number): number {
  const f = (v - lane.lo) / (lane.hi - lane.lo || 1);
  const clamped = Math.max(0, Math.min(1, lane.invert ? 1 - f : f));
  return lane.top + lane.height - clamped * (lane.height - LANE_TITLE);
}

/** Tick label as shown on the axis gutter. */
export function formatTick(key: MetricKey, v: number, invert: boolean): string {
  if (invert) return formatPaceValue(v);
  if (key === 'speed') return v.toFixed(0);
  return Math.round(v).toString();
}

// ── Viewport ───────────────────────────────────────────────────────────

/** X-axis labels for the visible window: km marks in distance mode, clock marks otherwise. */
export function axisTicks(
  [x0, x1]: [number, number],
  widthPx: number,
  distance: boolean,
): { x: number; label: string }[] {
  const px = (v: number) => ((v - x0) / (x1 - x0)) * widthPx;
  if (distance) {
    const ticks = niceTicks(x0, x1, Math.max(2, Math.floor(widthPx / 80)));
    return ticks.map((v) => ({ x: px(v), label: `${v} km` }));
  }
  return timeTicks(x0, x1, widthPx).map((v) => ({ x: px(v), label: formatEffortDuration(v) }));
}

/** Window scaled around `center` by `factor` (<1 zooms in). */
export function zoomWindow(
  [x0, x1]: [number, number],
  center: number,
  factor: number,
): [number, number] {
  return [center - (center - x0) * factor, center + (x1 - center) * factor];
}

/**
 * Keeps a zoom window inside the session and at least `minSpan` wide; null once it covers the
 * whole session (back to the full view).
 */
export function clampView(
  a: number,
  b: number,
  [d0, d1]: [number, number],
  minSpan: number,
): [number, number] | null {
  const span = Math.max(minSpan, b - a);
  if (span >= d1 - d0) return null;
  const start = Math.max(d0, Math.min(a, d1 - span));
  return [start, start + span];
}

/** Keyboard cursor: moves 1/50 of the visible window per arrow press. */
export function stepIndex(
  xs: Float64Array,
  [x0, x1]: [number, number],
  current: number | null,
  direction: 1 | -1,
): number {
  const cur = current ?? nearestIndex(xs, x0);
  const target = xs[cur] + (direction * (x1 - x0)) / 50;
  return Math.max(0, Math.min(xs.length - 1, nearestIndex(xs, target)));
}
