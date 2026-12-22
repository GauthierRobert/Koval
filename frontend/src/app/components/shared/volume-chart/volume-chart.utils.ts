import { VolumeEntry } from '../../../services/analytics.service';
import { PmcDataPoint } from '../../../services/metrics.service';
import { isoWeekKey } from '../../../utils/date.utils';
import { formatFixed } from '../format/format.utils';

export type VolumeMetric = 'time' | 'tss' | 'distance';

/** Stacking order, bottom to top. */
export const SPORT_STACK = ['SWIMMING', 'CYCLING', 'RUNNING'] as const;
export type SportKey = (typeof SPORT_STACK)[number];

/** Theme tokens of each sport's colour (see `--sport-*` in `_tokens.scss`). */
export const SPORT_COLOR_VARS: Record<SportKey, string> = {
  SWIMMING: '--sport-swimming',
  CYCLING: '--sport-cycling',
  RUNNING: '--sport-running',
};

/** i18n keys of the short sport labels (legend + tooltip). */
export const SPORT_LABEL_KEYS: Record<SportKey, string> = {
  SWIMMING: 'VOLUME_CHART.SPORT_SWIM',
  CYCLING: 'VOLUME_CHART.SPORT_BIKE',
  RUNNING: 'VOLUME_CHART.SPORT_RUN',
};

export interface StackSegment {
  sport: SportKey;
  bottom: number;
  top: number;
  val: number;
}

export interface Point {
  x: number;
  y: number;
}

export function getSportValue(entry: VolumeEntry, sport: string, metric: VolumeMetric): number {
  switch (metric) {
    case 'tss':
      return entry.sportTss?.[sport] ?? 0;
    case 'time':
      return (entry.sportDurationSeconds?.[sport] ?? 0) / 3600;
    case 'distance':
      return (entry.sportDistanceMeters?.[sport] ?? 0) / 1000;
  }
}

export function getTotalValue(entry: VolumeEntry, metric: VolumeMetric): number {
  switch (metric) {
    case 'tss':
      return entry.totalTss;
    case 'time':
      return entry.totalDurationSeconds / 3600;
    case 'distance':
      return entry.totalDistanceMeters / 1000;
  }
}

export function formatAxisValue(val: number, metric: VolumeMetric): string {
  switch (metric) {
    case 'tss':
      return `${Math.round(val)}`;
    case 'time': {
      const h = Math.floor(val);
      const m = Math.round((val - h) * 60);
      return h > 0 ? `${h}h${m > 0 ? String(m).padStart(2, '0') : ''}` : `${m}m`;
    }
    case 'distance':
      return `${Math.round(val)}km`;
  }
}

export function formatTooltipValue(val: number, metric: VolumeMetric): string {
  switch (metric) {
    case 'tss':
      return `${Math.round(val)} TSS`;
    case 'time': {
      const h = Math.floor(val);
      const m = Math.round((val - h) * 60);
      return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
    }
    case 'distance':
      return `${formatFixed(val, 1)} km`;
  }
}

/** Axis label of a period key: the Monday of an ISO week (`2026-W12` → "Mar 16"), or the month. */
export function formatPeriodTick(period: string, locale: string): string {
  const week = period.match(/^(\d{4})-W(\d{1,2})$/);
  if (week) {
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(isoWeekMonday(Number(week[1]), Number(week[2])));
  }
  const month = period.match(/^(\d{4})-(\d{2})$/);
  if (month) {
    return new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' }).format(
      new Date(Date.UTC(Number(month[1]), Number(month[2]) - 1, 1)),
    );
  }
  return period;
}

/** Monday (UTC) of an ISO-8601 week. */
function isoWeekMonday(year: number, week: number): Date {
  // Jan 4th is always in ISO week 1.
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const monday = new Date(jan4);
  monday.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() || 7) - 1) + (week - 1) * 7);
  return monday;
}

/** Round up to a clean grid-friendly number just above val. */
export function niceMaxY(val: number, gridCount = 4): number {
  if (val <= 0) return 1;
  const raw = val * 1.15; // headroom
  const step = raw / gridCount;
  const orderStep = Math.pow(10, Math.floor(Math.log10(step)));
  const fracStep = step / orderStep;
  let niceStep: number;
  if (fracStep <= 1) niceStep = 1;
  else if (fracStep <= 1.5) niceStep = 1.5;
  else if (fracStep <= 2) niceStep = 2;
  else if (fracStep <= 2.5) niceStep = 2.5;
  else if (fracStep <= 5) niceStep = 5;
  else niceStep = 10;
  return niceStep * orderStep * gridCount;
}

