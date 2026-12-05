import { FitRecord } from '../../../../services/metrics.service';

/**
 * Building blocks of the aerobic decoupling: a one-sample-per-second stream of moving time with
 * cleaned heart rate and (for runs) grade-adjusted speed, and the detection of the cool-down.
 * The backend mirrors these steps for runs (RunProfileCalculator); keep both in step.
 */

/** A record followed by a longer gap is a watch pause: it counts as one second. */
const PAUSE_GAP_SEC = 5;
/** Below this speed (m/s) the athlete is stopped (traffic light, café), not exercising. */
const STOP_SPEED = 0.5;
/** Heart rates outside this range are sensor glitches. */
const HR_MIN = 40;
const HR_MAX = 220;
/** Spike filter: median over this many seconds either side. */
const HR_MEDIAN_HALF = 2;
/** Altitude smoothing and grade window, seconds either side. */
const ALT_SMOOTH_HALF = 15;
const GRADE_HALF = 15;
/** Shortest stretch (m) a grade is measured over: below it altitude noise dominates. */
const MIN_GRADE_DIST_M = 20;
const MAX_GRADE = 0.2;
const MAX_DOWNHILL = 0.1;
/** Extra cost per unit of uphill grade, relative to the flat (ACSM: 0.9 vertical / 0.2 horizontal). */
const UPHILL_COST = 4.5;
/** Grades this small are treated as flat, so altimeter noise never moves a flat run. */
const FLAT_GRADE = 0.01;
/** Cool-down: the tail whose 60 s output stays under 80 % of the session's typical output. */
const COOLDOWN_WINDOW_SEC = 60;
const COOLDOWN_LEVEL = 0.8;
const COOLDOWN_CAP_SEC = 10 * 60;
const COOLDOWN_CAP_FRACTION = 0.15;

/** One second of moving time. */
export interface MovingStream {
  /** Elapsed seconds since the first record (wall clock, for the charts). */
  sec: number[];
  /** Cleaned heart rate, 0 when unknown. */
  hr: number[];
  /** Power (W) for rides, grade-adjusted speed (m/s) for runs. */
  output: number[];
  /** Whether a run's speed was adjusted for the slope (it had usable altitude). */
  gradeAdjusted: boolean;
}

/**
 * Resamples the records to one value per second of moving time: gaps up to 5 s are filled with
 * the record's values, longer ones (watch pauses) count as one second, and stopped seconds are
 * dropped. Heart rate is cleaned; runs get grade-adjusted speed when the file has altitude.
 */
export function movingStream(records: FitRecord[], usePower: boolean): MovingStream {
  const sec: number[] = [];
  const hr: number[] = [];
  const out: number[] = [];
  const dist: number[] = [];
  const alt: number[] = [];
  if (records.length < 2) return { sec, hr, output: out, gradeAdjusted: false };

  const t0 = records[0].timestamp;
  let cum = 0;
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    const next = records[i + 1];
    const gap = next ? next.timestamp - r.timestamp : 1;
    if (gap <= 0) continue;
    const reps = gap > PAUSE_GAP_SEC ? 1 : gap;
    const speed = recordSpeed(r, next, gap);
    const stopped = usePower ? r.power <= 0 && speed < STOP_SPEED : speed < STOP_SPEED;
    for (let k = 0; k < reps; k++) {
      cum += speed;
      if (stopped) continue;
      sec.push(r.timestamp - t0 + k);
      hr.push(r.heartRate);
      out.push(usePower ? r.power : speed);
      dist.push(cum);
      alt.push(r.elevation ?? NaN);
    }
  }

  const cleanHr = cleanHeartRate(hr);
  if (usePower) return { sec, hr: cleanHr, output: out, gradeAdjusted: false };
  const factors = gradeFactors(dist, alt);
  return {
    sec,
    hr: cleanHr,
    output: factors ? out.map((v, i) => v * factors[i]) : out,
    gradeAdjusted: factors !== null,
  };
}

/** Speed (m/s) of a record: from the distance to the next record, else its own speed field. */
function recordSpeed(r: FitRecord, next: FitRecord | undefined, gap: number): number {
  if (next && next.distance > r.distance && gap <= PAUSE_GAP_SEC) {
    return (next.distance - r.distance) / gap;
  }
  return r.speed > 0 ? r.speed : 0;
}

