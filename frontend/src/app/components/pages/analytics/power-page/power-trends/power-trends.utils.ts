import {
  CriticalPowerPoint,
  DurabilityLevel,
  DurabilityMonth,
} from '../../../../../services/performance-analytics.service';
import { formatFixed } from '../../../../shared/format/format.utils';
import { uiLocale } from '../../../../../utils/locale.util';

export const CP_CHART_H = 240;
const PAD_TOP = 14;
const PAD_BOTTOM = 10;
export const DURABILITY_LEVELS = [0, 1000, 2000, 3000];

export const monthLabel = (month: string) =>
  new Date(month + '-15T12:00:00').toLocaleDateString(uiLocale(), {
    month: 'short',
    year: '2-digit',
  });

/** Axis label: the year only where it changes, so "Feb 26" never reads as a day. */
const tickLabel = (month: string, first: boolean) => {
  const date = new Date(month + '-15T12:00:00');
  const name = date.toLocaleDateString(uiLocale(), { month: 'short' });
  return first ? `${name} ${date.getFullYear()}` : name;
};

/** Months from the first one with a critical power: an empty start only squeezes the line. */
export function fromFirstCp(points: CriticalPowerPoint[]): CriticalPowerPoint[] {
  const first = points.findIndex((p) => p.cp !== null);
  return first > 0 ? points.slice(first) : points;
}

export interface CpGeometry {
  cpPath: string;
  ftpPath: string;
  grid: { y: number; top: number; label: string }[];
  dots: { month: string; left: number; top: number; title: string }[];
  ticks: { pct: number; label: string }[];
}

/** CP per month as a line, the saved FTP as a dashed step, months evenly spaced. */
export function cpGeometry(points: CriticalPowerPoint[]): CpGeometry | null {
  const withCp = points.filter((p) => p.cp !== null);
  if (withCp.length === 0) return null;
  const values = points.flatMap((p) => [p.cp, p.ftp]).filter((v): v is number => v !== null);
  const step = 20;
  const lo = Math.floor((Math.min(...values) - 10) / step) * step;
  const hi = Math.ceil((Math.max(...values) + 10) / step) * step;
  const n = points.length;
  // 3 % inset on both sides so the first and last dots are not clipped.
  const x = (i: number) => (n === 1 ? 500 : 30 + (i / (n - 1)) * 940);
  const y = (v: number) =>
    CP_CHART_H - PAD_BOTTOM - ((v - lo) / (hi - lo)) * (CP_CHART_H - PAD_TOP - PAD_BOTTOM);

  const line = (key: 'cp' | 'ftp', stepped: boolean) => {
    let d = '';
    let prev: number | null = null;
    points.forEach((p, i) => {
      const v = p[key];
      if (v === null) {
        prev = null;
        return;
      }
      if (prev === null) d += `M${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
      else if (stepped) d += `H${x(i).toFixed(1)}V${y(v).toFixed(1)}`;
      else d += `L${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
      prev = v;
    });
    return d;
  };

  const gridStep = Math.max(step, Math.ceil((hi - lo) / 4 / step) * step);
  const grid = [];
  for (let v = lo; v <= hi; v += gridStep) {
    grid.push({ y: y(v), top: (y(v) / CP_CHART_H) * 100, label: String(v) });
  }
  const every = Math.max(1, Math.ceil(n / 4));
  return {
    cpPath: line('cp', false),
    ftpPath: line('ftp', true),
    grid,
    dots: points
      .map((p, i) => ({ p, i }))
      .filter(({ p }) => p.cp !== null)
      .map(({ p, i }) => ({
        month: p.month,
        left: x(i) / 10,
        top: (y(p.cp!) / CP_CHART_H) * 100,
        title: `${monthLabel(p.month)} · CP ${p.cp} W · W′ ${p.wPrimeKj ?? '—'} kJ`,
      })),
    ticks: points
      .map((p, i) => ({ pct: x(i) / 10, month: p.month, i }))
      // Counted from the latest month so it always has a label and labels never crowd.
      .filter((t) => (n - 1 - t.i) % every === 0)
      .map(({ pct, month }, k, all) => ({
        pct,
        label: tickLabel(month, k === 0 || all[k - 1].month.slice(0, 4) !== month.slice(0, 4)),
      })),
  };
}

/** Change of CP between the first and the last month that have one. */
export function cpChange(points: CriticalPowerPoint[]): { watts: number; pct: number } | null {
  const withCp = points.filter((p) => p.cp !== null);
  if (withCp.length < 2) return null;
  const first = withCp[0].cp!;
  const last = withCp[withCp.length - 1].cp!;
  return { watts: last - first, pct: Math.round(((last - first) / first) * 1000) / 10 };
}

/** One row per work level, the bar width relative to the fresh best. */
export interface DurabilityBar {
  afterKj: number;
  best5min: number | null;
  best20min: number | null;
  drop5Pct: number | null;
  drop20Pct: number | null;
  width5: number;
  width20: number;
  rides: number;
}

export function durabilityBars(levels: DurabilityLevel[]): DurabilityBar[] {
  const fresh = levels.find((l) => l.afterKj === 0);
  const ref5 = fresh?.best5min ?? null;
  const ref20 = fresh?.best20min ?? null;
  const pct = (v: number | null, ref: number | null) =>
    v && ref ? Math.min(100, (v / ref) * 100) : 0;
  return levels.map((l) => ({
    afterKj: l.afterKj,
    best5min: l.best5min,
    best20min: l.best20min,
    drop5Pct: l.drop5Pct,
    drop20Pct: l.drop20Pct,
    width5: pct(l.best5min, ref5),
    width20: pct(l.best20min, ref20),
    rides: l.rides,
  }));
}

/** Loss of 5 and 20 min power at the highest work level where both are known. */
export function durabilityDrop(
  levels: DurabilityLevel[],
): { kj: number; five: string; twenty: string } | null {
  const worn = levels.filter((l) => l.afterKj > 0 && l.drop5Pct !== null && l.drop20Pct !== null);
  const last = worn.at(-1);
  return last
    ? {
        kj: last.afterKj,
        five: formatFixed(last.drop5Pct!, 1),
        twenty: formatFixed(last.drop20Pct!, 1),
      }
    : null;
}

/** Per month: best 5 min fresh and after each work level, with the drop in %. */
export interface DurabilityMonthRow {
  month: string;
  label: string;
  cells: { afterKj: number; watts: number | null; drop: number | null }[];
}

export function durabilityMonthRows(months: DurabilityMonth[]): DurabilityMonthRow[] {
  return months.map((m) => ({
    month: m.month,
    label: monthLabel(m.month),
    cells: DURABILITY_LEVELS.map((kj) => {
      const l = m.levels.find((x) => x.afterKj === kj);
      return { afterKj: kj, watts: l?.best5min ?? null, drop: l?.drop5Pct ?? null };
    }),
  }));
}
