import {
  ExplorerMetricKey,
  ExplorerSport,
} from '../../../../services/performance-analytics.service';
import { formatFixed } from '../../../shared/format/format.utils';
import { percentSign } from '../../../../utils/percent.util';

export type MetricGroup = 'GENERAL' | 'CYCLING' | 'RUNNING';

/** How a metric is labelled, converted for axes and formatted. */
export interface MetricDef {
  key: ExplorerMetricKey;
  labelKey: string;
  group: MetricGroup;
  /** Unit of the displayed value (after {@link toDisplay}); empty for unitless. */
  unit: string;
  /** Sports that can carry the metric; null for every sport. */
  sports: ExplorerSport[] | null;
  /** Decimals shown on axes and in tooltips. */
  decimals: number;
  /** SI value → displayed value (hours, km, km/h, %). */
  toDisplay: (v: number) => number;
}

const same = (v: number) => v;

const def = (
  key: ExplorerMetricKey,
  group: MetricGroup,
  unit: string,
  decimals: number,
  sports: ExplorerSport[] | null = null,
  toDisplay: (v: number) => number = same,
): MetricDef => ({
  key,
  labelKey: `EXPLORER.METRIC_${key.replace(/([A-Z0-9]+)/g, '_$1').toUpperCase()}`,
  group,
  unit,
  sports,
  decimals,
  toDisplay,
});

const RIDE: ExplorerSport[] = ['CYCLING'];
const RUN: ExplorerSport[] = ['RUNNING'];

/** Every metric the explorer offers, in menu order. */
export const METRICS: MetricDef[] = [
  def('duration', 'GENERAL', 'h', 2, null, (s) => s / 3600),
  def('distance', 'GENERAL', 'km', 1, null, (m) => m / 1000),
  def('tss', 'GENERAL', 'TSS', 0),
  def('intensityFactor', 'GENERAL', '', 2),
  def('avgHeartRate', 'GENERAL', 'bpm', 0),
  def('maxHeartRate', 'GENERAL', 'bpm', 0),
  def('avgSpeed', 'GENERAL', 'km/h', 1, null, (mps) => mps * 3.6),
  def('rpe', 'GENERAL', '/10', 0),
  def('decoupling', 'GENERAL', '%', 1, ['CYCLING', 'RUNNING']),
  def('avgPower', 'CYCLING', 'W', 0, RIDE),
  def('normalizedPower', 'CYCLING', 'W', 0, RIDE),
  def('avgCadence', 'CYCLING', 'rpm', 0, RIDE),
  def('workKj', 'CYCLING', 'kJ', 0, RIDE),
  def('variabilityIndex', 'CYCLING', '', 2, RIDE),
  def('efficiencyFactor', 'CYCLING', 'W/bpm', 2, RIDE),
  def('best5min', 'CYCLING', 'W', 0, RIDE),
  def('best20min', 'CYCLING', 'W', 0, RIDE),
  def('best60min', 'CYCLING', 'W', 0, RIDE),
  def('durability1000', 'CYCLING', '%', 1, RIDE),
  def('durability2000', 'CYCLING', '%', 1, RIDE),
  def('runEfficiency', 'RUNNING', 'm/min/bpm', 2, RUN),
  def('paceVariability', 'RUNNING', '%', 1, RUN, (v) => v * 100),
  def('climbPerKm', 'RUNNING', 'm/km', 1, RUN),
];

export const METRIC_GROUPS: { id: MetricGroup; labelKey: string; metrics: MetricDef[] }[] = (
  ['GENERAL', 'CYCLING', 'RUNNING'] as MetricGroup[]
).map((id) => ({
  id,
  labelKey: `EXPLORER.GROUP_${id}`,
  metrics: METRICS.filter((m) => m.group === id),
}));

const BY_KEY = new Map(METRICS.map((m) => [m.key, m]));

export function metricDef(key: ExplorerMetricKey): MetricDef {
  return BY_KEY.get(key) ?? METRICS[0];
}

export function isMetricKey(key: string | null | undefined): key is ExplorerMetricKey {
  return !!key && BY_KEY.has(key as ExplorerMetricKey);
}

/** A displayed value with its unit, e.g. `1.42 W/bpm`. */
export function formatMetric(def: MetricDef, displayValue: number): string {
  const n = formatFixed(displayValue, def.decimals);
  if (def.unit === '%') return n + percentSign();
  return def.unit ? `${n} ${def.unit}` : n;
}
