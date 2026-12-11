import type { PowerZone } from './grandma-race';

/**
 * How long the rider has stayed on target without a break. Free rides (no target) have no
 * streak.
 */

/** A dip under the target this short does not break the streak (a gear change, a sip). */
const GRACE_S = 4;

export class ZoneStreak {
  /** Seconds on target in a row. */
  seconds = 0;
  /** Longest streak of the ride. */
  best = 0;
  private outFor = 0;

  update(dt: number, zone: PowerZone, hasTarget: boolean): void {
    if (!hasTarget) {
      this.seconds = 0;
      return;
    }
    if (zone === 'zone' || zone === 'over') {
      this.outFor = 0;
      this.seconds += dt;
      this.best = Math.max(this.best, this.seconds);
    } else {
      this.outFor += dt;
      if (this.outFor > GRACE_S) this.seconds = 0;
    }
  }
}
