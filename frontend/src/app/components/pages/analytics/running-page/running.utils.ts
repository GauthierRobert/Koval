import {
  AerobicExclusion,
  AerobicRun,
  AerobicTrend,
  PaceRecord,
} from '../../../../services/running-analytics.service';
import { uiLocale } from '../../../../utils/locale.util';
import { formatFixed } from '../../../shared/format/format.utils';

/** Short labels of the pace-curve durations (seconds). */
export const RUN_DURATION_LABELS: Record<number, string> = {
  30: '30s',
  60: '1min',
  120: '2min',
  180: '3min',
  300: '5min',
  600: '10min',
  720: '12min',
  1200: '20min',
  1800: '30min',
  2700: '45min',
  3600: '1h',
  5400: '1h30',
  7200: '2h',
  10800: '3h',
};

export const durationLabel = (sec: number) => RUN_DURATION_LABELS[sec] ?? `${sec}s`;

/** `4:05` from seconds per km. */
export function formatPace(secPerKm: number | null | undefined): string {
  if (!secPerKm || secPerKm <= 0 || !Number.isFinite(secPerKm)) return '—';
  const total = Math.round(secPerKm);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Seconds per km for a speed in m/s. */
export const paceOf = (speedMps: number) => (speedMps > 0 ? 1000 / speedMps : 0);

/** `19:45` under an hour, `1:32:05` above. */
export function formatRaceTime(sec: number): string {
  const total = Math.round(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** `12 Nov` in the UI language. */
export function formatDay(date: string | null | undefined): string {
  return date
    ? new Date(date + 'T12:00:00').toLocaleDateString(uiLocale(), {
        day: 'numeric',
        month: 'short',
      })
    : '';
}

export interface PaceRow {
  duration: number;
  label: string;
  best: PaceRecord;
  period: PaceRecord | null;
  /** The all-time best was set inside the period. */
  isNew: boolean;
  /** Period speed ÷ all-time speed, 0–1. */
  ratio: number | null;
}

/** One row per duration with an all-time best, paired with the period's best. */
export function paceRows(allTime: PaceRecord[], period: PaceRecord[]): PaceRow[] {
  const byDuration = new Map(period.map((r) => [r.durationSeconds, r]));
  return allTime.map((best) => {
    const p = byDuration.get(best.durationSeconds) ?? null;
    return {
      duration: best.durationSeconds,
      label: durationLabel(best.durationSeconds),
      best,
      period: p,
      isNew: !!p && p.sessionId === best.sessionId && p.speedMps >= best.speedMps,
      ratio: p ? Math.min(1, p.speedMps / best.speedMps) : null,
    };
  });
}

export interface Headline {
  key: string;
  params: Record<string, unknown>;
}

/** What the period's best efforts say against the all-time ones. */
export function paceHeadline(rows: PaceRow[], runCount: number): Headline {
  if (!runCount) return { key: 'RUNNING.HEADLINE_NO_RUNS', params: {} };
  const fresh = rows.filter((r) => r.isNew);
  if (fresh.length) {
    return {
      key: fresh.length === 1 ? 'RUNNING.HEADLINE_NEW_ONE' : 'RUNNING.HEADLINE_NEW_MANY',
      params: { count: fresh.length, list: fresh.map((r) => r.label).join(', ') },
    };
  }
  const closest = rows
    .filter((r) => r.ratio !== null)
    .reduce<PaceRow | null>((a, b) => (!a || b.ratio! > a.ratio! ? b : a), null);
  return closest
    ? {
        key: 'RUNNING.HEADLINE_CLOSEST',
        params: { duration: closest.label, pct: Math.round(closest.ratio! * 100) },
      }
    : { key: 'RUNNING.HEADLINE_NO_RUNS', params: {} };
}

/** One sentence on the aerobic trend, or why there is none. */
export function aerobicHeadline(trend: AerobicTrend): Headline {
  const counted = trend.runs.filter((r) => r.included).length;
  if (!trend.runs.length) return { key: 'RUNNING.AEROBIC_HEADLINE_NO_RUNS', params: {} };
  if (!trend.trend) {
    return {
      key: 'RUNNING.AEROBIC_HEADLINE_TOO_FEW',
      params: { counted, total: trend.runs.length },
    };
  }
  const { changePct, spanDays } = trend.trend;
  const weeks = Math.max(1, Math.round(spanDays / 7));
  const key =
    changePct >= 1
      ? 'RUNNING.AEROBIC_HEADLINE_UP'
      : changePct <= -1
        ? 'RUNNING.AEROBIC_HEADLINE_DOWN'
        : 'RUNNING.AEROBIC_HEADLINE_FLAT';
  return { key, params: { pct: formatFixed(Math.abs(changePct), 1), weeks } };
}

/** Runs left out of the trend, grouped by reason, most frequent first. */
export function exclusionCounts(runs: AerobicRun[]): { reason: AerobicExclusion; count: number }[] {
  const counts = new Map<AerobicExclusion, number>();
  for (const r of runs) {
    if (!r.included && r.exclusion) counts.set(r.exclusion, (counts.get(r.exclusion) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count);
}

export type DecouplingLevel = 'good' | 'moderate' | 'high';

/** Same bands as the session analysis page: under 5 % good, under 10 % moderate. */
export function decouplingLevel(pct: number): DecouplingLevel {
  return pct < 5 ? 'good' : pct < 10 ? 'moderate' : 'high';
}

/** Weeks in date order, one point each, so the weekly line never doubles back. */
export function byWeek<T extends { weekStart: string; efficiency: number }>(weeks: T[]): T[] {
  const byStart = new Map(weeks.map((w) => [w.weekStart, w]));
  return [...byStart.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}
