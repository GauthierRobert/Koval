/**
 * Your ghost: the distance-over-time curve of your best ride on a route, replayed next to
 * you as a marker on the map and the profile. Pure logic: no rendering, no storage.
 */

export interface GhostCurve {
  /** Seconds between two samples. */
  step: number;
  /** Total metres ridden at each sample (index 0 = start). */
  dist: number[];
}

const STEP_S = 5;
/** Four hours: the curve stays a few kilobytes in storage. */
const MAX_SAMPLES = 2880;
/** A ride shorter than this never becomes the ghost. */
const MIN_GHOST_S = 300;
/** A new ride must last at least this long (or as long as the ghost) to replace it. */
const FULL_RIDE_S = 1200;

export class GhostRecorder {
  readonly curve: GhostCurve = { step: STEP_S, dist: [0] };

  sample(rideSeconds: number, totalDistance: number): void {
    const dist = this.curve.dist;
    while (dist.length < MAX_SAMPLES && rideSeconds >= dist.length * STEP_S)
      dist.push(Math.round(totalDistance));
  }
}

export function ghostDuration(curve: GhostCurve): number {
  return (curve.dist.length - 1) * curve.step;
}

/** Metres the ghost had ridden after `seconds`, or null once its ride was over. */
export function ghostDistanceAt(curve: GhostCurve, seconds: number): number | null {
  const f = seconds / curve.step;
  const i = Math.floor(f);
  if (f < 0 || i >= curve.dist.length - 1) return null;
  return curve.dist[i] + (curve.dist[i + 1] - curve.dist[i]) * (f - i);
}

/**
 * True when `ride` should become the ghost: long enough, and ahead of the current ghost at
 * the end of the shorter of the two.
 */
export function beatsGhost(ride: GhostCurve, ghost: GhostCurve | undefined): boolean {
  const duration = ghostDuration(ride);
  if (duration < MIN_GHOST_S) return false;
  if (!ghost || !isGhostCurve(ghost)) return true;
  const ghostTime = ghostDuration(ghost);
  if (duration < Math.min(ghostTime, FULL_RIDE_S)) return false;
  const at = Math.min(duration, ghostTime) - STEP_S;
  return (ghostDistanceAt(ride, at) ?? 0) >= (ghostDistanceAt(ghost, at) ?? 0);
}

export function isGhostCurve(value: unknown): value is GhostCurve {
  const curve = value as GhostCurve | undefined;
  return (
    !!curve &&
    typeof curve.step === 'number' &&
    curve.step > 0 &&
    Array.isArray(curve.dist) &&
    curve.dist.length > 1 &&
    curve.dist.every((d) => typeof d === 'number' && Number.isFinite(d))
  );
}

/** Which side of you the ghost is on, with a dead band so it does not flicker. */
export type GhostSide = 'ahead' | 'behind';
const SIDE_BAND_M = 4;

/** Follows the ghost's gap and reports the moments you pass it or it passes you. */
export class GhostDuel {
  private side: GhostSide | null = null;

  /** `gap`: metres the ghost is ahead of you (negative: behind). */
  update(gap: number | null): 'passed' | 'lost' | null {
    if (gap === null) {
      this.side = null;
      return null;
    }
    const side: GhostSide | null =
      gap > SIDE_BAND_M ? 'ahead' : gap < -SIDE_BAND_M ? 'behind' : null;
    if (!side || side === this.side) return null;
    const before = this.side;
    this.side = side;
    if (!before) return null;
    return side === 'behind' ? 'passed' : 'lost';
  }
}
