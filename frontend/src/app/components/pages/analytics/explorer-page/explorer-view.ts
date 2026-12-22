import {
  ExplorerChartType,
  ExplorerMetricKey,
  ExplorerResponse,
  ExplorerSport,
  RaceFilter,
  SavedChart,
} from '../../../../services/performance-analytics.service';
import { formatMetric, metricDef, MetricDef, METRICS } from './explorer-metrics';
import {
  correlationStrength,
  filterSessions,
  histogram,
  linearFit,
  scatterPoints,
  summarize,
  trendChangePct,
  trendPoints,
} from './explorer-stats';
import {
  distributionGeometry,
  PlotGeometry,
  scatterGeometry,
  trendGeometry,
} from './explorer-geometry';
import { formatFixed } from '../../../shared/format/format.utils';

/** What the athlete picked in the explorer. */
export interface ExplorerConfig {
  chartType: ExplorerChartType;
  metric: ExplorerMetricKey;
  xMetric: ExplorerMetricKey;
  sports: ExplorerSport[];
  rangeDays: number;
  raceFilter: RaceFilter;
}

export const DEFAULT_CONFIG: ExplorerConfig = {
  chartType: 'TREND',
  metric: 'tss',
  xMetric: 'duration',
  sports: [],
  rangeDays: 365,
  raceFilter: 'ALL',
};

/** The saved chart that shows exactly this config, so it is marked open and not saved twice. */
export function savedAs(charts: SavedChart[], config: ExplorerConfig): SavedChart | null {
  const sports = (list: ExplorerSport[] | null) => [...(list ?? [])].sort().join();
  return (
    charts.find(
      (c) =>
        c.chartType === config.chartType &&
        c.metric === config.metric &&
        (c.chartType !== 'SCATTER' || c.xMetric === config.xMetric) &&
        c.rangeDays === config.rangeDays &&
        (c.raceFilter ?? 'ALL') === config.raceFilter &&
        sports(c.sports) === sports(config.sports),
    ) ?? null
  );
}

export interface Headline {
  key: string;
  params: Record<string, unknown>;
}

export interface SummaryView {
  count: number;
  mean: string;
  median: string;
  min: string;
  max: string;
}

export interface ExplorerView {
  /** Sessions in the range after the sport and race filters. */
  filtered: number;
  /** Sessions plotted (carrying the charted metric or metrics). */
  plotted: number;
  /** Sessions carrying each metric after the filters, for the metric menus. */
  counts: Partial<Record<ExplorerMetricKey, number>>;
  y: MetricDef;
  x: MetricDef | null;
  geometry: PlotGeometry | null;
  headline: Headline | null;
  summary: SummaryView | null;
}

const fmt = (def: MetricDef) => (v: number) => formatMetric(def, v);

/** Everything the explorer page shows for a data set and a config. Pure. */
export function buildExplorerView(
  data: ExplorerResponse,
  config: ExplorerConfig,
  now: number,
): ExplorerView {
  const sessions = filterSessions(data.sessions, config);
  const counts: Partial<Record<ExplorerMetricKey, number>> = {};
  for (const m of METRICS) {
    counts[m.key] = sessions.filter((s) => s.metrics[m.key] != null).length;
  }
  const y = metricDef(config.metric);
  const scatter = config.chartType === 'SCATTER';
  const x = scatter ? metricDef(config.xMetric) : null;
  const base = { filtered: sessions.length, counts, y, x };

  if (config.chartType === 'SCATTER' && x) {
    const pts = scatterPoints(sessions, x.key, y.key);
    if (pts.length < 2)
      return { ...base, plotted: pts.length, geometry: null, headline: null, summary: null };
    const fit = linearFit(pts);
    return {
      ...base,
      plotted: pts.length,
      geometry: scatterGeometry(pts, fmt(x), fmt(y)),
      headline: fit
        ? {
            key: `EXPLORER.HEADLINE_CORRELATION_${correlationStrength(fit.r)}`,
            params: { r: formatFixed(fit.r, 2), count: pts.length },
          }
        : null,
      summary: summaryView(
        pts.map((p) => p.y),
        y,
      ),
    };
  }

  const pts = trendPoints(sessions, y.key);
  if (!pts.length) return { ...base, plotted: 0, geometry: null, headline: null, summary: null };
  const summary = summaryView(
    pts.map((p) => p.y),
    y,
  );

  if (config.chartType === 'DISTRIBUTION') {
    const values = pts.map((p) => p.y);
    return {
      ...base,
      plotted: pts.length,
      geometry: distributionGeometry(histogram(values), (v) => formatFixed(v, y.decimals), y.unit),
      headline: summary
        ? {
            key: 'EXPLORER.HEADLINE_DISTRIBUTION',
            params: { median: summary.median, count: pts.length },
          }
        : null,
      summary,
    };
  }

  const from = now - config.rangeDays * 86_400_000;
  const change = trendChangePct(pts);
  return {
    ...base,
    plotted: pts.length,
    geometry: trendGeometry(pts, from, now, fmt(y)),
    headline:
      change === null
        ? null
        : {
            key:
              Math.abs(change) < 1
                ? 'EXPLORER.HEADLINE_TREND_FLAT'
                : change > 0
                  ? 'EXPLORER.HEADLINE_TREND_UP'
                  : 'EXPLORER.HEADLINE_TREND_DOWN',
            params: { pct: formatFixed(Math.abs(change), 1), count: pts.length },
          },
    summary,
  };
}

function summaryView(values: number[], def: MetricDef): SummaryView | null {
  const s = summarize(values);
  if (!s) return null;
  const f = fmt(def);
  return { count: s.count, mean: f(s.mean), median: f(s.median), min: f(s.min), max: f(s.max) };
}
