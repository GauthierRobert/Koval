import { isSet, TrainingType, WorkoutBlock } from '../../../../models/training.model';
import { BuilderSport } from './builder-presets';

/** Seconds a leaf takes; distance-only blocks need an estimate from the athlete's pace. */
export type SecondsOf = (leaf: WorkoutBlock) => number;

export const storedSeconds: SecondsOf = (b) => b.durationSeconds ?? 0;

/** Mean intensity of a leaf, or null when it has none (rest, free, transition). */
export function leafPct(b: WorkoutBlock): number | null {
  if (b.type === 'PAUSE' || b.type === 'FREE' || b.type === 'TRANSITION') return null;
  if (b.type === 'RAMP') return ((b.intensityStart ?? 50) + (b.intensityEnd ?? 50)) / 2;
  return b.intensityTarget ?? null;
}

/** ∫ (intensity/100)² dt over a leaf; a ramp integrates its slope exactly. */
function leafLoad(b: WorkoutBlock, seconds: number): number {
  if (b.type === 'RAMP') {
    const a = (b.intensityStart ?? 50) / 100;
    const z = (b.intensityEnd ?? 50) / 100;
    return (seconds * (a * a + a * z + z * z)) / 3;
  }
  const pct = leafPct(b) ?? 50;
  return seconds * Math.pow(pct / 100, 2);
}

/** Every leaf the workout plays, with how many times it plays (rest between rounds included). */
export function forEachLeaf(
  blocks: WorkoutBlock[],
  fn: (leaf: WorkoutBlock, times: number) => void,
): void {
  for (const b of blocks) {
    if (!isSet(b)) {
      fn(b, 1);
      continue;
    }
    const reps = b.repetitions ?? 1;
    b.elements!.forEach((c) => fn(c, reps));
    const rest = b.restDurationSeconds ?? 0;
    if (rest > 0 && reps > 1) {
      const intensity = b.restIntensity ?? 0;
      const restLeaf: WorkoutBlock =
        intensity > 0
          ? { type: 'STEADY', label: 'Rest', durationSeconds: rest, intensityTarget: intensity }
          : { type: 'PAUSE', label: 'Rest', durationSeconds: rest };
      fn(restLeaf, reps - 1);
    }
  }
}

export interface WorkoutMetrics {
  seconds: number;
  tss: number;
  intensityFactor: number;
  /** Time-weighted mean intensity of the blocks that have one, or null. */
  averagePct: number | null;
}

export function computeMetrics(
  blocks: WorkoutBlock[],
  secondsOf: SecondsOf = storedSeconds,
): WorkoutMetrics {
  let seconds = 0;
  let load = 0;
  let pctSeconds = 0;
  let pctWeighted = 0;
  forEachLeaf(blocks, (leaf, times) => {
    const s = secondsOf(leaf) * times;
    seconds += s;
    load += leafLoad(leaf, s);
    const pct = leafPct(leaf);
    if (pct != null) {
      pctSeconds += s;
      pctWeighted += pct * s;
    }
  });
  const tss = Math.round((load / 3600) * 100);
  return {
    seconds,
    tss,
    intensityFactor: seconds ? Math.sqrt(load / seconds) : 0,
    averagePct: pctSeconds ? pctWeighted / pctSeconds : null,
  };
}

/** Seconds of one round of a repeat. */
export function roundSeconds(set: WorkoutBlock, secondsOf: SecondsOf = storedSeconds): number {
  return (set.elements ?? []).reduce((a, c) => a + secondsOf(c), 0);
}

export function formatClock(totalSeconds: number): string {
  const s = Math.round(totalSeconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const x = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(x)}` : `${m}:${pad(x)}`;
}

/** Reads "90", "1:30", "1:02:30" or "90s"/"5min"/"1h" as seconds; null when unreadable. */
export function parseClock(text: string): number | null {
  const t = text.trim().toLowerCase();
  const unit = /^(\d+(?:[.,]\d+)?)\s*(h|min|m|s|sec)?$/.exec(t);
  if (unit) {
    const n = parseFloat(unit[1].replace(',', '.'));
    const mult = unit[2] === 'h' ? 3600 : unit[2] === 's' || unit[2] === 'sec' ? 1 : 60;
    return Math.round(n * mult);
  }
  const parts = t.split(':');
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return null;
  return parts.reduce((acc, p) => acc * 60 + parseInt(p, 10), 0);
}

export function formatMeters(m: number): string {
  return m >= 1000 && m % 100 === 0 ? `${m / 1000} km` : `${m} m`;
}

export interface TrainingSavePayload {
  title: string;
  description: string;
  sportType: BuilderSport;
  trainingType: TrainingType;
  blocks: WorkoutBlock[];
  estimatedTss: number;
  estimatedDurationSeconds: number;
}

export function buildTrainingSavePayload(
  input: {
    title: string;
    description: string;
    sportType: BuilderSport;
    trainingType: TrainingType;
    blocks: WorkoutBlock[];
  },
  secondsOf: SecondsOf = storedSeconds,
): TrainingSavePayload {
  const metrics = computeMetrics(input.blocks, secondsOf);
  return {
    title: input.title.trim(),
    description: input.description.trim(),
    sportType: input.sportType,
    trainingType: input.trainingType,
    blocks: input.blocks,
    estimatedTss: metrics.tss,
    estimatedDurationSeconds: metrics.seconds,
  };
}
