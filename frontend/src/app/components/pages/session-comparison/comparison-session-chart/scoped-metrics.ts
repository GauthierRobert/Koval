import { FitRecord } from '../../../../services/metrics.service';
import { ComparisonSessionEntry } from '../../../../services/session-comparison.service';

/** Averages of one session over the visible scope (brush selection and/or zone filter). */
export interface ScopedMetrics {
  durationSec: number;
  avgPower: number;
  normalizedPower: number;
  avgHR: number;
  avgCadence: number;
  /** m/s */
  avgSpeed: number;
  scope: 'full' | 'selection' | 'zone' | 'zone-selection';
}

export function fullSessionMetrics(s: ComparisonSessionEntry): ScopedMetrics {
  return {
    durationSec: s.totalDurationSeconds,
    avgPower: s.avgPower ?? 0,
    normalizedPower: s.normalizedPower ?? 0,
    avgHR: s.avgHR ?? 0,
    avgCadence: s.avgCadence ?? 0,
    avgSpeed: s.avgSpeed ?? 0,
    scope: 'full',
  };
}

/** 30 s rolling average, fourth-power mean — the usual NP; 0 below 30 samples. */
export function normalizedPower(powers: number[]): number {
  const win = 30;
  if (powers.length < win) return 0;
  let sum = 0;
  let acc = 0;
  let n = 0;
  for (let i = 0; i < powers.length; i++) {
    sum += powers[i];
    if (i >= win) sum -= powers[i - win];
    if (i >= win - 1) {
      acc += Math.pow(sum / win, 4);
      n++;
    }
  }
  return Math.pow(acc / n, 0.25);
}

/**
 * Time-weighted averages over records[lo..hi], keeping only records `keep` accepts. Gaps longer
 * than 30 s (pauses already stripped) count as 30 s so one dropout cannot dominate.
 */
export function computeScopedMetrics(
  session: ComparisonSessionEntry,
  records: FitRecord[],
  selection: { startIdx: number; endIdx: number } | null,
  keep: ((r: FitRecord) => boolean) | null,
): ScopedMetrics {
  const full = fullSessionMetrics(session);
  if (!records.length || (!keep && !selection)) return full;
  const scope: ScopedMetrics['scope'] =
    selection && keep ? 'zone-selection' : selection ? 'selection' : 'zone';

  const lo = selection ? Math.max(0, selection.startIdx) : 0;
  const hi = selection ? Math.min(records.length - 1, selection.endIdx) : records.length - 1;
  const acc = { dur: 0, p: 0, pN: 0, hr: 0, hrN: 0, cad: 0, cadN: 0, sp: 0, spN: 0 };
  const powers: number[] = [];

  for (let i = lo; i <= hi; i++) {
    const r = records[i];
    if (keep && !keep(r)) continue;
    const dt = i + 1 < records.length ? Math.min(records[i + 1].timestamp - r.timestamp, 30) : 1;
    if (dt <= 0) continue;
    acc.dur += dt;
    if (r.power > 0) {
      acc.p += r.power * dt;
      acc.pN += dt;
      powers.push(r.power);
    }
    if (r.heartRate > 0) {
      acc.hr += r.heartRate * dt;
      acc.hrN += dt;
    }
    if (r.cadence > 0) {
      acc.cad += r.cadence * dt;
      acc.cadN += dt;
    }
    if (r.speed > 0) {
      acc.sp += r.speed * dt;
      acc.spN += dt;
    }
  }

  if (acc.dur <= 0) {
    return {
      ...full,
      durationSec: 0,
      avgPower: 0,
      normalizedPower: 0,
      avgHR: 0,
      avgCadence: 0,
      avgSpeed: 0,
      scope,
    };
  }
  return {
    durationSec: acc.dur,
    avgPower: acc.pN ? acc.p / acc.pN : 0,
    normalizedPower: normalizedPower(powers),
    avgHR: acc.hrN ? acc.hr / acc.hrN : 0,
    avgCadence: acc.cadN ? acc.cad / acc.cadN : 0,
    avgSpeed: acc.spN ? acc.sp / acc.spN : 0,
    scope,
  };
}
