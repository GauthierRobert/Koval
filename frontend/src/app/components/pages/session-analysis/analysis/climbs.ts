import { FitRecord } from '../../../../services/metrics.service';

export type ClimbCategory = 'HC' | '1' | '2' | '3' | '4' | null;

export interface Climb {
  /** 1-based, in ride order. */
  index: number;
  startIdx: number;
  endIdx: number;
  startSec: number;
  durationSec: number;
  /** Distance into the session where the climb starts, km. */
  startKm: number;
  distanceM: number;
  gainM: number;
  /** Average grade in %. */
  gradePct: number;
  /** Steepest 100 m stretch, in %. */
  maxGradePct: number;
  /** Vertical ascent rate, m/h. */
  vam: number;
  avgPower: number | null;
  avgHr: number | null;
  category: ClimbCategory;
}

const SMOOTH_SEC = 15;
/** Rise above the last low point that opens a climb. */
const START_RISE_M = 4;
/** Drop below the summit that closes a climb. */
const END_DROP_M = 10;
/** A stretch this long after the summit without regaining FLAT_GRADE also closes it. */
const PLATEAU_M = 800;
/** Grade (%) below which rising road is a false flat, not more of the climb. */
const FLAT_GRADE = 1.5;
const MIN_GAIN_M = 25;
const MIN_DISTANCE_M = 300;
const MIN_GRADE = 3;

/**
 * Finds the climbs of a session: rises of at least 25 m at 3 %+ over 300 m+, bounded by the
 * low point before and the summit (not the descent or a false flat after it), so gain and
 * grade are not diluted by the run-out. Null when the session has no elevation or is a swim.
 */
export function findClimbs(records: FitRecord[], sport: string): Climb[] | null {
  if (sport === 'SWIMMING' || records.length < 60) return null;
  if (!records.some((r) => r.elevation != null)) return null;
  if (!records.some((r) => r.distance > 0)) return null;

  const elev = smoothElevation(records);
  const dist = records.map((r) => r.distance || 0);
  const spans: [number, number][] = [];
  let valley = 0;
  /** Highest point so far, and the last high reached at a real climbing grade (the summit). */
  let peak = -1;
  let top = -1;
  for (let i = 1; i < records.length; i++) {
    if (peak < 0) {
      if (elev[i] <= elev[valley]) valley = i;
      else if (elev[i] - elev[valley] >= START_RISE_M) peak = top = i;
      continue;
    }
    // Back below the low point: the small rise is undone, the climb starts from here.
    if (elev[i] < elev[valley]) {
      valley = i;
      peak = -1;
      continue;
    }
    if (elev[i] > elev[peak]) {
      peak = i;
      // A false flat creeping up does not extend the climb: it must gain FLAT_GRADE since the summit.
      if (elev[i] - elev[top] >= ((dist[i] - dist[top]) * FLAT_GRADE) / 100) top = i;
    }
    const dropped = elev[peak] - elev[i] >= END_DROP_M;
    const plateau = dist[i] - dist[top] >= PLATEAU_M;
    if (dropped || plateau) {
      spans.push([valley, top]);
      valley = i;
      peak = -1;
    }
  }
  if (peak >= 0) spans.push([valley, top]);

  const t0 = records[0].timestamp;
  const d0 = dist[0];
  const climbs: Climb[] = [];
  for (const span of spans) {
    const b = span[1];
    // Trim the flat run-in: the climb starts where the road actually tilts up.
    let a = span[0];
    const base = elev[a];
    while (a + 1 < b && elev[a + 1] <= base + 1) a++;
    const gainM = elev[b] - elev[a];
    const distanceM = dist[b] - dist[a];
    if (gainM < MIN_GAIN_M || distanceM < MIN_DISTANCE_M) continue;
    const gradePct = (gainM / distanceM) * 100;
    if (gradePct < MIN_GRADE) continue;
    const durationSec = Math.max(1, records[b].timestamp - records[a].timestamp);
    const { power, hr } = averages(records, a, b);
    climbs.push({
      index: climbs.length + 1,
      startIdx: a,
      endIdx: b,
      startSec: records[a].timestamp - t0,
      durationSec,
      startKm: (dist[a] - d0) / 1000,
      distanceM: Math.round(distanceM),
      gainM: Math.round(gainM),
      gradePct: Math.round(gradePct * 10) / 10,
      maxGradePct: Math.round(maxGrade(elev, dist, a, b) * 10) / 10,
      vam: Math.round((gainM / durationSec) * 3600),
      avgPower: power,
      avgHr: hr,
      category: sport === 'CYCLING' ? categorize(distanceM, gradePct) : null,
    });
  }
  return climbs;
}

/** Strava-style score: distance (m) × grade (%). */
export function categorize(distanceM: number, gradePct: number): ClimbCategory {
  const score = distanceM * gradePct;
  if (score >= 80000) return 'HC';
  if (score >= 64000) return '1';
  if (score >= 32000) return '2';
  if (score >= 16000) return '3';
  if (score >= 8000) return '4';
  return null;
}

/** Centred moving average over ±SMOOTH_SEC samples via prefix sums; gaps carry the last value. */
function smoothElevation(records: FitRecord[]): number[] {
  const n = records.length;
  const raw = new Array<number>(n);
  let last = records.find((r) => r.elevation != null)?.elevation ?? 0;
  for (let i = 0; i < n; i++) {
    const e = records[i].elevation;
    if (e != null) last = e;
    raw[i] = last;
  }
  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + raw[i];
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - SMOOTH_SEC);
    const hi = Math.min(n - 1, i + SMOOTH_SEC);
    out[i] = (prefix[hi + 1] - prefix[lo]) / (hi - lo + 1);
  }
  return out;
}

function maxGrade(elev: number[], dist: number[], a: number, b: number): number {
  let best = 0;
  let j = a;
  for (let i = a; i <= b; i++) {
    while (j < b && dist[j] - dist[i] < 100) j++;
    const run = dist[j] - dist[i];
    if (run >= 100) best = Math.max(best, ((elev[j] - elev[i]) / run) * 100);
  }
  return best;
}

function averages(records: FitRecord[], a: number, b: number) {
  let p = 0;
  let pn = 0;
  let h = 0;
  let hn = 0;
  for (let i = a; i <= b; i++) {
    const r = records[i];
    if (r.power > 0) {
      p += r.power;
      pn++;
    }
    if (r.heartRate > 0) {
      h += r.heartRate;
      hn++;
    }
  }
  return { power: pn ? Math.round(p / pn) : null, hr: hn ? Math.round(h / hn) : null };
}
