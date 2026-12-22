import { PowerRecord } from '../../../../services/analytics.service';
import { formatEffortDuration } from '../../../../utils/effort-duration.util';

export interface RecordRow {
  duration: number;
  label: string;
  best: PowerRecord;
  period: PowerRecord | null;
  /** Period best ÷ all-time best, 0–1. */
  ratio: number | null;
  /** The all-time best was set inside the selected period. */
  isNew: boolean;
}

/** One row per duration with an all-time best, paired with the period's best for that duration. */
export function recordRows(allTime: PowerRecord[], period: PowerRecord[]): RecordRow[] {
  const byDuration = new Map(period.map((r) => [r.durationSeconds, r]));
  return allTime.map((best) => {
    const p = byDuration.get(best.durationSeconds) ?? null;
    return {
      duration: best.durationSeconds,
      label: formatEffortDuration(best.durationSeconds),
      best,
      period: p,
      ratio: p ? Math.min(1, p.watts / best.watts) : null,
      isNew: !!p && p.sessionId === best.sessionId && p.watts >= best.watts,
    };
  });
}

const watts = (records: PowerRecord[], duration: number) =>
  records.find((r) => r.durationSeconds === duration)?.watts ?? null;

/**
 * Critical power and W′ fitted from the best 5, 10 and 20 minute efforts: work done is linear in
 * time (W = CP·t + W′), so a least-squares line through (t, P·t) gives CP as slope, W′ as intercept.
 */
export function fitCriticalPower(records: PowerRecord[]): { cp: number; wPrimeKj: number } | null {
  const pts = [300, 600, 1200]
    .map((t) => ({ t, p: watts(records, t) }))
    .filter((x): x is { t: number; p: number } => x.p != null && x.p > 0);
  if (pts.length < 2) return null;
  const mt = pts.reduce((s, x) => s + x.t, 0) / pts.length;
  const mw = pts.reduce((s, x) => s + x.p * x.t, 0) / pts.length;
  const sxy = pts.reduce((s, x) => s + (x.t - mt) * (x.p * x.t - mw), 0);
  const sxx = pts.reduce((s, x) => s + (x.t - mt) ** 2, 0);
  const cp = sxy / sxx;
  const wPrime = mw - cp * mt;
  if (cp <= 0 || wPrime <= 0) return null;
  return { cp: Math.round(cp), wPrimeKj: Math.round(wPrime / 100) / 10 };
}

export type FriLevel = 'excellent' | 'good' | 'moderate' | 'developing';

/**
 * Fatigue resistance: best 60 min ÷ best 5 min. Like the backend, a flat curve (5 min less than
 * 20 % above 60 min, i.e. no maximal efforts on record) gives no reading.
 */
export function fatigueResistance(
  records: PowerRecord[],
): { ratio: number; level: FriLevel } | null {
  const p5 = watts(records, 300);
  const p60 = watts(records, 3600);
  if (!p5 || !p60 || p5 / p60 < 1.2) return null;
  const ratio = Math.round((p60 / p5) * 100) / 100;
  const level: FriLevel =
    ratio >= 0.8 ? 'excellent' : ratio >= 0.75 ? 'good' : ratio >= 0.7 ? 'moderate' : 'developing';
  return { ratio, level };
}

/** FTP implied by a 20 minute best (95 % of it). */
export function ftpFromTwentyMinutes(
  records: PowerRecord[],
): { ftp: number; record: PowerRecord } | null {
  const record = records.find((r) => r.durationSeconds === 1200);
  return record ? { ftp: Math.round(record.watts * 0.95), record } : null;
}

/** Suggest a new FTP only when the estimate beats the saved one by at least 3 %. */
export function shouldSuggestFtp(estimate: number, current: number | undefined | null): boolean {
  return !current || estimate >= current * 1.03;
}
