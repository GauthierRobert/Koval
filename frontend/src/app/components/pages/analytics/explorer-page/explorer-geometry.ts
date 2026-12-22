import { uiLocale } from '../../../../utils/locale.util';
import { ChartPoint, HistogramBin, linearFit, LinearFit, rollingAverage } from './explorer-stats';
import { formatFixed } from '../../../shared/format/format.utils';
import { formatDayHeader } from '../../../../utils/date.utils';

/** Height of the SVG viewBox; its width is 1000. */
export const PLOT_H = 320;
const PAD_TOP = 14;
const PAD_BOTTOM = 10;

export interface Tick {
  pct: number;
  label: string;
}

export interface GridLine {
  y: number;
  top: number;
  label: string;
}

export interface Dot {
  id: string;
  left: number;
  top: number;
  title: string;
}

export interface Bar {
  /** Sessions in this range. */
  count: number;
  x: number;
  y: number;
  width: number;
  height: number;
  title: string;
}

export interface PlotGeometry {
  grid: GridLine[];
  ticks: Tick[];
  dots: Dot[];
  bars: Bar[];
  /** Rolling average (trend) as an SVG path. */
  linePath: string;
  /** Fitted straight line as an SVG path. */
  fitPath: string;
}

/** A "nice" step (1, 2, 2.5 or 5 × 10^n) splitting the span into about {@code count} parts. */
export function niceStep(span: number, count: number): number {
  if (span <= 0) return 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const f = raw / mag;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
}

function decimalsOf(step: number): number {
  return step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step)));
}

/** Value axis padded around the data and rounded to nice steps. */
function valueAxis(values: number[], includeZero = false) {
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  if (includeZero) lo = Math.min(0, lo);
  if (lo === hi) {
    lo -= Math.abs(lo) * 0.1 || 1;
    hi += Math.abs(hi) * 0.1 || 1;
  }
  const step = niceStep(hi - lo, 4);
  lo = includeZero && lo >= 0 ? 0 : Math.floor(lo / step) * step;
  hi = Math.ceil(hi / step) * step;
  return { lo, hi, step, decimals: decimalsOf(step) };
}

function yScale(lo: number, hi: number) {
  return (v: number) =>
    PLOT_H - PAD_BOTTOM - ((v - lo) / (hi - lo)) * (PLOT_H - PAD_TOP - PAD_BOTTOM);
}

function gridLines(lo: number, hi: number, step: number, decimals: number): GridLine[] {
  const y = yScale(lo, hi);
  const out: GridLine[] = [];
  for (let v = lo; v <= hi + step / 1000; v += step) {
    out.push({ y: y(v), top: (y(v) / PLOT_H) * 100, label: formatFixed(v, decimals) });
  }
  return out;
}

const pathOf = (pts: { x: number; y: number }[]) =>
  pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');

const dayLabel = (t: number) => formatDayHeader(new Date(t), 'date');

/** Axis date: with the year once the axis covers most of one, so "Dec" is never ambiguous. */
const tickLabel = (t: number, span: number) =>
  span > 300 * 86_400_000
    ? new Date(t).toLocaleDateString(uiLocale(), { month: 'short', year: 'numeric' })
    : dayLabel(t);

const fitPathOf = (
  fit: LinearFit | null,
  x0: number,
  x1: number,
  sx: (v: number) => number,
  sy: (v: number) => number,
) =>
  fit
    ? pathOf([
        { x: sx(x0), y: sy(fit.slope * x0 + fit.intercept) },
        { x: sx(x1), y: sy(fit.slope * x1 + fit.intercept) },
      ])
    : '';

/**
 * Metric over time: one dot per session, the rolling average as a line and the fitted trend.
 * {@code from}/{@code to} are the range bounds in epoch ms; the axis starts at the first session
 * when it is later than {@code from}, so a short history is not squeezed to the right.
 */
export function trendGeometry(
  points: ChartPoint[],
  from: number,
  to: number,
  format: (v: number) => string,
): PlotGeometry {
  const first = points[0]?.x ?? from;
  const start = Math.max(from, first - (to - first) * 0.03);
  const span = Math.max(to - start, 86_400_000);
  const sx = (t: number) => ((t - start) / span) * 1000;
  const axis = valueAxis(points.map((p) => p.y));
  const sy = yScale(axis.lo, axis.hi);
  const rolling = rollingAverage(points);
  return {
    grid: gridLines(axis.lo, axis.hi, axis.step, axis.decimals),
    ticks: [0, 1 / 3, 2 / 3, 1].map((f) => ({
      pct: f * 100,
      label: tickLabel(start + f * span, span),
    })),
    dots: points.map((p) => ({
      id: p.sessionId,
      left: sx(p.x) / 10,
      top: (sy(p.y) / PLOT_H) * 100,
      title: `${dayLabel(p.time)} · ${p.title} · ${format(p.y)}`,
    })),
    bars: [],
    linePath: pathOf(rolling.map((r) => ({ x: sx(r.x), y: sy(r.y) }))),
    fitPath:
      points.length > 2
        ? fitPathOf(linearFit(points), points[0].x, points[points.length - 1].x, sx, sy)
        : '',
  };
}

/** One metric against another, with the least-squares line. */
export function scatterGeometry(
  points: ChartPoint[],
  formatX: (v: number) => string,
  formatY: (v: number) => string,
): PlotGeometry {
  const xa = valueAxis(points.map((p) => p.x));
  const ya = valueAxis(points.map((p) => p.y));
  const sx = (v: number) => ((v - xa.lo) / (xa.hi - xa.lo)) * 1000;
  const sy = yScale(ya.lo, ya.hi);
  const ticks: Tick[] = [];
  for (let v = xa.lo; v <= xa.hi + xa.step / 1000; v += xa.step) {
    ticks.push({ pct: sx(v) / 10, label: formatFixed(v, xa.decimals) });
  }
  return {
    grid: gridLines(ya.lo, ya.hi, ya.step, ya.decimals),
    ticks,
    dots: points.map((p) => ({
      id: p.sessionId,
      left: sx(p.x) / 10,
      top: (sy(p.y) / PLOT_H) * 100,
      title: `${dayLabel(p.time)} · ${p.title} · ${formatX(p.x)} · ${formatY(p.y)}`,
    })),
    bars: [],
    linePath: '',
    fitPath: fitPathOf(linearFit(points), xa.lo, xa.hi, sx, sy),
  };
}

/** Histogram of a metric's values. */
export function distributionGeometry(
  bins: HistogramBin[],
  format: (v: number) => string,
  unit = '',
): PlotGeometry {
  if (!bins.length) return { grid: [], ticks: [], dots: [], bars: [], linePath: '', fitPath: '' };
  const counts = valueAxis(
    bins.map((b) => b.count),
    true,
  );
  const sy = yScale(0, counts.hi);
  const width = 1000 / bins.length;
  const gap = Math.min(6, width * 0.15);
  const step = Math.max(1, Math.ceil(bins.length / 6));
  return {
    grid: gridLines(0, counts.hi, Math.max(1, counts.step), 0),
    ticks: bins
      .map((b, i) => ({ pct: (i * width) / 10, label: format(b.from), i }))
      .filter((t) => t.i % step === 0)
      .map(({ pct, label }) => ({ pct, label })),
    dots: [],
    bars: bins.map((b, i) => ({
      x: i * width + gap / 2,
      width: width - gap,
      y: sy(b.count),
      height: sy(0) - sy(b.count),
      title: `${format(b.from)} – ${format(b.to)}${unit ? ` ${unit}` : ''}`,
      count: b.count,
    })),
    linePath: '',
    fitPath: '',
  };
}
