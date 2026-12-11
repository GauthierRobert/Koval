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

export interface RideStage {
  /** 1-based. */
  index: number;
  total: number;
  kind: StageKind;
  /** The road after this one; null: this is the last. */
  next: StageKind | null;
  /** Seconds left in this block. */
  remainingS: number;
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
    remainingS: Math.max(0, remainingS),
  };
}

/** The banner at the end of a stretch shows once it is this near, seconds. */
export const BANNER_WITHIN_S = 40;

/** Metres to the banner that closes the stretch; null while it is still far. */
export function bannerAhead(stage: RideStage | null, speed: number): number | null {
  if (!stage || stage.remainingS > BANNER_WITHIN_S || speed < 1) return null;
  return stage.remainingS * speed;
}
