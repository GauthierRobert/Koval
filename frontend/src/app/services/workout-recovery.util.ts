import { Training, WorkoutBlock } from '../models/training.model';
import { LiveMetrics } from './sensor-fusion.util';
import { BlockSummary } from './workout-session.util';

const STORAGE_KEY = 'koval_live_session_v1';
/** A checkpoint older than this is from another day's ride, not a reload: drop it. */
export const CHECKPOINT_MAX_AGE_MS = 12 * 60 * 60 * 1000;
/** A finished ride that could not be saved is not resumed, only saved: it can wait longer. */
export const FINISHED_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/** Everything needed to rebuild an interrupted session (page reload, tab crash). */
export interface SessionCheckpoint {
  userId: string;
  savedAt: number;
  training: Training;
  flatBlocks: WorkoutBlock[];
  scheduledWorkoutId: string | null;
  currentBlockIndex: number;
  blockElapsedSeconds: number;
  blockSummaries: BlockSummary[];
  history: LiveMetrics[];
  /** Intensity adjustment in % of the planned targets; absent in older checkpoints (= 100). */
  intensityPercent?: number;
  /** The ride is over and only waits to be saved: it is not to be resumed. */
  finished?: boolean;
  /**
   * What the ride screen keeps with the ride (the game: where the rider is in its world).
   * Opaque here: whoever put it there checks it when it comes back.
   */
  game?: unknown;
}

/** Samples are stored as compact tuples: [epochMs, power, cadence, speed, heartRate]. */
type PackedSample = [number, number, number, number, number];

interface StoredCheckpoint extends Omit<SessionCheckpoint, 'history'> {
  samples: PackedSample[];
}

export function saveCheckpoint(checkpoint: SessionCheckpoint): void {
  const { history, ...rest } = checkpoint;
  const stored: StoredCheckpoint = {
    ...rest,
    samples: history.map((m) => [
      new Date(m.timestamp).getTime(),
      m.power,
      m.cadence,
      m.speed,
      m.heartRate ?? 0,
    ]),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch (err) {
    // Quota exceeded or storage disabled: the live session continues, only recovery is lost.
    console.warn('[workout] could not checkpoint the session', err);
  }
}

export function loadCheckpoint(userId: string, now = Date.now()): SessionCheckpoint | null {
  let stored: StoredCheckpoint;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    stored = JSON.parse(raw) as StoredCheckpoint;
  } catch {
    clearCheckpoint();
    return null;
  }
  if (
    !stored ||
    stored.userId !== userId ||
    !stored.training ||
    !Array.isArray(stored.flatBlocks) ||
    !Array.isArray(stored.samples) ||
    now - stored.savedAt > (stored.finished ? FINISHED_MAX_AGE_MS : CHECKPOINT_MAX_AGE_MS)
  ) {
    if (stored?.userId === userId) clearCheckpoint();
    return null;
  }
  const { samples, ...rest } = stored;
  return {
    ...rest,
    history: samples.map(([t, power, cadence, speed, hr]) => ({
      power,
      cadence,
      speed,
      ...(hr ? { heartRate: hr } : {}),
      timestamp: new Date(t),
    })),
  };
}

export function clearCheckpoint(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage unavailable: nothing to clear */
  }
}

/**
 * What the ride screen keeps with the ride's checkpoint (the game's own state), so both come
 * back together after a reload and are dropped together once the ride is saved or discarded.
 * The value is opaque here: whoever keeps it checks it when it comes back.
 */
export class RideCompanion {
  private reader: (() => unknown) | null = null;
  private kept: unknown;

  /** `riding`: true while a ride is being recorded. */
  constructor(private readonly riding: () => boolean) {}

  /**
   * `read` is called each time a checkpoint is written. Null: the screen is gone; what it
   * kept last waits for the screen that comes back while the same ride goes on.
   */
  keep(read: (() => unknown) | null): void {
    this.kept = read || !this.riding() ? undefined : this.read();
    this.reader = read;
  }

  /** What was kept with the ride being picked up (after a reload too): handed over once. */
  take(): unknown {
    const kept = this.kept;
    this.kept = undefined;
    return kept;
  }

  /** The value for the checkpoint being written. */
  read(): unknown {
    try {
      return this.reader ? this.reader() : this.kept;
    } catch {
      // A screen that fails to tell its state must not cost the ride its checkpoint.
      return undefined;
    }
  }

  /** A ride came back with `value`; undefined when a ride ends or another one starts. */
  restored(value: unknown): void {
    this.kept = value;
  }
}
