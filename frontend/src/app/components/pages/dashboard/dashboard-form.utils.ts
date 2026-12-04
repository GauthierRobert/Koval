import { PmcDataPoint } from '../../../services/metrics.service';
import { toDateKey } from '../../../utils/date.utils';

/** Training-stress-balance bands used across the dashboard. */
export type FormState = 'fresh' | 'neutral' | 'productive' | 'stressed';

export interface FormSnapshot {
  ctl: number | null;
  atl: number | null;
  tsb: number | null;
  /** Change of fitness / fatigue over the last 7 days. */
  ctlDelta: number | null;
  atlDelta: number | null;
  /** Week-over-week fitness change, in % of the current fitness. */
  rampPct: number | null;
  state: FormState | null;
}

export const FORM_LABEL_KEYS: Record<FormState, string> = {
  fresh: 'DASHBOARD.KPI_FORM_FRESH',
  neutral: 'DASHBOARD.KPI_FORM_NEUTRAL',
  productive: 'DASHBOARD.KPI_FORM_PRODUCTIVE',
  stressed: 'DASHBOARD.KPI_FORM_STRESSED',
};

export const FORM_ADVICE_KEYS: Record<FormState, string> = {
  fresh: 'DASHBOARD.READINESS_ADVICE_FRESH',
  neutral: 'DASHBOARD.READINESS_ADVICE_NEUTRAL',
  productive: 'DASHBOARD.READINESS_ADVICE_PRODUCTIVE',
  stressed: 'DASHBOARD.READINESS_ADVICE_STRESSED',
};

export function formState(tsb: number | null | undefined): FormState | null {
  if (tsb == null) return null;
  if (tsb > 5) return 'fresh';
  if (tsb < -10) return 'stressed';
  if (tsb < 0) return 'productive';
  return 'neutral';
}

function measured(pmc: PmcDataPoint[]): PmcDataPoint[] {
  return (pmc ?? []).filter((p) => !p.predicted);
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
    state: formState(point?.tsb),
  };
}
