import type { PowerZone } from './grandma-race';

/**
 * How long the rider has stayed on target without a break. On a free ride the target is the
 * rider's own pace: the streak lasts while they keep riding, and hold on when she attacks.
 */

/** A dip under the target (or a surge over it) this short does not break the streak. */
const GRACE_S = 4;

export class ZoneStreak {
  /** Seconds on target in a row. */
  seconds = 0;
  /** Longest streak of the ride. */
  best = 0;
  private outFor = 0;

  update(dt: number, zone: PowerZone): void {
    // Well over the target is not holding it: a surge is forgiven like a dip, no more.
    if (zone === 'zone') {
      this.outFor = 0;
      this.seconds += dt;
      this.best = Math.max(this.best, this.seconds);
    } else {
      this.outFor += dt;
      if (this.outFor > GRACE_S) this.seconds = 0;
    }
  }
}
