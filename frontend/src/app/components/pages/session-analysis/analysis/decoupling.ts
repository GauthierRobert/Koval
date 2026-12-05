import { FitRecord } from '../../../../services/metrics.service';
import { cooldownStart, MovingStream, movingStream } from './decoupling-stream';

/** One half of the steady part for the aerobic decoupling (Pw:HR / Pa:HR) comparison. */
export interface DecouplingHalf {
  /** Normalized power (W) for rides, mean grade-adjusted speed (m/s) for runs. */
  output: number;
  /** Mean heart rate (bpm). */
  hr: number;
  /** Efficiency factor: output per heartbeat (W/bpm, or m/s per bpm). */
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
  /** Average power (W) for rides, grade-adjusted speed (m/s) for runs. */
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
  /** Elapsed second where the steady part starts (end of the warm-up). */
  warmupSec: number;
  /** Elapsed second where the cool-down starts, null when the session ended at pace. */
  cooldownSec: number | null;
  /** Elapsed second where the second half starts. */
  splitSec: number;
  /** Elapsed second of the last steady sample. */
  endSec: number;
  /** Elapsed second of the last record (the chart's full width). */
  sessionSec: number;
  /** Moving seconds counted: warm-up, cool-down, stops and missing heart rate left out. */
  steadySec: number;
  /** Moving seconds left out at each end. */
  warmupDropSec: number;
  cooldownDropSec: number;
  /** Runs: speed was adjusted for the slope. */
  gradeAdjusted: boolean;
  /**
   * How uneven the effort was: variability index (NP / average power) for rides, variation of
   * the 1-minute speeds for runs. Above the limit the decoupling mostly reflects the intervals.
   */
  variability: number;
  variable: boolean;
  /** First-half averages the drift points are relative to: W or m/s, and bpm. */
  baseOutput: number;
  baseHr: number;
  points: DriftPoint[];
  /** Runs only: the altitude profile when the file has one, else empty. */
  terrain: TerrainPoint[];
  /** Runs only: climbing per km, when the file has altitude. */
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
/** Rides above this variability index are interval sessions, not steady ones. */
const MAX_STEADY_VI = 1.1;
/** Runs whose 1-minute speeds vary more than this are not steady (same as the aerobic trend). */
const MAX_STEADY_CV = 0.12;
/** Terrain profile resolution (points over the whole session). */
const TERRAIN_POINTS = 240;
/** Altimeter noise ignored when adding up the climbing, m. */
const CLIMB_HYSTERESIS_M = 3;
/**
 * Above this the run counts as hilly. Speed is grade-adjusted, but the adjustment is an
 * estimate, so the panel says so. Same threshold as the aerobic trend (AerobicTrendCalculator).
 */
export const HILLY_CLIMB_PER_KM = 15;

export function decouplingLevel(pct: number): DecouplingLevel {
  if (pct < 5) return 'good';
  if (pct < 10) return 'moderate';
  return 'high';
}

/**
 * Aerobic decoupling (Friel's Pw:HR / Pa:HR): does the same heart rate buy less output as the
 * session goes on?
 *
 * 1. One sample per second of moving time: stops and watch pauses left out, heart-rate spikes
 *    smoothed, runs' speed adjusted for the slope (Minetti).
 * 2. The warm-up (10 % of moving time, at most 10 min) and the cool-down (the easy tail, at most
 *    10 min) are dropped; seconds without heart rate too.
 * 3. The rest is cut into two halves of equal moving time; the efficiency of each (normalized
 *    power or grade-adjusted speed per heartbeat) is compared.
 *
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

  const s = movingStream(records, usePower);
  const n = s.sec.length;
  const warmEnd = Math.floor(Math.min(WARMUP_CAP_SEC, n * WARMUP_FRACTION));
  const coolStart = cooldownStart(s.output, warmEnd, n);
  const steady: number[] = [];
  for (let i = warmEnd; i < coolStart; i++) if (s.hr[i] > 0) steady.push(i);
  if (steady.length < MIN_STEADY_SEC) return null;

  const mid = Math.floor(steady.length / 2);
  const first = half(s, steady.slice(0, mid), usePower);
  const second = half(s, steady.slice(mid), usePower);
  if (!first || !second) return null;

  const pct = ((first.ef - second.ef) / first.ef) * 100;
  const firstIdx = steady.slice(0, mid);
  const baseOutput = mean(firstIdx.map((i) => s.output[i]));
  const variability = usePower ? variabilityIndex(s, steady) : speedVariation(s, steady);
  const sessionSec = records[records.length - 1].timestamp - records[0].timestamp;

  return {
    usePower,
    first,
    second,
    pct: Math.round(pct * 10) / 10,
    level: decouplingLevel(pct),
    warmupSec: s.sec[steady[0]],
    cooldownSec: coolStart < n ? s.sec[coolStart] : null,
    splitSec: s.sec[steady[mid]],
    endSec: s.sec[steady[steady.length - 1]],
    sessionSec,
    steadySec: steady.length,
    warmupDropSec: warmEnd,
    cooldownDropSec: n - coolStart,
    gradeAdjusted: s.gradeAdjusted,
    variability: Math.round(variability * 1000) / 1000,
    variable: variability > (usePower ? MAX_STEADY_VI : MAX_STEADY_CV),
    baseOutput,
    baseHr: first.hr,
    points: baseOutput > 0 ? driftPoints(s, steady, baseOutput, first.hr) : [],
    terrain: usePower ? [] : terrainProfile(records, records[0].timestamp),
    climbPerKm: usePower ? null : climbPerKm(records),
  };
}

function half(s: MovingStream, idx: number[], usePower: boolean): DecouplingHalf | null {
  if (!idx.length) return null;
  const hr = mean(idx.map((i) => s.hr[i]));
  const outputs = idx.map((i) => s.output[i]);
  const output = usePower ? normalizedPower(outputs) : mean(outputs);
  if (hr <= 0 || output <= 0) return null;
  return { output, hr, ef: output / hr };
}

function mean(v: number[]): number {
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
}

/** NP / average power of the steady part. */
function variabilityIndex(s: MovingStream, idx: number[]): number {
  const watts = idx.map((i) => s.output[i]);
  const avg = mean(watts);
  return avg > 0 ? normalizedPower(watts) / avg : 0;
}

/** Coefficient of variation of the 1-minute mean speeds of the steady part. */
function speedVariation(s: MovingStream, idx: number[]): number {
  const minutes: number[] = [];
  for (let k = 0; k + 60 <= idx.length; k += 60) {
    minutes.push(mean(idx.slice(k, k + 60).map((i) => s.output[i])));
  }
  const m = mean(minutes);
  if (minutes.length < 3 || m <= 0) return 0;
  return Math.sqrt(mean(minutes.map((v) => (v - m) ** 2))) / m;
}

/** Chunk averages over the steady part, lightly smoothed. */
function driftPoints(
  s: MovingStream,
  steady: number[],
  baseOutput: number,
  baseHr: number,
): DriftPoint[] {
  const chunk = Math.min(
    MAX_CHUNK_SEC,
    Math.max(MIN_CHUNK_SEC, Math.round(steady.length / DRIFT_POINTS / 30) * 30),
  );
  const raw: { sec: number; output: number; hr: number }[] = [];
  for (let k = 0; k < steady.length; k += chunk) {
    const idx = steady.slice(k, k + chunk);
    if (idx.length < chunk / 4) continue;
    raw.push({
      sec: (s.sec[idx[0]] + s.sec[idx[idx.length - 1]]) / 2,
      output: mean(idx.map((i) => s.output[i])),
      hr: mean(idx.map((i) => s.hr[i])),
    });
  }
  // Centred 3-chunk average: intervals and the heart rate's lag behind them stop hiding the trend.
  return raw.map((p, i) => {
    const near = raw.slice(Math.max(0, i - 1), i + 2);
    const out = mean(near.map((q) => q.output));
    const hr = mean(near.map((q) => q.hr));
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
