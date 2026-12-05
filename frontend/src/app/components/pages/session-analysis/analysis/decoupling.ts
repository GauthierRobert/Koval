import { FitRecord } from '../../../../services/metrics.service';

/** One half of the session for the aerobic decoupling (Pa:HR / Pace:HR) comparison. */
export interface DecouplingHalf {
  /** Normalized power (W) for cycling, average speed (m/s) for running. */
  output: number;
  hr: number;
  /** Efficiency factor: output per heart beat. */
  ef: number;
}

/**
 * Output and heart rate around a short chunk of the steady part, for the drift chart. Both are
 * also given relative to their first-half average, so they start together at 100 % and a heart
 * rate rising above the output line is the drift itself.
 */
export interface DriftPoint {
  /** Chunk midpoint, elapsed seconds. */
  sec: number;
  /** Average power (W) for cycling, average speed (m/s) for running. */
  output: number;
  /** Average heart rate (bpm). */
  hr: number;
  /** Output relative to the first half's average, in % (100 = unchanged). */
  outputPct: number;
  /** Heart rate relative to the first half's average, in % (100 = unchanged). */
  hrPct: number;
}

/** Altitude at one moment, for the terrain drawn behind the drift chart. */
export interface TerrainPoint {
  /** Elapsed seconds. */
  sec: number;
  /** Altitude, m. */
  alt: number;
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
  /** Elapsed second where the second half starts. */
  splitSec: number;
  /** Elapsed second of the last steady record. */
  endSec: number;
  /** First-half averages the drift points are relative to: W or m/s, and bpm. */
  baseOutput: number;
  baseHr: number;
  points: DriftPoint[];
  /** Running only: the altitude profile when the file has one, else empty. */
  terrain: TerrainPoint[];
  /** Running only: climbing per km of the steady part, when the file has altitude. */
  climbPerKm: number | null;
}

const MIN_STEADY_SEC = 20 * 60;
const WARMUP_FRACTION = 0.1;
const WARMUP_CAP_SEC = 10 * 60;
/** Drift-chart chunks: about this many over the steady part, 2 to 5 minutes each. */
const DRIFT_POINTS = 24;
const MIN_CHUNK_SEC = 2 * 60;
const MAX_CHUNK_SEC = 5 * 60;
const NP_WINDOW = 30;
/** Terrain profile resolution (points over the whole session). */
const TERRAIN_POINTS = 240;
/** Altimeter noise ignored when adding up the climbing, m. */
const CLIMB_HYSTERESIS_M = 3;
/**
 * Above this the run counts as hilly: speed is not grade-adjusted, so the pace follows the
 * slopes. Same threshold the aerobic trend uses to leave runs out (AerobicTrendCalculator).
 */
export const HILLY_CLIMB_PER_KM = 15;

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
  const firstHalf = steady.slice(0, splitAt);
  const first = half(firstHalf, usePower);
  const second = half(steady.slice(splitAt), usePower);
  if (!first || !second || first.ef <= 0) return null;

  const pct = ((first.ef - second.ef) / first.ef) * 100;
  const output = (r: FitRecord) => (usePower ? r.power : r.speed);
  const baseOutput = firstHalf.reduce((a, r) => a + output(r), 0) / firstHalf.length;
  const points = driftPoints(steady, t0, span, output, baseOutput, first.hr);

  return {
    usePower,
    first,
    second,
    pct: Math.round(pct * 10) / 10,
    level: decouplingLevel(pct),
    warmupSec: Math.round(warmupSec),
    splitSec: mid - t0,
    endSec: steady[steady.length - 1].timestamp - t0,
    baseOutput,
    baseHr: first.hr,
    points,
    terrain: usePower ? [] : terrainProfile(records, t0),
    climbPerKm: usePower ? null : climbPerKm(steady),
  };
}

/**
 * Averages over consecutive chunks of the steady part, lightly smoothed; sparse chunks (pauses)
 * are skipped.
 */
