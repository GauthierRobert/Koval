import { Training, WorkoutBlock } from '../models/training.model';
import { LiveMetrics } from './sensor-fusion.util';
import { SessionCheckpoint } from './workout-recovery.util';
import {
  BlockSummary,
  buildSessionSummary,
  MetricAverages,
  MetricsAccumulator,
  SessionSummary,
  summarizeBlock,
} from './workout-session.util';

/** Target watts `secondsIn` seconds into a block, or null when there is none. */
export type TargetResolver = (block: WorkoutBlock | undefined, secondsIn: number) => number | null;

/**
 * The data of one ride: where we are in the workout and what was recorded, one sample per
 * second. Knows nothing about clocks, sensors or Angular.
 */
export class WorkoutRecording {
  blockIndex = 0;
  blockElapsed = 0;
  readonly samples: LiveMetrics[] = [];
  readonly blockSummaries: BlockSummary[] = [];
  readonly session = new MetricsAccumulator();
  private blockAcc = new MetricsAccumulator();

  constructor(
    readonly training: Training,
    readonly flatBlocks: WorkoutBlock[],
    readonly scheduledWorkoutId: string | null,
    private readonly targetAt: TargetResolver,
  ) {}

  get currentBlock(): WorkoutBlock | undefined {
    return this.flatBlocks[this.blockIndex];
  }

  /** 0 for an open-ended block (no duration): it lasts until skipped. */
  get remainingBlockSeconds(): number {
    const duration = this.currentBlock?.durationSeconds ?? 0;
    return duration > 0 ? Math.max(0, duration - this.blockElapsed) : 0;
  }

  currentTarget(): number | null {
    return this.targetAt(this.currentBlock, this.blockElapsed);
  }

  blockAverages(): MetricAverages {
    return this.blockAcc.averages();
  }

  /** Records one second. Returns false once the last block is complete. */
  record(sample: LiveMetrics): boolean {
    const target = this.currentTarget();
    this.samples.push(sample);
    this.session.add(sample, target);
    this.blockAcc.add(sample, target);
    this.blockElapsed++;
    const duration = this.currentBlock?.durationSeconds ?? 0;
    if (duration > 0 && this.blockElapsed >= duration) return this.skip();
    return true;
  }

  /** Closes the current block and moves on. Returns false when there is no next block. */
  skip(): boolean {
    this.archiveBlock();
    if (this.blockIndex + 1 >= this.flatBlocks.length) return false;
    this.blockIndex++;
    return true;
  }

  /** Closes the current (possibly partial) block and builds the ride summary. */
  finish(): SessionSummary | null {
    this.archiveBlock();
    if (this.samples.length === 0) return null;
    return buildSessionSummary(
      this.training,
      this.samples,
      this.blockSummaries,
      this.session,
      this.scheduledWorkoutId,
    );
  }

  toCheckpoint(userId: string): SessionCheckpoint {
    return {
      userId,
      savedAt: Date.now(),
      training: this.training,
      flatBlocks: this.flatBlocks,
      scheduledWorkoutId: this.scheduledWorkoutId,
      currentBlockIndex: this.blockIndex,
      blockElapsedSeconds: this.blockElapsed,
      blockSummaries: this.blockSummaries,
      history: this.samples,
    };
  }

  static fromCheckpoint(cp: SessionCheckpoint, targetAt: TargetResolver): WorkoutRecording {
    const rec = new WorkoutRecording(cp.training, cp.flatBlocks, cp.scheduledWorkoutId, targetAt);
    rec.blockIndex = Math.min(Math.max(cp.currentBlockIndex, 0), cp.flatBlocks.length - 1);
    rec.blockSummaries.push(...(cp.blockSummaries ?? []));
    rec.samples.push(...cp.history);
    cp.history.forEach((s) => rec.session.add(s));
    const blockStart = Math.max(0, cp.history.length - Math.max(0, cp.blockElapsedSeconds));
    cp.history
      .slice(blockStart)
      .forEach((s, i) => rec.blockAcc.add(s, targetAt(rec.currentBlock, i)));
    rec.blockElapsed = cp.history.length - blockStart;
    return rec;
  }

  private archiveBlock(): void {
    const block = this.currentBlock;
    if (block && this.blockElapsed > 0) {
      this.blockSummaries.push(summarizeBlock(block, this.blockElapsed, this.blockAcc));
    }
    this.blockElapsed = 0;
    this.blockAcc = new MetricsAccumulator();
  }
}
