import { WorkoutBlock } from '../../../models/training.model';

const MAX_STEPS = 100;
/** Edits to the same field within this window collapse into one undo step. */
const COALESCE_MS = 1200;

/**
 * Undo/redo stack of block-list snapshots for the workout builder. Snapshots are immutable
 * arrays (the builder always replaces the list), so storing references is enough.
 */
export class BlockHistory {
  private past: WorkoutBlock[][] = [];
  private future: WorkoutBlock[][] = [];
  private lastKey: string | null = null;
  private lastAt = 0;

  /** Record the state *before* a change. Pass a key to merge rapid edits of the same field. */
  record(previous: WorkoutBlock[], coalesceKey?: string): void {
    const now = Date.now();
    if (coalesceKey && coalesceKey === this.lastKey && now - this.lastAt < COALESCE_MS) {
      this.lastAt = now;
      return;
    }
    this.past.push(previous);
    if (this.past.length > MAX_STEPS) this.past.shift();
    this.future = [];
    this.lastKey = coalesceKey ?? null;
    this.lastAt = now;
  }

  undo(current: WorkoutBlock[]): WorkoutBlock[] | null {
    const previous = this.past.pop();
    if (!previous) return null;
    this.future.push(current);
    this.lastKey = null;
    return previous;
  }

  redo(current: WorkoutBlock[]): WorkoutBlock[] | null {
    const next = this.future.pop();
    if (!next) return null;
    this.past.push(current);
    this.lastKey = null;
    return next;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }
}
