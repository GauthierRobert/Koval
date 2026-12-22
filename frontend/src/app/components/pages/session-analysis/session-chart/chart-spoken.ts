import { FitRecord } from '../../../../services/metrics.service';
import { formatFixed } from '../../../shared/format/format.utils';
import { computeRangeStats } from '../analysis/range-stats';
import { formatElapsed, MetricKey, SessionSeries } from '../analysis/series';
import { hoverItems, rangeItems, ReadoutItem } from './chart-readout';

export interface SpokenTimeline {
  records: FitRecord[];
  series: SessionSeries;
  sport: string;
  keys: MetricKey[];
  smoothed: Partial<Record<MetricKey, Float32Array>>;
  index: number | null;
  selection: { startIdx: number; endIdx: number } | null;
}

type Translate = (key: string, params?: Record<string, string>) => string;

/** The readout above the timeline as one sentence: the selection, the moment, or the activity. */
export function spokenTimeline(chart: SpokenTimeline, translate: Translate): string {
  const { records, series, sport, keys, index, selection } = chart;
  const said = (items: ReadoutItem[]) =>
    items.map((i) => `${translate(i.label)} ${i.value} ${i.unit}`).join(', ');
  if (index !== null && !selection) {
    const values: Partial<Record<MetricKey, number>> = {};
    for (const key of keys) values[key] = chart.smoothed[key]?.[index] ?? NaN;
    const km = series.hasDistance ? `, ${formatFixed(series.d[index], 2)} km` : '';
    return `${formatElapsed(series.t[index])}${km}. ${said(hoverItems(keys, values, series, sport))}`;
  }
  const { startIdx, endIdx } = selection ?? { startIdx: 0, endIdx: records.length - 1 };
  const stats = computeRangeStats(records, startIdx, endIdx, sport);
  if (!stats) return '';
  const values = said(rangeItems(keys, stats, series, sport));
  return selection
    ? translate('ANALYSIS.CHART.SPOKEN_SELECTION', {
        from: formatElapsed(stats.startSec),
        to: formatElapsed(stats.startSec + stats.durationSec),
        values,
      })
    : translate('ANALYSIS.CHART.SPOKEN_SESSION', {
        duration: formatElapsed(stats.durationSec),
        values,
      });
}
