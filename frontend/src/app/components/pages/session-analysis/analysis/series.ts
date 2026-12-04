import { FitRecord } from '../../../../services/metrics.service';

/** Channels the timeline can plot, in their fixed display order (also their colour order). */
export type MetricKey = 'power' | 'hr' | 'speed' | 'cadence' | 'elevation';
export const METRIC_ORDER: readonly MetricKey[] = ['power', 'hr', 'speed', 'cadence', 'elevation'];

/**
 * The session as plot-ready columns. `t` is elapsed moving time in seconds, `d` distance in km.
 * Each metric is aligned 1:1 with the records; `NaN` marks a sample without data.
 *
 * Units: power W · hr bpm · speed km/h (cycling) or pace s/km (running) / s/100 m (swimming) ·
 * cadence rpm (spm for running) · elevation m.
 */
export interface SessionSeries {
  n: number;
  t: Float64Array;
  d: Float64Array;
  hasDistance: boolean;
  metrics: Partial<Record<MetricKey, Float32Array>>;
  /** Speed lane carries a pace (lower is faster) rather than a speed. */
  paceMode: 'none' | 'km' | '100m';
}

/** Below this speed a run/swim sample is a stop, not a pace worth plotting. */
const MIN_PACE_SPEED_MS = 0.8;

export function buildSessionSeries(records: FitRecord[], sport: string): SessionSeries {
  const n = records.length;
  const t = new Float64Array(n);
  const d = new Float64Array(n);
  const power = new Float32Array(n);
  const hr = new Float32Array(n);
  const speed = new Float32Array(n);
  const cadence = new Float32Array(n);
  const elevation = new Float32Array(n);
  const paceMode: SessionSeries['paceMode'] =
    sport === 'RUNNING' ? 'km' : sport === 'SWIMMING' ? '100m' : 'none';
  const cadenceFactor = sport === 'RUNNING' ? 2 : 1;

  const any = { power: false, hr: false, speed: false, cadence: false, elevation: false };
  const t0 = n ? records[0].timestamp : 0;
  const d0 = n ? records[0].distance || 0 : 0;
  let lastD = 0;

  for (let i = 0; i < n; i++) {
    const r = records[i];
    t[i] = r.timestamp - t0;
    // Distance never goes backwards on the axis, even when a device resets mid-file.
    lastD = Math.max(lastD, ((r.distance || 0) - d0) / 1000);
    d[i] = lastD;

    power[i] = r.power > 0 ? r.power : 0;
    if (r.power > 0) any.power = true;

    hr[i] = r.heartRate > 0 ? r.heartRate : NaN;
    if (r.heartRate > 0) any.hr = true;

    if (paceMode === 'none') {
      speed[i] = r.speed > 0 ? r.speed * 3.6 : 0;
      if (r.speed > 0) any.speed = true;
    } else {
      const unit = paceMode === 'km' ? 1000 : 100;
      speed[i] = r.speed >= MIN_PACE_SPEED_MS ? unit / r.speed : NaN;
      if (r.speed >= MIN_PACE_SPEED_MS) any.speed = true;
    }

    cadence[i] = r.cadence > 0 ? r.cadence * cadenceFactor : 0;
    if (r.cadence > 0) any.cadence = true;

    elevation[i] = r.elevation != null ? r.elevation : NaN;
    if (r.elevation != null) any.elevation = true;
  }

  const metrics: SessionSeries['metrics'] = {};
  if (any.power) metrics.power = power;
  if (any.hr) metrics.hr = hr;
  if (any.speed) metrics.speed = speed;
  if (any.cadence && sport !== 'SWIMMING') metrics.cadence = cadence;
  if (any.elevation && sport !== 'SWIMMING') metrics.elevation = elevation;

  return { n, t, d, hasDistance: lastD > 0.05, metrics, paceMode };
}

/**
 * Centred moving average over a time window (seconds), skipping `NaN`. O(n): the window is
 * advanced with two pointers over the (monotonic) time column, so irregular sampling is fine.
 */
export function smoothSeries(
  values: Float32Array,
  t: Float64Array,
  windowSec: number,
): Float32Array {
  const n = values.length;
  if (windowSec <= 1 || n < 3) return values;
  const half = windowSec / 2;
  const out = new Float32Array(n);
  let lo = 0;
  let hi = -1;
  let sum = 0;
  let count = 0;
  for (let i = 0; i < n; i++) {
    while (hi + 1 < n && t[hi + 1] <= t[i] + half) {
      hi++;
      const v = values[hi];
      if (!Number.isNaN(v)) {
        sum += v;
        count++;
      }
    }
    while (lo < n && t[lo] < t[i] - half) {
      const v = values[lo];
      if (!Number.isNaN(v)) {
        sum -= v;
        count--;
      }
      lo++;
    }
    out[i] = Number.isNaN(values[i]) || count === 0 ? NaN : sum / count;
  }
  return out;
}

