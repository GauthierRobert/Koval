import {
  ExplorerMetricKey,
  ExplorerSession,
  ExplorerSport,
  RaceFilter,
} from '../../../../services/performance-analytics.service';
import { metricDef } from './explorer-metrics';

const DAY_MS = 86_400_000;
/** Window of the rolling average on a trend. */
export const ROLLING_DAYS = 28;

export interface SessionFilter {
  sports: ExplorerSport[];
  raceFilter: RaceFilter;
}

/** One session placed on a chart, values already converted for display. */
export interface ChartPoint {
  sessionId: string;
  title: string;
  /** Epoch ms of completion. */
  time: number;
  x: number;
  y: number;
}

export interface LinearFit {
  slope: number;
  intercept: number;
  /** Pearson correlation, −1 to 1. */
  r: number;
}

export interface Summary {
  count: number;
  mean: number;
  median: number;
  min: number;
  max: number;
}

export interface HistogramBin {
  from: number;
  to: number;
  count: number;
}

export function filterSessions(sessions: ExplorerSession[], f: SessionFilter): ExplorerSession[] {
  return sessions.filter(
    (s) =>
      (f.sports.length === 0 || f.sports.includes(s.sport)) &&
      (f.raceFilter === 'ALL' || (f.raceFilter === 'RACES_ONLY' ? s.race : !s.race)),
  );
}

const timeOf = (s: ExplorerSession) => new Date(s.completedAt).getTime();
const valueOf = (s: ExplorerSession, key: ExplorerMetricKey): number | null => {
  const raw = s.metrics[key];
  return raw == null || !Number.isFinite(raw) ? null : metricDef(key).toDisplay(raw);
};

/** Sessions carrying the metric, in time order, x = time. */
export function trendPoints(sessions: ExplorerSession[], metric: ExplorerMetricKey): ChartPoint[] {
  return sessions
    .map((s) => ({ s, y: valueOf(s, metric) }))
    .filter((p): p is { s: ExplorerSession; y: number } => p.y !== null)
    .map(({ s, y }) => ({
      sessionId: s.sessionId,
      title: s.title ?? '',
      time: timeOf(s),
      x: timeOf(s),
      y,
    }))
    .sort((a, b) => a.time - b.time);
}

/** Sessions carrying both metrics. */
export function scatterPoints(
  sessions: ExplorerSession[],
  xMetric: ExplorerMetricKey,
  yMetric: ExplorerMetricKey,
): ChartPoint[] {
  const out: ChartPoint[] = [];
  for (const s of sessions) {
    const x = valueOf(s, xMetric);
    const y = valueOf(s, yMetric);
    if (x === null || y === null) continue;
    out.push({ sessionId: s.sessionId, title: s.title ?? '', time: timeOf(s), x, y });
  }
  return out;
}

/** Mean of the points of the trailing {@link ROLLING_DAYS} days, at each point. */
export function rollingAverage(
  points: ChartPoint[],
  days = ROLLING_DAYS,
): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  let start = 0;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    sum += points[i].y;
    while (points[i].x - points[start].x > days * DAY_MS) sum -= points[start++].y;
    out.push({ x: points[i].x, y: sum / (i - start + 1) });
  }
  return out;
}

/** Least-squares line through the points; null with fewer than 3 points or no spread in x. */
export function linearFit(points: { x: number; y: number }[]): LinearFit | null {
  const n = points.length;
  if (n < 3) return null;
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (const p of points) {
    sxy += (p.x - mx) * (p.y - my);
    sxx += (p.x - mx) ** 2;
    syy += (p.y - my) ** 2;
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx, r: syy === 0 ? 0 : sxy / Math.sqrt(sxx * syy) };
}

export function summarize(values: number[]): Summary | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return {
    count: sorted.length,
    mean: sorted.reduce((s, v) => s + v, 0) / sorted.length,
    median: sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2,
    min: sorted[0],
    max: sorted[sorted.length - 1],
  };
}

/** Equal-width bins, about √n of them (5 to 20). */
export function histogram(values: number[]): HistogramBin[] {
  if (!values.length) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min === max) return [{ from: min, to: max, count: values.length }];
  const count = Math.min(20, Math.max(5, Math.round(Math.sqrt(values.length))));
  const width = (max - min) / count;
  const bins: HistogramBin[] = Array.from({ length: count }, (_, i) => ({
    from: min + i * width,
    to: min + (i + 1) * width,
    count: 0,
  }));
  for (const v of values) bins[Math.min(count - 1, Math.floor((v - min) / width))].count++;
  return bins;
}

/** How a trend moved over the period: the fitted change from first to last session, in %. */
export function trendChangePct(points: ChartPoint[]): number | null {
  const fit = linearFit(points);
  if (!fit || points.length < 3) return null;
  const start = fit.slope * points[0].x + fit.intercept;
  const end = fit.slope * points[points.length - 1].x + fit.intercept;
  if (start === 0) return null;
  return ((end - start) / Math.abs(start)) * 100;
}

/** Plain-language strength of a correlation. */
export function correlationStrength(r: number): 'NONE' | 'WEAK' | 'MODERATE' | 'STRONG' {
  const a = Math.abs(r);
  return a < 0.2 ? 'NONE' : a < 0.4 ? 'WEAK' : a < 0.7 ? 'MODERATE' : 'STRONG';
}
