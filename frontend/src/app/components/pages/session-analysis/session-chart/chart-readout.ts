import { formatPaceValue, MetricKey, SessionSeries } from '../analysis/series';
import { RangeStats } from '../analysis/range-stats';
import { formatFixed } from '../../../shared/format/format.utils';

/** One value in the readout strip above the chart. */
export interface ReadoutItem {
  key: MetricKey;
  /** i18n key of the label. */
  label: string;
  value: string;
  unit: string;
  /** Optional secondary figure, e.g. `NP 251` or `max 182`. */
  sub?: string;
}

const LABEL: Record<MetricKey, string> = {
  power: 'ANALYSIS.METRIC_POWER',
  hr: 'ANALYSIS.METRIC_HR',
  speed: 'ANALYSIS.METRIC_SPEED',
  cadence: 'ANALYSIS.METRIC_CADENCE',
  elevation: 'ANALYSIS.METRIC_ELEVATION',
};

export function metricLabel(key: MetricKey, paceMode: SessionSeries['paceMode']): string {
  return key === 'speed' && paceMode !== 'none' ? 'ANALYSIS.METRIC_PACE' : LABEL[key];
}

export function metricUnit(key: MetricKey, series: SessionSeries, sport: string): string {
  switch (key) {
    case 'power':
      return 'W';
    case 'hr':
      return 'bpm';
    case 'speed':
      return series.paceMode === 'km' ? '/km' : series.paceMode === '100m' ? '/100m' : 'km/h';
    case 'cadence':
      return sport === 'RUNNING' ? 'spm' : 'rpm';
    case 'elevation':
      return 'm';
  }
}

function formatValue(key: MetricKey, v: number, paceMode: SessionSeries['paceMode']): string {
  if (Number.isNaN(v)) return '—';
  if (key === 'speed') return paceMode !== 'none' ? formatPaceValue(v) : formatFixed(v, 1);
  return Math.round(v).toString();
}

/** Values under the cursor, from the plotted (smoothed) series. */
export function hoverItems(
  keys: MetricKey[],
  values: Partial<Record<MetricKey, number>>,
  series: SessionSeries,
  sport: string,
): ReadoutItem[] {
  return keys.map((key) => ({
    key,
    label: metricLabel(key, series.paceMode),
    value: formatValue(key, values[key] ?? NaN, series.paceMode),
    unit: metricUnit(key, series, sport),
  }));
}

/** Averages over a range (selection or the whole session). */
export function rangeItems(
  keys: MetricKey[],
  s: RangeStats,
  series: SessionSeries,
  sport: string,
): ReadoutItem[] {
  const out: ReadoutItem[] = [];
  for (const key of keys) {
    const base = {
      key,
      label: metricLabel(key, series.paceMode),
      unit: metricUnit(key, series, sport),
    };
    switch (key) {
      case 'power':
        if (s.avgPower == null) continue;
        out.push({
          ...base,
          value: Math.round(s.avgPower).toString(),
          sub: s.normalizedPower ? `NP ${Math.round(s.normalizedPower)}` : undefined,
        });
        break;
      case 'hr':
        if (s.avgHr == null) continue;
        out.push({ ...base, value: Math.round(s.avgHr).toString(), sub: `max ${s.maxHr}` });
        break;
      case 'speed': {
        if (s.avgSpeed == null) continue;
        const value =
          series.paceMode === 'none'
            ? formatFixed(s.avgSpeed * 3.6, 1)
            : formatPaceValue((series.paceMode === 'km' ? 1000 : 100) / s.avgSpeed);
        out.push({ ...base, value });
        break;
      }
      case 'cadence':
        if (s.avgCadence == null) continue;
        out.push({ ...base, value: Math.round(s.avgCadence).toString() });
        break;
      case 'elevation':
        if (s.elevationGainM == null) continue;
        out.push({ ...base, label: 'ANALYSIS.METRIC_CLIMBING', value: `+${s.elevationGainM}` });
        break;
    }
  }
  return out;
}
