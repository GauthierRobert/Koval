import { DecouplingAnalysis } from '../analysis/decoupling';
import { niceTicks, timeTicks } from '../analysis/series';
import { formatSigned } from '../../../shared/format/format.utils';
import { percentSign } from '../../../../utils/percent.util';
import { formatEffortDuration } from '../../../../utils/effort-duration.util';

export const DRIFT_MARGIN = { top: 30, right: 12, bottom: 26, left: 44 };
const M = DRIFT_MARGIN;
/** Share of the plot height the terrain profile may fill, from the bottom. */
const TERRAIN_SHARE = 0.38;
/** Below this altitude range (m) the terrain is flat enough to leave out. */
const MIN_TERRAIN_RANGE_M = 5;

type Pt = readonly [number, number];

export interface DriftGeometry {
  w: number;
  base: number;
  x: (sec: number) => number;
  /** Vertical position of a value relative to its first-half average, in %. */
  y: (pct: number) => number;
  /** The first-half average (0 % deviation). */
  ref: number;
  warmupW: number;
  /** Left edge of the cool-down band, null when none was left out. */
  cooldownX: number | null;
  /** Right edge of the plot. */
  endX: number;
  splitX: number;
  outLine: string;
  hrLine: string;
  /** Region between the two lines; clipped above the output line it is drift, below it gain. */
  gap: string;
  clipUp: string;
  clipDown: string;
  /** Altitude profile behind the lines (runs): filled area and its ridge line, or null. */
  terrain: { area: string; ridge: string } | null;
  /** Single axis: deviation from the first-half average, in %. */
  yTicks: { y: number; label: string; zero: boolean }[];
  xTicks: { v: number; x: number; label: string }[];
}

/**
 * Lays out the drift chart on one axis: each series as a deviation from its own first-half
 * average, so both lines meet on the zero line and the gap between them is the drift. Real
 * values (bpm, W, min/km) are given by the readout, never by a second axis.
 */
export function driftGeometry(d: DecouplingAnalysis, w: number, h: number): DriftGeometry | null {
  const pts = d.points;
  if (w < 120 || pts.length < 2) return null;
  const base = h - M.bottom;
  const plotW = w - M.left - M.right;
  const end = Math.max(d.sessionSec, d.endSec, pts[pts.length - 1].sec);

  const vals = pts.flatMap((p) => [p.outputPct, p.hrPct]);
  const lo = Math.min(92, Math.floor(Math.min(...vals) - 3));
  const hi = Math.max(108, Math.ceil(Math.max(...vals) + 3));
  const x = (sec: number) => M.left + (sec / (end || 1)) * plotW;
  const y = (v: number) => base - ((v - lo) / (hi - lo)) * (base - M.top);

  const out: Pt[] = pts.map((p) => [x(p.sec), y(p.outputPct)]);
  const hr: Pt[] = pts.map((p) => [x(p.sec), y(p.hrPct)]);
  const outLine = smoothPath(out);
  const hrLine = smoothPath(hr);
  const x0 = out[0][0].toFixed(1);
  const x1 = out[out.length - 1][0].toFixed(1);
  const outBack = smoothPath([...out].reverse()).replace(/^M/, 'L');

  const yTicks = niceTicks(lo - 100, hi - 100, 4)
    .filter((v) => v + 100 > lo && v + 100 < hi)
    .map((v) => ({ y: y(v + 100), label: signedPct(v), zero: v === 0 }));
  if (!yTicks.some((t) => t.zero)) yTicks.push({ y: y(100), label: '0', zero: true });

  return {
    w,
    base,
    x,
    y,
    ref: y(100),
    warmupW: x(d.warmupSec) - M.left,
    cooldownX: d.cooldownSec == null ? null : x(d.cooldownSec),
    endX: x(end),
    splitX: x(d.splitSec),
    outLine,
    hrLine,
    gap: `${hrLine}${outBack}Z`,
    clipUp: `${outLine}L${x1},${M.top - 1}L${x0},${M.top - 1}Z`,
    clipDown: `${outLine}L${x1},${base}L${x0},${base}Z`,
    terrain: terrainPaths(d, x, base, end),
    yTicks,
    xTicks: timeTicks(0, end, plotW, 64).map((v) => ({
      v,
      x: x(v),
      label: formatEffortDuration(v),
    })),
  };
}

/** `+6%`, `−2%`, `0`. */
export function signedPct(v: number, decimals = 0): string {
  const text = formatSigned(v, decimals);
  return text === '0' ? text : text + percentSign();
}

/**
 * Monotone cubic (Fritsch–Carlson) through the points: smooth, but never overshoots between
 * two samples, so a curve never shows a peak the data does not have.
 */
export function smoothPath(p: readonly Pt[]): string {
  const n = p.length;
  if (!n) return '';
  const f = (v: number) => v.toFixed(1);
  if (n < 3) return p.map(([px, py], i) => `${i ? 'L' : 'M'}${f(px)},${f(py)}`).join('');

  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(p[i + 1][0] - p[i][0]);
    slope.push(dx[i] === 0 ? 0 : (p[i + 1][1] - p[i][1]) / dx[i]);
  }
  const t: number[] = [slope[0]];
  for (let i = 1; i < n - 1; i++) {
    t.push(slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2);
  }
  t.push(slope[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      t[i] = t[i + 1] = 0;
      continue;
    }
    const a = t[i] / slope[i];
    const b = t[i + 1] / slope[i];
    const s = a * a + b * b;
    if (s > 9) {
      const k = 3 / Math.sqrt(s);
      t[i] = k * a * slope[i];
      t[i + 1] = k * b * slope[i];
    }
  }

  let d = `M${f(p[0][0])},${f(p[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d +=
      `C${f(p[i][0] + h)},${f(p[i][1] + t[i] * h)}` +
      ` ${f(p[i + 1][0] - h)},${f(p[i + 1][1] - t[i + 1] * h)}` +
      ` ${f(p[i + 1][0])},${f(p[i + 1][1])}`;
  }
  return d;
}

function terrainPaths(
  d: DecouplingAnalysis,
  x: (sec: number) => number,
  base: number,
  end: number,
): { area: string; ridge: string } | null {
  const pts = d.terrain.filter((p) => p.sec <= end);
  if (pts.length < 2) return null;
  const alts = pts.map((p) => p.alt);
  const min = Math.min(...alts);
  const range = Math.max(...alts) - min;
  if (range < MIN_TERRAIN_RANGE_M) return null;
  const top = (base - M.top) * TERRAIN_SHARE;
  const ridge = smoothPath(pts.map((p) => [x(p.sec), base - ((p.alt - min) / range) * top] as Pt));
  const first = x(pts[0].sec).toFixed(1);
  const last = x(pts[pts.length - 1].sec).toFixed(1);
  return { ridge, area: `${ridge}L${last},${base}L${first},${base}Z` };
}
