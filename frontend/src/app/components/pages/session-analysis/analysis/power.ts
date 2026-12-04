import { FitRecord } from '../../../../services/metrics.service';

// ── W′ balance ─────────────────────────────────────────────────────────

export const DEFAULT_WPRIME_J = 20000;

export interface WPrimeBalance {
  /** Elapsed seconds per sample. */
  t: Float64Array;
  /** Remaining W′ in joules per sample. */
  balance: Float32Array;
  cp: number;
  wPrime: number;
  cpSource: 'cp' | 'ftp';
  wPrimeSource: 'user' | 'default';
  minJ: number;
  minPct: number;
  minAtSec: number;
  /** Separate dips below half of W′ (each one is a "match" burned). */
  matches: number;
  /** Seconds spent above CP. */
  secondsAboveCp: number;
}

/**
 * W′ balance with the differential model (Froncioni, Skiba & Clarke): above CP the reserve drains
 * by the excess work, below CP it refills exponentially at a rate set by the gap to CP.
 * CP falls back to FTP and W′ to 20 kJ when the athlete has not measured them.
 */
export function computeWPrimeBalance(
  records: FitRecord[],
  cpIn: number | null,
  ftp: number | null,
  wPrimeIn: number | null,
): WPrimeBalance | null {
  const cp = cpIn && cpIn > 0 ? cpIn : ftp && ftp > 0 ? ftp : null;
  if (!cp || records.length < 60 || !records.some((r) => r.power > 0)) return null;
  const wPrime = wPrimeIn && wPrimeIn > 0 ? wPrimeIn : DEFAULT_WPRIME_J;

  const n = records.length;
  const t = new Float64Array(n);
  const balance = new Float32Array(n);
  const t0 = records[0].timestamp;
  let w = wPrime;
  let minJ = wPrime;
  let minAt = 0;
  let matches = 0;
  let inMatch = false;
  let aboveCp = 0;
  for (let i = 0; i < n; i++) {
    t[i] = records[i].timestamp - t0;
    const dt =
      i === 0 ? 1 : Math.min(5, Math.max(0, records[i].timestamp - records[i - 1].timestamp));
    const p = records[i].power;
    if (p > cp) {
      w -= (p - cp) * dt;
      aboveCp += dt;
    } else {
      w += (wPrime - w) * (1 - Math.exp(-((cp - p) * dt) / wPrime));
    }
    w = Math.max(-wPrime, Math.min(wPrime, w));
    balance[i] = w;
    if (w < minJ) {
      minJ = w;
      minAt = t[i];
    }
    if (!inMatch && w < wPrime * 0.5) {
      inMatch = true;
      matches++;
    } else if (inMatch && w > wPrime * 0.75) {
      inMatch = false;
    }
  }
  return {
    t,
    balance,
    cp,
    wPrime,
    cpSource: cpIn && cpIn > 0 ? 'cp' : 'ftp',
    wPrimeSource: wPrimeIn && wPrimeIn > 0 ? 'user' : 'default',
    minJ: Math.round(minJ),
    minPct: Math.round((Math.max(0, minJ) / wPrime) * 100),
    minAtSec: minAt,
    matches,
    secondsAboveCp: Math.round(aboveCp),
  };
}

// ── Pedalling quadrants (force vs velocity) ────────────────────────────

const CRANK_M = 0.1725;
export const QUADRANT_REF_RPM = 90;

export interface QuadrantAnalysis {
  /** Circumferential pedal velocity at the reference cadence, m/s (x threshold). */
  cpvRef: number;
  /** Average effective pedal force at FTP and the reference cadence, N (y threshold). */
  aepfRef: number;
  /** Share of pedalling time per quadrant: [I high force·fast, II high force·slow, III low·slow, IV low·fast]. */
  pct: [number, number, number, number];
  /** Downsampled scatter points [cpv, aepf]. */
  points: Float32Array;
  maxCpv: number;
  maxAepf: number;
  pedallingSec: number;
}

const MAX_POINTS = 3000;

/**
 * Quadrant analysis (Gardner et al.): each pedalling second plotted as pedal velocity against
 * average effective pedal force, split at FTP-at-90-rpm. Shows whether the ride asked for
 * force, speed, both or neither.
 */
export function computeQuadrants(
  records: FitRecord[],
  ftp: number | null,
): QuadrantAnalysis | null {
  if (!ftp || ftp <= 0) return null;
  const cpvRef = (CRANK_M * QUADRANT_REF_RPM * 2 * Math.PI) / 60;
  const aepfRef = ftp / cpvRef;
  const valid: [number, number][] = [];
  for (const r of records) {
    if (r.power <= 0 || r.cadence < 20) continue;
    const cpv = (CRANK_M * r.cadence * 2 * Math.PI) / 60;
    valid.push([cpv, r.power / cpv]);
  }
  if (valid.length < 60) return null;

  const counts = [0, 0, 0, 0];
  let maxCpv = cpvRef * 1.4;
  let maxAepf = aepfRef * 2;
  for (const [cpv, aepf] of valid) {
    const fast = cpv >= cpvRef;
    const strong = aepf >= aepfRef;
    counts[strong ? (fast ? 0 : 1) : fast ? 3 : 2]++;
    maxCpv = Math.max(maxCpv, cpv);
    maxAepf = Math.max(maxAepf, aepf);
  }
  const stride = Math.max(1, Math.ceil(valid.length / MAX_POINTS));
  const points = new Float32Array(Math.ceil(valid.length / stride) * 2);
  let k = 0;
  for (let i = 0; i < valid.length; i += stride) {
    points[k++] = valid[i][0];
    points[k++] = valid[i][1];
  }
  const total = valid.length;
  const pct = counts.map((c) => Math.round((c / total) * 100)) as QuadrantAnalysis['pct'];
  return {
    cpvRef,
    aepfRef,
    pct,
    points: points.subarray(0, k),
    // Cap the axes so a single sprint does not squash the cloud.
    maxCpv: Math.min(maxCpv, cpvRef * 1.8),
    maxAepf: Math.min(maxAepf, aepfRef * 4),
    pedallingSec: total,
  };
}