function driftPoints(
  steady: FitRecord[],
  t0: number,
  span: number,
  output: (r: FitRecord) => number,
  baseOutput: number,
  baseHr: number,
): DriftPoint[] {
  const chunk = Math.min(
    MAX_CHUNK_SEC,
    Math.max(MIN_CHUNK_SEC, Math.round(span / DRIFT_POINTS / 30) * 30),
  );
  const raw: { sec: number; output: number; hr: number }[] = [];
  let start = steady[0].timestamp;
  let sumOut = 0;
  let sumHr = 0;
  let n = 0;
  let from = 0;
  let to = 0;
  const flush = () => {
    if (n >= chunk / 4) raw.push({ sec: (from + to) / 2 - t0, output: sumOut / n, hr: sumHr / n });
    sumOut = sumHr = n = 0;
  };
  for (const r of steady) {
    if (r.timestamp >= start + chunk) {
      flush();
      start += Math.floor((r.timestamp - start) / chunk) * chunk;
    }
    if (!n) from = r.timestamp;
    to = r.timestamp;
    sumOut += output(r);
    sumHr += r.heartRate;
    n++;
  }
  flush();
  if (baseOutput <= 0 || baseHr <= 0) return [];

  // Centred 3-chunk average: intervals and the heart rate's lag behind them stop hiding the trend.
  return raw.map((p, i) => {
    const near = raw.slice(Math.max(0, i - 1), i + 2);
    const out = near.reduce((a, q) => a + q.output, 0) / near.length;
    const hr = near.reduce((a, q) => a + q.hr, 0) / near.length;
    return {
      sec: p.sec,
      output: out,
      hr,
      outputPct: (out / baseOutput) * 100,
      hrPct: (hr / baseHr) * 100,
    };
  });
}

/** Altitude downsampled to about TERRAIN_POINTS points; empty without altitude data. */
export function terrainProfile(records: FitRecord[], t0: number): TerrainPoint[] {
  const withAlt = records.filter((r) => r.elevation != null && Number.isFinite(r.elevation));
  if (withAlt.length < 2) return [];
  const step = Math.max(1, Math.floor(withAlt.length / TERRAIN_POINTS));
  const out: TerrainPoint[] = [];
  for (let i = 0; i < withAlt.length; i += step) {
    // Mean over the step, so a single altimeter spike does not draw a needle.
    const slice = withAlt.slice(i, i + step);
    const alt = slice.reduce((a, r) => a + (r.elevation as number), 0) / slice.length;
    out.push({ sec: slice[Math.floor(slice.length / 2)].timestamp - t0, alt });
  }
  return out;
}

/** Ascent per km with a small hysteresis so altimeter noise does not add up; null if unknown. */
export function climbPerKm(records: FitRecord[]): number | null {
  const withAlt = records.filter((r) => r.elevation != null && Number.isFinite(r.elevation));
  if (withAlt.length < 2) return null;
  const km = (withAlt[withAlt.length - 1].distance - withAlt[0].distance) / 1000;
  if (km < 1) return null;
  let ref = withAlt[0].elevation as number;
  let gain = 0;
  for (const r of withAlt) {
    const alt = r.elevation as number;
    if (alt - ref >= CLIMB_HYSTERESIS_M) {
      gain += alt - ref;
      ref = alt;
    } else if (ref - alt >= CLIMB_HYSTERESIS_M) {
      ref = alt;
    }
  }
  return Math.round((gain / km) * 10) / 10;
}

function half(slice: FitRecord[], usePower: boolean): DecouplingHalf | null {
  if (!slice.length) return null;
  let hr = 0;
  let speed = 0;
  for (const r of slice) {
    hr += r.heartRate;
    speed += r.speed;
  }
  hr /= slice.length;
  const output = usePower ? normalizedPower(slice.map((r) => r.power)) : speed / slice.length;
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
