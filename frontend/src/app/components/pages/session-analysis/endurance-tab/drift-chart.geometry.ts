import { DecouplingAnalysis } from '../analysis/decoupling';
import { formatAxisTime, formatPaceValue, niceTicks, timeTicks } from '../analysis/series';

export const DRIFT_MARGIN = { top: 26, right: 44, bottom: 24, left: 36 };
const M = DRIFT_MARGIN;
/** Share of the plot height the terrain profile may fill, from the bottom. */
const TERRAIN_SHARE = 0.4;
/** Below this altitude range (m) the terrain is flat enough to leave out. */
const MIN_TERRAIN_RANGE_M = 5;
/** Pace tick steps, seconds per km. */
const PACE_STEPS = [5, 10, 15, 20, 30, 60, 120];

export interface AxisTick {
  y: number;
  label: string;
}

export interface DriftGeometry {
  w: number;
  base: number;
  x: (sec: number) => number;
  /** Vertical position of a value relative to its first-half average, in %. */
  y: (pct: number) => number;
  /** The first-half average line (100 %). */
  ref: number;
  warmupW: number;
  splitX: number;
  outLine: string;
  hrLine: string;
  /** Region between the two lines; clipped above the output line it is drift, below it gain. */
  gap: string;
  clipUp: string;
  clipDown: string;
  /** Altitude profile behind the lines (running), or null. */
  terrain: string | null;
  /** Heart rate (bpm), left axis; also draws the grid. */
  hrTicks: AxisTick[];
  /** Power (W) or pace (min/km), right axis. */
  outTicks: AxisTick[];
  xTicks: { v: number; x: number; label: string }[];
}

/**
 * Lays out the drift chart. Both lines are drawn relative to their own first-half average, so
 * they meet on the reference line and the gap between them is the drift; the two axes translate
 * those positions back into bpm and watts (or pace).
 */
export function driftGeometry(d: DecouplingAnalysis, w: number, h: number): DriftGeometry | null {
  const pts = d.points;
  if (w < 120 || pts.length < 2 || d.baseOutput <= 0 || d.baseHr <= 0) return null;
  const base = h - M.bottom;
  const plotW = w - M.left - M.right;
  const end = Math.max(d.endSec, pts[pts.length - 1].sec);

  const vals = pts.flatMap((p) => [p.outputPct, p.hrPct]);
  const lo = Math.min(92, Math.floor(Math.min(...vals) - 2));
  const hi = Math.max(108, Math.ceil(Math.max(...vals) + 2));
  const x = (sec: number) => M.left + (sec / (end || 1)) * plotW;
  const y = (v: number) => base - ((v - lo) / (hi - lo)) * (base - M.top);

  const out = pts.map((p) => [x(p.sec), y(p.outputPct)] as const);
  const hr = pts.map((p) => [x(p.sec), y(p.hrPct)] as const);
  const outLine = path(out);
  const hrLine = path(hr);
  const x0 = out[0][0];
  const x1 = out[out.length - 1][0];
  const back = [...out].reverse().map(([px, py]) => `L${px.toFixed(1)},${py.toFixed(1)}`);

  const inRange = (pct: number) => pct > lo && pct < hi;
  const hrTicks = niceTicks((lo * d.baseHr) / 100, (hi * d.baseHr) / 100, 4)
    .map((bpm) => ({ pct: (bpm / d.baseHr) * 100, label: `${bpm}` }))
    .filter((t) => inRange(t.pct))
    .map((t) => ({ y: y(t.pct), label: t.label }));
  const outTicks = (d.usePower ? powerTicks(d.baseOutput, lo, hi) : paceTicks(d.baseOutput, lo, hi))
    .filter((t) => inRange(t.pct))
    .map((t) => ({ y: y(t.pct), label: t.label }));

  return {
    w,
    base,
    x,
    y,
    ref: y(100),
    warmupW: x(d.warmupSec) - M.left,
    splitX: x(d.splitSec),
    outLine,
    hrLine,
    gap: `${hrLine}${back.join('')}Z`,
    clipUp: `${outLine}L${x1},${M.top - 1}L${x0},${M.top - 1}Z`,
    clipDown: `${outLine}L${x1},${base}L${x0},${base}Z`,
    terrain: terrainPath(d, x, base, end),
    hrTicks,
    outTicks,
    xTicks: timeTicks(0, end, plotW, 64).map((v) => ({ v, x: x(v), label: formatAxisTime(v) })),
  };
}

function path(xy: readonly (readonly [number, number])[]): string {
  return xy.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join('');
}

function powerTicks(baseW: number, lo: number, hi: number) {
  return niceTicks((lo * baseW) / 100, (hi * baseW) / 100, 4).map((w) => ({
    pct: (w / baseW) * 100,
    label: `${w}`,
  }));
}

/**
 * Pace labels for the right axis. Speed grows upwards, so faster paces sit higher; ticks fall
 * on round paces (every 10 s, 15 s… per km), hence not quite evenly spaced.
 */
export function paceTicks(baseSpeed: number, lo: number, hi: number) {
  const fastest = 1000 / ((hi * baseSpeed) / 100);
  const slowest = 1000 / ((lo * baseSpeed) / 100);
  const step = PACE_STEPS.find((s) => (slowest - fastest) / s <= 4) ?? 300;
  const ticks: { pct: number; label: string }[] = [];
  for (let p = Math.ceil(fastest / step) * step; p <= slowest; p += step) {
    ticks.push({ pct: (1000 / p / baseSpeed) * 100, label: formatPaceValue(p) });
  }
  return ticks;
}

function terrainPath(
  d: DecouplingAnalysis,
  x: (sec: number) => number,
  base: number,
  end: number,
): string | null {
  const pts = d.terrain.filter((p) => p.sec <= end);
  if (pts.length < 2) return null;
  const alts = pts.map((p) => p.alt);
  const min = Math.min(...alts);
  const range = Math.max(...alts) - min;
  if (range < MIN_TERRAIN_RANGE_M) return null;
  const top = (base - M.top) * TERRAIN_SHARE;
  const line = path(pts.map((p) => [x(p.sec), base - ((p.alt - min) / range) * top] as const));
  return `${line}L${x(pts[pts.length - 1].sec).toFixed(1)},${base}L${x(pts[0].sec).toFixed(1)},${base}Z`;
}