/** First index whose x is >= target (x monotonic non-decreasing). */
export function lowerBound(x: Float64Array, target: number): number {
  let lo = 0;
  let hi = x.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (x[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Index of the sample nearest to `target` on the x column. */
export function nearestIndex(x: Float64Array, target: number): number {
  if (x.length === 0) return -1;
  const i = lowerBound(x, target);
  if (i <= 0) return 0;
  if (i >= x.length) return x.length - 1;
  return target - x[i - 1] <= x[i] - target ? i - 1 : i;
}

/** Per-pixel-column aggregate of one series over the visible x window. */
export interface Columns {
  mean: Float32Array;
  min: Float32Array;
  max: Float32Array;
}

export function bucketColumns(
  values: Float32Array,
  x: Float64Array,
  x0: number,
  x1: number,
  columns: number,
): Columns {
  const mean = new Float32Array(columns).fill(NaN);
  const min = new Float32Array(columns).fill(NaN);
  const max = new Float32Array(columns).fill(NaN);
  const span = x1 - x0;
  if (columns <= 0 || span <= 0 || x.length === 0) return { mean, min, max };
  const sums = new Float64Array(columns);
  const counts = new Uint32Array(columns);
  const start = Math.max(0, lowerBound(x, x0) - 1);
  for (let i = start; i < x.length; i++) {
    const xi = x[i];
    if (xi > x1) break;
    const v = values[i];
    if (Number.isNaN(v)) continue;
    let c = Math.floor(((xi - x0) / span) * columns);
    if (c < 0) continue;
    if (c >= columns) c = columns - 1;
    sums[c] += v;
    counts[c]++;
    if (!(v >= min[c])) min[c] = v;
    if (!(v <= max[c])) max[c] = v;
  }
  for (let c = 0; c < columns; c++) {
    if (counts[c] > 0) mean[c] = sums[c] / counts[c];
  }
  // Sparse data (zoomed in past 1 sample per pixel): carry values across empty columns so the
  // line stays continuous instead of breaking into dots. Genuine gaps (NaN samples) still break.
  if (x.length > 1) {
    let lastC = -1;
    for (let c = 0; c < columns; c++) {
      if (counts[c] === 0) continue;
      if (lastC >= 0 && c - lastC > 1) {
        const a = mean[lastC];
        const b = mean[c];
        for (let k = lastC + 1; k < c; k++) {
          const f = (k - lastC) / (c - lastC);
          mean[k] = a + (b - a) * f;
          min[k] = mean[k];
          max[k] = mean[k];
        }
      }
      lastC = c;
    }
  }
  return { mean, min, max };
}

/** Lowest and highest finite value of `values` (ignores NaN). */
export function finiteExtent(values: ArrayLike<number>): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (Number.isNaN(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return lo === Infinity ? null : [lo, hi];
}

/** Nicely rounded tick values covering [lo, hi] with about `count` steps. */
export function niceTicks(lo: number, hi: number, count: number): number[] {
  if (!(hi > lo)) return [lo];
  const step = niceStep((hi - lo) / Math.max(1, count));
  const first = Math.ceil(lo / step) * step;
  const ticks: number[] = [];
  for (let v = first; v <= hi + step * 1e-6; v += step) ticks.push(roundTo(v, step));
  return ticks;
}

export function niceStep(raw: number): number {
  if (raw <= 0) return 1;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / mag;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * mag;
}

function roundTo(v: number, step: number): number {
  const decimals = Math.max(0, -Math.floor(Math.log10(step)) + 1);
  return Number(v.toFixed(decimals));
}

const TIME_STEPS = [15, 30, 60, 120, 300, 600, 900, 1200, 1800, 3600, 7200, 10800];

/** Time-axis ticks (seconds) that leave at least `minGapPx` between labels. */
export function timeTicks(x0: number, x1: number, widthPx: number, minGapPx = 64): number[] {
  const span = x1 - x0;
  if (span <= 0 || widthPx <= 0) return [];
  const maxTicks = Math.max(2, Math.floor(widthPx / minGapPx));
  const step = TIME_STEPS.find((s) => span / s <= maxTicks) ?? TIME_STEPS[TIME_STEPS.length - 1];
  const ticks: number[] = [];
  for (let v = Math.ceil(x0 / step) * step; v <= x1; v += step) ticks.push(v);
  return ticks;
}

/** Elapsed-time label for an axis tick: `45m`, `1h`, `1h30`. */
export function formatAxisTime(sec: number): string {
  if (sec < 60 && sec > 0) return `${Math.round(sec)}s`;
  const total = Math.round(sec / 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`;
}

/** Elapsed clock for readouts: `0:45`, `12:05`, `1:02:09`. */
export function formatElapsed(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return `${h > 0 ? h + ':' : ''}${mm}:${String(r).padStart(2, '0')}`;
}

/** `5:07` from seconds per unit. */
export function formatPaceValue(secPerUnit: number): string {
  if (!Number.isFinite(secPerUnit) || secPerUnit <= 0) return '—';
  let m = Math.floor(secPerUnit / 60);
  let s = Math.round(secPerUnit % 60);
  if (s === 60) {
    m++;
    s = 0;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}