// ── Cadence distribution ───────────────────────────────────────────────

export interface CadenceBin {
  from: number;
  to: number;
  seconds: number;
  pct: number;
}

export interface CadenceDistribution {
  unit: 'rpm' | 'spm';
  bins: CadenceBin[];
  avg: number;
  /** Bin holding the most time. */
  peak: CadenceBin;
  /** Share of moving time without pedalling (cycling) — freewheeling, stops. */
  coastingPct: number;
}

/**
 * Time per cadence band: 5 rpm bands for cycling, 4 spm bands for running (strides counted
 * both feet). Coasting seconds are left out of the bands and reported separately.
 */
export function computeCadenceDistribution(
  records: FitRecord[],
  sport: string,
): CadenceDistribution | null {
  if (sport !== 'CYCLING' && sport !== 'RUNNING') return null;
  const running = sport === 'RUNNING';
  const width = running ? 4 : 5;
  const values: number[] = [];
  let zeros = 0;
  for (const r of records) {
    if (r.cadence > 0) values.push(running ? r.cadence * 2 : r.cadence);
    else zeros++;
  }
  if (values.length < 120) return null;
  values.sort((a, b) => a - b);
  // Bands cover the 1st–99th percentile so stray spikes do not stretch the chart.
  const lo = Math.floor(values[Math.floor(values.length * 0.01)] / width) * width;
  const hi = Math.ceil(values[Math.floor(values.length * 0.99)] / width) * width + width;
  const bins: CadenceBin[] = [];
  for (let from = lo; from < hi; from += width)
    bins.push({ from, to: from + width, seconds: 0, pct: 0 });
  let sum = 0;
  for (const v of values) {
    sum += v;
    const idx = Math.min(bins.length - 1, Math.max(0, Math.floor((v - lo) / width)));
    bins[idx].seconds++;
  }
  let peak = bins[0];
  for (const b of bins) {
    b.pct = (b.seconds / values.length) * 100;
    if (b.seconds > peak.seconds) peak = b;
  }
  return {
    unit: running ? 'spm' : 'rpm',
    bins,
    avg: Math.round(sum / values.length),
    peak,
    coastingPct: Math.round((zeros / records.length) * 100),
  };
}

// ── Mean-maximal power curve ───────────────────────────────────────────

export interface MmpPoint {
  sec: number;
  watts: number;
  startIdx: number;
  endIdx: number;
}

const MMP_DURATIONS = [
  1, 2, 3, 5, 8, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 300, 420, 600, 900, 1200, 1800, 2400,
  3600, 5400, 7200, 10800, 14400, 21600,
];
const MAX_GAP_S = 5;

/**
 * Best average power for each duration (1 s … 6 h) with where it happened, so a point on the
 * curve can be shown on the timeline. Sliding window over time (not samples) with a prefix sum
 * of energy: irregular sampling and short dropouts are handled, long gaps are capped.
 */
export function computePowerCurve(records: FitRecord[]): MmpPoint[] {
  const n = records.length;
  if (n < 2 || !records.some((r) => r.power > 0)) return [];
  const energy = new Float64Array(n);
  for (let k = 1; k < n; k++) {
    const dt = Math.min(MAX_GAP_S, Math.max(0, records[k].timestamp - records[k - 1].timestamp));
    energy[k] = energy[k - 1] + records[k - 1].power * dt;
  }
  const total = records[n - 1].timestamp - records[0].timestamp;
  const out: MmpPoint[] = [];
  for (const sec of MMP_DURATIONS) {
    if (sec > total) break;
    let best = -1;
    let bi = 0;
    let bj = 0;
    let i = 0;
    for (let j = 1; j < n; j++) {
      while (i + 1 < j && records[j].timestamp - records[i + 1].timestamp >= sec) i++;
      const span = records[j].timestamp - records[i].timestamp;
      if (span < sec) continue;
      const avg = (energy[j] - energy[i]) / span;
      if (avg > best) {
        best = avg;
        bi = i;
        bj = j;
      }
    }
    if (best > 0) out.push({ sec, watts: Math.round(best), startIdx: bi, endIdx: bj });
  }
  // A longer window can never beat a shorter one: smooth out sampling artefacts.
  for (let k = 1; k < out.length; k++) out[k].watts = Math.min(out[k].watts, out[k - 1].watts);
  return out;
}
