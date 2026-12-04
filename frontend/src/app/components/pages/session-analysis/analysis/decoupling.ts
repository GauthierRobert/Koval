import { FitRecord } from '../../../../services/metrics.service';

/** One half of the session for the aerobic decoupling (Pa:HR / Pace:HR) comparison. */
export interface DecouplingHalf {
  /** Normalized power (W) for cycling, average speed (m/s) for running. */
  output: number;
  hr: number;
  /** Efficiency factor: output per heart beat. */
  ef: number;
}

/** Efficiency factor over a short chunk of the steady part, for the drift chart. */
export interface EfficiencyPoint {
  /** Chunk midpoint, elapsed seconds. */
  sec: number;
  /** Efficiency relative to the first half's, in % (100 = unchanged). */
  relPct: number;
}

export type DecouplingLevel = 'good' | 'moderate' | 'high';

export interface DecouplingAnalysis {
  usePower: boolean;
  first: DecouplingHalf;
  second: DecouplingHalf;
  /** Loss of efficiency from the first to the second half, in %. Negative = got more efficient. */
  pct: number;
  level: DecouplingLevel;
  /** Elapsed seconds dropped at the start as warm-up. */
  warmupSec: number;
  points: EfficiencyPoint[];
}

const MIN_STEADY_SEC = 20 * 60;
const WARMUP_FRACTION = 0.1;
const WARMUP_CAP_SEC = 10 * 60;
const CHUNK_SEC = 5 * 60;
const NP_WINDOW = 30;

export function decouplingLevel(pct: number): DecouplingLevel {
  if (pct < 5) return 'good';
  if (pct < 10) return 'moderate';
  return 'high';
}

/**
 * Aerobic decoupling: compares output per heartbeat between the two halves of the session,
 * warm-up excluded. Cycling uses normalized power (needs a power meter), running uses speed.
 * Null for swims, sessions without heart rate or with less than 20 minutes of steady data.
 */
export function computeDecouplingAnalysis(
  records: FitRecord[],
  sport: string,
): DecouplingAnalysis | null {
  if (sport !== 'CYCLING' && sport !== 'RUNNING') return null;
  const usePower = sport === 'CYCLING';
  if (usePower && !records.some((r) => r.power > 0)) return null;
  if (records.length < 2) return null;

  const t0 = records[0].timestamp;
  const total = records[records.length - 1].timestamp - t0;
  const warmupSec = Math.min(WARMUP_CAP_SEC, total * WARMUP_FRACTION);
  const steady = records.filter(
    (r) => r.timestamp - t0 >= warmupSec && r.heartRate > 0 && (usePower || r.speed > 0),
  );
  if (steady.length < 2) return null;
  const span = steady[steady.length - 1].timestamp - steady[0].timestamp;
  if (span < MIN_STEADY_SEC) return null;

  const mid = steady[0].timestamp + span / 2;
  const splitAt = steady.findIndex((r) => r.timestamp >= mid);
  const first = half(steady.slice(0, splitAt), usePower);
  const second = half(steady.slice(splitAt), usePower);
  if (!first || !second || first.ef <= 0) return null;

  const pct = ((first.ef - second.ef) / first.ef) * 100;
  const points: EfficiencyPoint[] = [];
  for (
    let start = steady[0].timestamp;
    start < steady[steady.length - 1].timestamp;
    start += CHUNK_SEC
  ) {
    const chunk = steady.filter((r) => r.timestamp >= start && r.timestamp < start + CHUNK_SEC);
    if (chunk.length < CHUNK_SEC / 4) continue;
    const c = half(chunk, usePower, false);
    if (c) points.push({ sec: start - t0 + CHUNK_SEC / 2, relPct: (c.ef / first.ef) * 100 });
  }

  return {
    usePower,
    first,
    second,
    pct: Math.round(pct * 10) / 10,
    level: decouplingLevel(pct),
    warmupSec: Math.round(warmupSec),
    points,
  };
}

function half(slice: FitRecord[], usePower: boolean, normalized = true): DecouplingHalf | null {
  if (!slice.length) return null;
  let hr = 0;
  let speed = 0;
  for (const r of slice) {
    hr += r.heartRate;
    speed += r.speed;
  }
  hr /= slice.length;
  const output = usePower
    ? normalized
      ? normalizedPower(slice.map((r) => r.power))
      : slice.reduce((a, r) => a + r.power, 0) / slice.length
    : speed / slice.length;
  if (hr <= 0 || output <= 0) return null;
  return { output, hr, ef: output / hr };
}

/** Coggan normalized power: 30 s rolling mean, 4th-power mean, 4th root. */
export function normalizedPower(watts: number[]): number {
  if (!watts.length) return 0;
  if (watts.length < NP_WINDOW) {
    return Math.pow(watts.reduce((a, w) => a + w ** 4, 0) / watts.length, 0.25);
  }
  let sum = 0;
  for (let i = 0; i < NP_WINDOW; i++) sum += watts[i];
  let acc = (sum / NP_WINDOW) ** 4;
  for (let i = NP_WINDOW; i < watts.length; i++) {
    sum += watts[i] - watts[i - NP_WINDOW];
    acc += (sum / NP_WINDOW) ** 4;
  }
  return Math.pow(acc / (watts.length - NP_WINDOW + 1), 0.25);
}
