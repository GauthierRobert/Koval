import { Training, WorkoutBlock } from '../models/training.model';
import { LiveMetrics } from './sensor-fusion.util';
import { BlockSummary } from './workout-session.util';

const STORAGE_KEY = 'koval_live_session_v1';
/** A checkpoint older than this is from another day's ride, not a reload: drop it. */
export const CHECKPOINT_MAX_AGE_MS = 12 * 60 * 60 * 1000;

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
    now - stored.savedAt > CHECKPOINT_MAX_AGE_MS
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