/**
 * Drops impossible values and smooths single-sample spikes (optical sensors, chest straps
 * losing contact) with a short running median. 0 = no reading.
 */
export function cleanHeartRate(hr: number[]): number[] {
  const valid = hr.map((v) => (v >= HR_MIN && v <= HR_MAX ? v : 0));
  return valid.map((v, i) => {
    if (!v) return 0;
    const win: number[] = [];
    for (let j = i - HR_MEDIAN_HALF; j <= i + HR_MEDIAN_HALF; j++) {
      if (valid[j] > 0) win.push(valid[j]);
    }
    win.sort((a, b) => a - b);
    return win[Math.floor(win.length / 2)];
  });
}

/**
 * How much faster the same effort would be on the flat (uphill > 1, downhill < 1).
 *
 * Uphill follows the ACSM running equation, where climbing costs 0.9 ml/kg per metre against
 * 0.2 on the flat: +4.5 % per % of grade. Downhill saves half that rate and stops saving below
 * −10 %: running downhill is never as cheap as climbing is dear, and Minetti's polynomial, which
 * says otherwise, made descents read as a collapse of efficiency once heart rate is the yardstick.
 */
export function gradeFactor(grade: number): number {
  const g = Math.max(-MAX_DOWNHILL, Math.min(MAX_GRADE, grade));
  if (Math.abs(g) < FLAT_GRADE) return 1;
  return g > 0 ? 1 + UPHILL_COST * g : 1 + (UPHILL_COST / 2) * g;
}

/**
 * Per-second slope factors from smoothed altitude over about 30 s of running; null when the
 * file has too little altitude to say anything.
 */
function gradeFactors(dist: number[], alt: number[]): number[] | null {
  const n = alt.length;
  const known = alt.filter((a) => Number.isFinite(a)).length;
  if (n < 2 * GRADE_HALF || known < n * 0.8) return null;
  const smooth = movingMean(alt, ALT_SMOOTH_HALF);
  return smooth.map((_, i) => {
    const a = Math.max(0, i - GRADE_HALF);
    const b = Math.min(n - 1, i + GRADE_HALF);
    const run = dist[b] - dist[a];
    if (run < MIN_GRADE_DIST_M || !Number.isFinite(smooth[a]) || !Number.isFinite(smooth[b])) {
      return 1;
    }
    return gradeFactor((smooth[b] - smooth[a]) / run);
  });
}

/** Centred moving mean over ±half samples, ignoring NaN. */
function movingMean(v: number[], half: number): number[] {
  const out = new Array<number>(v.length);
  let sum = 0;
  let count = 0;
  const add = (x: number, s: 1 | -1) => {
    if (Number.isFinite(x)) {
      sum += s * x;
      count += s;
    }
  };
  for (let i = 0; i < Math.min(half, v.length); i++) add(v[i], 1);
  for (let i = 0; i < v.length; i++) {
    if (i + half < v.length) add(v[i + half], 1);
    if (i - half - 1 >= 0) add(v[i - half - 1], -1);
    out[i] = count ? sum / count : NaN;
  }
  return out;
}

/**
 * Index where the cool-down starts within [from, to): the tail whose output, averaged over a
 * centred minute, stays below 80 % of the median of the steady part, at most 10 min or 15 % of
 * it. Returns `to` when the session ends at pace.
 */
export function cooldownStart(output: number[], from: number, to: number): number {
  const len = to - from;
  if (len < 2 * COOLDOWN_WINDOW_SEC) return to;
  const rolling = movingMean(output.slice(from, to), COOLDOWN_WINDOW_SEC / 2);
  const sorted = [...rolling].sort((a, b) => a - b);
  const typical = sorted[Math.floor(sorted.length / 2)];
  if (typical <= 0) return to;
  const cap = Math.min(COOLDOWN_CAP_SEC, Math.floor(len * COOLDOWN_CAP_FRACTION));
  let start = to;
  while (start > to - cap && rolling[start - 1 - from] < typical * COOLDOWN_LEVEL) start--;
  return start;
}
