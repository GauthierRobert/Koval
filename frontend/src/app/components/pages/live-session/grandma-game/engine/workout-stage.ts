/**
 * The workout as a road: each block of the workout is a stretch of the ride with a character
 * of its own (leaving the village, a wall, a long col, the way back to the bakery), named in
 * the overlay, announced by grandma and closed by a banner across the road.
 */
export type StageKind =
  | 'village'
  | 'flat'
  | 'rolling'
  | 'climb'
  | 'col'
  | 'wall'
  | 'ramp'
  | 'sprint'
  | 'descent'
  | 'home';

/** What a workout block needs to say what kind of road it is. */
export interface StageBlock {
  type: string;
  durationSeconds?: number;
  /** % of threshold. */
  intensityTarget?: number;
  intensityStart?: number;
  intensityEnd?: number;
}

/** What a block asks for: how long and how hard. */
export interface StageTarget {
  /** Seconds; null: it has no set length (it lasts until skipped). */
  seconds: number | null;
  /** % of threshold, rounded (a ramp: where it ends); null: no target. */
  percent: number | null;
  /** A ramp: the % it starts from; null otherwise. */
  from: number | null;
}

export interface RideStage {
  /** 1-based. */
  index: number;
  total: number;
  kind: StageKind;
  /** The road after this one; null: this is the last. */
  next: StageKind | null;
  /** Seconds left in this block (Infinity: it has no set length and lasts until skipped). */
  remainingS: number;
  /** What this block asks for. */
  target: StageTarget;
  /** What the block after asks for; null: this is the last. */
  nextTarget: StageTarget | null;
}

/** A block of at least this % of threshold is a hard effort (the overlay steps aside for it). */
export const HARD_EFFORT_PERCENT = 105;

/**
 * True while the block being ridden is a hard effort (see `HARD_EFFORT_PERCENT`); a ramp by
 * its mean, so a warm-up ramp that ends hard does not count from its first second.
 */
export function isHardEffort(stage: RideStage | null): boolean {
  const target = stage?.target;
  if (!target || target.percent == null) return false;
  const mean = target.from != null ? (target.from + target.percent) / 2 : target.percent;
  return mean >= HARD_EFFORT_PERCENT;
}

export function stageTarget(block: StageBlock): StageTarget {
  const seconds = (block.durationSeconds ?? 0) > 0 ? block.durationSeconds! : null;
  const round = (v: number | undefined) => (v && v > 0 ? Math.round(v) : null);
  if (block.type === 'FREE') return { seconds, percent: null, from: null };
  if (block.type === 'RAMP' || (block.intensityTarget == null && block.intensityEnd != null)) {
    const from = round(block.intensityStart);
    const to = round(block.intensityEnd);
    return { seconds, percent: to ?? from, from: to != null ? from : null };
  }
  return { seconds, percent: round(block.intensityTarget), from: null };
}

const HARD = 88;
const EASY = 60;

export function stageKind(block: StageBlock): StageKind {
  if (block.type === 'WARMUP') return 'village';
  if (block.type === 'COOLDOWN') return 'home';
  if (block.type === 'RAMP') return 'ramp';
  if (block.type === 'FREE') return 'rolling';
  const seconds = block.durationSeconds ?? 0;
  const intensity =
    block.intensityTarget ?? ((block.intensityStart ?? 0) + (block.intensityEnd ?? 0)) / 2;
  if (intensity < EASY) return 'descent';
  if (intensity < HARD) return intensity < 76 ? 'flat' : 'rolling';
  if (seconds <= 45 && intensity >= 120) return 'sprint';
  if (seconds <= 180 && intensity >= 105) return 'wall';
  return seconds >= 600 ? 'col' : 'climb';
}

/** The stretch being ridden; null without a structured workout (free ride). */
export function rideStage(
  blocks: readonly StageBlock[],
  index: number,
  remainingS: number,
): RideStage | null {
  const block = blocks[index];
  if (!block || blocks.length < 2) return null;
  const next = blocks[index + 1];
  return {
    index: index + 1,
    total: blocks.length,
    kind: stageKind(block),
    next: next ? stageKind(next) : null,
    remainingS: (block.durationSeconds ?? 0) > 0 ? Math.max(0, remainingS) : Infinity,
    target: stageTarget(block),
    nextTarget: next ? stageTarget(next) : null,
  };
}

/** The banner at the end of a stretch shows once it is this near, seconds. */
export const BANNER_WITHIN_S = 40;
/**
 * The banner of the last stretch is the finish line. It stands this many seconds before the
 * end of the workout: the rider crosses it and rolls on, with the time to be told so, before
 * the ride's summary takes the screen.
 */
export const FINISH_BEAT_S = 6;

/**
 * Seconds left in the stretch to a fraction. The workout counts whole seconds: read as they
 * come, a banner would stand still for a second then jump, and still be metres away when
 * the block ends.
 */
export class StageClock {
  private seen = '';
  private since = 0;

  /** `now`: ride time, seconds (it stands still while the ride is paused, like the workout). */
  left(stage: RideStage, now: number): number {
    const key = `${stage.index}:${stage.remainingS}`;
    if (key !== this.seen) {
      this.seen = key;
      this.since = now;
    }
    return Math.max(0, stage.remainingS - Math.min(1, Math.max(0, now - this.since)));
  }
}

/** Seconds to the banner that closes the stretch (negative: the finish line is passed). */
export function toBanner(stage: RideStage, left = stage.remainingS): number {
  return stage.next ? left : left - FINISH_BEAT_S;
}

/**
 * Metres to the banner that closes the stretch; null while it is still far, and once the
 * finish line is behind. `left`: the seconds left when known to a fraction (`StageClock`).
 */
export function bannerAhead(stage: RideStage | null, speed: number, left?: number): number | null {
  if (!stage || speed < 1) return null;
  const seconds = toBanner(stage, left);
  return seconds > BANNER_WITHIN_S || seconds < 0 ? null : seconds * speed;
}