export function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/** Path of a bar whose top corners only are rounded. */
export function topRoundedBarPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w / 2, h);
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
}

/** Monotone cubic (Fritsch–Carlson) through `pts`: a smooth line that never overshoots. */
export function traceMonotone(ctx: CanvasRenderingContext2D, pts: Point[]): void {
  const n = pts.length;
  if (n === 0) return;
  ctx.moveTo(pts[0].x, pts[0].y);
  if (n < 3) {
    for (let i = 1; i < n; i++) ctx.lineTo(pts[i].x, pts[i].y);
    return;
  }
  const dx: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const d = pts[i + 1].x - pts[i].x;
    dx.push(d);
    m.push(d === 0 ? 0 : (pts[i + 1].y - pts[i].y) / d);
  }
  const t: number[] = new Array(n);
  t[0] = m[0];
  t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      t[i] = 0;
      t[i + 1] = 0;
      continue;
    }
    const a = t[i] / m[i];
    const b = t[i + 1] / m[i];
    const s = a * a + b * b;
    if (s > 9) {
      const tau = 3 / Math.sqrt(s);
      t[i] = tau * a * m[i];
      t[i + 1] = tau * b * m[i];
    }
  }
  for (let i = 0; i < n - 1; i++) {
    ctx.bezierCurveTo(
      pts[i].x + dx[i] / 3,
      pts[i].y + (t[i] * dx[i]) / 3,
      pts[i + 1].x - dx[i] / 3,
      pts[i + 1].y - (t[i + 1] * dx[i]) / 3,
      pts[i + 1].x,
      pts[i + 1].y,
    );
  }
}

const EMPTY_ENTRY: Omit<VolumeEntry, 'period'> = {
  totalTss: 0,
  totalDurationSeconds: 0,
  totalDistanceMeters: 0,
  sportTss: {},
  sportDurationSeconds: {},
  sportDistanceMeters: {},
};

/** Returns the last 10 ISO weeks (current + 9 prior) with gaps filled. */
export function getLast10Weeks(data: VolumeEntry[] | null | undefined): VolumeEntry[] {
  const weeks: string[] = [];
  const now = new Date();
  for (let i = 9; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i * 7);
    weeks.push(isoWeekKey(d));
  }
  const dataMap = new Map<string, VolumeEntry>();
  for (const e of data ?? []) dataMap.set(e.period, e);
  return weeks.map((w) => dataMap.get(w) ?? { ...EMPTY_ENTRY, period: w });
}

/** Range drawn by the chart; both days are `YYYY-MM-DD`, inclusive. */
export interface VolumeSpan {
  from: string;
  to: string;
  groupBy: 'week' | 'month';
}

/** Key of the period containing `date`, as the backend writes it. */
export function periodKey(date: Date, groupBy: 'week' | 'month'): string {
  return groupBy === 'week'
    ? isoWeekKey(date)
    : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/** One entry per week or month of the span, empty ones included, so gaps in training show. */
export function fillPeriods(
  data: VolumeEntry[] | null | undefined,
  { from, to, groupBy }: VolumeSpan,
): VolumeEntry[] {
  const byPeriod = new Map((data ?? []).map((e) => [e.period, e]));
  const end = new Date(to + 'T12:00:00');
  const day = new Date(from + 'T12:00:00');
  if (groupBy === 'week') day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  else day.setDate(1);
  const out: VolumeEntry[] = [];
  while (day <= end) {
    const period = periodKey(day, groupBy);
    out.push(byPeriod.get(period) ?? { ...EMPTY_ENTRY, period });
    if (groupBy === 'week') day.setDate(day.getDate() + 7);
    else day.setMonth(day.getMonth() + 1);
  }
  return out;
}

export function buildStacks(entries: VolumeEntry[], metric: VolumeMetric): StackSegment[][] {
  return entries.map((e) => {
    let cum = 0;
    return SPORT_STACK.map((sport) => {
      const val = getSportValue(e, sport, metric);
      const bottom = cum;
      cum += val;
      return { sport, bottom, top: cum, val };
    });
  });
}

/**
 * Fitness (CTL) at the end of each of `periods` (ISO week keys): the last measured PMC point
 * of that week. Weeks without a point are `null`.
 */
export function weeklyFitness(pmc: PmcDataPoint[], periods: string[]): (number | null)[] {
  const lastByWeek = new Map<string, number>();
  for (const p of pmc) {
    if (p.predicted) continue;
    lastByWeek.set(isoWeekKey(new Date(p.date + 'T00:00:00')), p.ctl);
  }
  return periods.map((w) => lastByWeek.get(w) ?? null);
}
