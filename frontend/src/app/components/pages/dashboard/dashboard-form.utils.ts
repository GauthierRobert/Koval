import { PmcDataPoint } from '../../../services/metrics.service';
import { toDateKey } from '../../../utils/date.utils';
import { FormZone, formZone } from '../../../utils/form-zone.util';

export interface FormSnapshot {
  ctl: number | null;
  atl: number | null;
  tsb: number | null;
  /** Change of fitness / fatigue over the last 7 days. */
  ctlDelta: number | null;
  atlDelta: number | null;
  /** Week-over-week fitness change, in % of the current fitness. */
  rampPct: number | null;
  state: FormZone | null;
  /** Form of the last four weeks, for its curve; null without a week of it. */
  trend: FormTrend | null;
}

export interface FormTrend {
  /** SVG points in a 100 × 100 box, top = highest. */
  points: string;
  /** The last point: today. */
  last: { x: number; y: number };
  /** Height of the zero line (fatigue equals fitness), in the same box. */
  zeroY: number;
  low: number;
  high: number;
}

function measured(pmc: PmcDataPoint[]): PmcDataPoint[] {
  return (pmc ?? []).filter((p) => !p.predicted);
}

const TREND_DAYS = 28;

/** The curve of the form up to `untilKey`. Zero is always in view: it is what the form is read against. */
export function formTrend(real: PmcDataPoint[], untilKey: string): FormTrend | null {
  const values = real
    .filter((p) => p.date <= untilKey)
    .slice(-TREND_DAYS)
    .map((p) => p.tsb ?? 0);
  if (values.length < 7) return null;
  const low = Math.min(...values);
  const high = Math.max(...values);
  const top = Math.max(high, 0);
  const span = top - Math.min(low, 0) || 1;
  const x = (i: number): number => +((i / (values.length - 1)) * 100).toFixed(1);
  const y = (v: number): number => +(((top - v) / span) * 100).toFixed(1);
  const end = values.length - 1;
  return {
    points: values.map((v, i) => `${x(i)},${y(v)}`).join(' '),
    last: { x: x(end), y: y(values[end]) },
    zeroY: y(0),
    low,
    high,
  };
}

function delta(real: PmcDataPoint[], key: 'ctl' | 'atl'): number | null {
  if (real.length < 2) return null;
  const latest = real[real.length - 1];
  const from = new Date(latest.date + 'T00:00:00');
  from.setDate(from.getDate() - 7);
  const past = real.find((p) => p.date >= toDateKey(from));
  if (!past || past === latest) return null;
  return (latest[key] ?? 0) - (past[key] ?? 0);
}

/** Today's fitness, fatigue and form (or the latest measured day), with their 7-day trends. */
export function formSnapshot(pmc: PmcDataPoint[], todayKey: string): FormSnapshot {
  const real = measured(pmc);
  const point = real.find((p) => p.date === todayKey) ?? real[real.length - 1] ?? null;
  const ctlDelta = delta(real, 'ctl');
  const base = real[real.length - 1]?.ctl;
  return {
    ctl: point?.ctl ?? null,
    atl: point?.atl ?? null,
    tsb: point?.tsb ?? null,
    ctlDelta,
    atlDelta: delta(real, 'atl'),
    rampPct: ctlDelta != null && base && base > 0 ? (ctlDelta / base) * 100 : null,
    state: point?.tsb == null ? null : formZone(point.tsb),
    trend: formTrend(real, todayKey),
  };
}
