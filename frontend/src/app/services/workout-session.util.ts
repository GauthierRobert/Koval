import { Training, WorkoutBlock } from '../models/training.model';
import { LiveMetrics } from './sensor-fusion.util';

export interface MetricAverages {
  power: number;
  cadence: number;
  /** km/h */
  speed: number;
  heartRate: number;
}

export const ZERO_AVERAGES: MetricAverages = { power: 0, cadence: 0, speed: 0, heartRate: 0 };

/**
 * Running sums over 1 Hz samples. Power and speed average over every second (coasting counts,
 * as on head units); cadence and heart rate ignore seconds with no reading.
 */
export class MetricsAccumulator {
  count = 0;
  private power = 0;
  private speed = 0;
  private cadence = 0;
  private cadenceCount = 0;
  private hr = 0;
  private hrCount = 0;
  private target = 0;
  private targetCount = 0;

  add(m: LiveMetrics, targetWatts: number | null = null): void {
    this.count++;
    this.power += m.power;
    this.speed += m.speed;
    if (m.cadence > 0) {
      this.cadence += m.cadence;
      this.cadenceCount++;
    }
    if (m.heartRate) {
      this.hr += m.heartRate;
      this.hrCount++;
    }
    if (targetWatts !== null) {
      this.target += targetWatts;
      this.targetCount++;
    }
  }

  averages(): MetricAverages {
    if (this.count === 0) return ZERO_AVERAGES;
    return {
      power: Math.round(this.power / this.count),
      cadence: this.cadenceCount ? Math.round(this.cadence / this.cadenceCount) : 0,
      speed: Math.round((this.speed / this.count) * 10) / 10,
      heartRate: this.hrCount ? Math.round(this.hr / this.hrCount) : 0,
    };
  }

  /** Mean target over the seconds that had one, in watts. */
  averageTarget(): number {
    return this.targetCount ? Math.round(this.target / this.targetCount) : 0;
  }

  /** Distance covered, in metres (each sample is one second). */
  distanceMeters(): number {
    return Math.round((this.speed / 3.6) * 10) / 10;
  }
}

const NO_TARGET_TYPES: ReadonlySet<WorkoutBlock['type']> = new Set(['FREE', 'PAUSE', 'TRANSITION']);

/** A block the rider lengthened during the ride: the extra time holds the final target. */
export interface ExtendedBlock extends WorkoutBlock {
  extendedSeconds?: number;
}

/** Copy of `block` lasting `seconds` longer (ramps keep their slope, then hold the end value). */
export function extendBlock(block: WorkoutBlock, seconds: number): ExtendedBlock {
  const extended = block as ExtendedBlock;
  return {
    ...block,
    durationSeconds: (block.durationSeconds ?? 0) + seconds,
    extendedSeconds: (extended.extendedSeconds ?? 0) + seconds,
  };
}

/**
 * Target intensity (% of threshold) `secondsIn` seconds into a block, or null if none.
 * Any block with a start and end intensity ramps between them (RAMP, but also progressive
 * WARMUP/COOLDOWN blocks); otherwise the fixed target applies.
 */
export function targetPercentAt(block: ExtendedBlock, secondsIn: number): number | null {
  if (NO_TARGET_TYPES.has(block.type)) return null;
  const start = block.intensityStart;
  const end = block.intensityEnd;
  const ramps =
    start != null && end != null && (block.type === 'RAMP' || block.intensityTarget == null);
  if (ramps) {
    const duration = (block.durationSeconds ?? 0) - (block.extendedSeconds ?? 0);
    const progress = duration > 0 ? Math.min(Math.max(secondsIn / duration, 0), 1) : 0;
    return start + (end - start) * progress;
  }
  return block.intensityTarget ?? start ?? null;
}

/** Target watts for a cycling workout, or null (no FTP, not cycling, or a free block). */
export function targetWattsAt(
  training: Training,
  block: WorkoutBlock | undefined,
  secondsIn: number,
  ftp: number | null,
): number | null {
  if (!block || !ftp || training.sportType !== 'CYCLING') return null;
  const percent = targetPercentAt(block, secondsIn);
  return percent === null ? null : Math.round((percent * ftp) / 100);
}

export interface BlockSummary {
  label: string;
  durationSeconds: number;
  /** Mean target in watts for cycling (0 when no target or no FTP). */
  targetPower: number;
  actualPower: number;
  actualCadence: number;
  actualHR: number;
  type: string;
  distanceMeters?: number;
}

export interface SessionSummary {
  title: string;
  totalDuration: number;
  avgPower: number;
  avgHR: number;
  avgCadence: number;
  /** m/s */
  avgSpeed: number;
  blockSummaries: BlockSummary[];
  /** One sample per recorded second. */
  history: LiveMetrics[];
  sportType: 'CYCLING' | 'RUNNING' | 'SWIMMING' | 'BRICK';
  scheduledWorkoutId?: string;
  /** Time of the last recorded second. */
  completedAt?: Date;
}

export function summarizeBlock(
  block: WorkoutBlock,
  seconds: number,
  acc: MetricsAccumulator,
): BlockSummary {
  const avg = acc.averages();
  return {
    label: block.label,
    durationSeconds: seconds,
    targetPower: acc.averageTarget(),
    actualPower: avg.power,
    actualCadence: avg.cadence,
    actualHR: avg.heartRate,
    type: block.type,
    distanceMeters: acc.distanceMeters(),
  };
}

export function buildSessionSummary(
  training: Training,
  history: LiveMetrics[],
  blockSummaries: BlockSummary[],
  session: MetricsAccumulator,
  scheduledWorkoutId: string | null,
): SessionSummary {
  const avg = session.averages();
  const last = history[history.length - 1];
  return {
    title: training.title,
    totalDuration: history.length,
    avgPower: avg.power,
    avgHR: avg.heartRate,
    avgCadence: avg.cadence,
    avgSpeed: Math.round((avg.speed / 3.6) * 100) / 100,
    blockSummaries,
    history,
    sportType: training.sportType,
    ...(scheduledWorkoutId ? { scheduledWorkoutId } : {}),
    completedAt: last ? new Date(last.timestamp) : new Date(),
  };
}

/** `partial`: the ride is in the history, its second-by-second data (FIT file) is not yet. */
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'partial' | 'error';

export interface ActiveSessionState {
  training: Training | null;
  currentBlockIndex: number;
  /** 0 for open-ended blocks (no duration): they last until skipped. */
  remainingBlockSeconds: number;
  blockElapsedSeconds: number;
  elapsedTotalSeconds: number;
  isActive: boolean;
  isPaused: boolean;
  flatBlocks: WorkoutBlock[];
  /** One sample per recorded second. Same array instance for the whole session. */
  history: LiveMetrics[];
  blockSummaries: BlockSummary[];
  finalSummary: SessionSummary | null;
  scheduledWorkoutId: string | null;
  averages: MetricAverages;
  currentBlockAverages: MetricAverages;
  /** Current target in watts (cycling with a known FTP), after the intensity adjustment, else null. */
  targetWatts: number | null;
  /** Rider's intensity adjustment, in % of the planned targets (100 = as planned). */
  intensityPercent: number;
  saveStatus: SaveStatus;
  /** True when the session was rebuilt from a checkpoint after a reload. */
  recovered: boolean;
}
