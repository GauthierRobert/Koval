import type { PowerZone } from './grandma-race';

/**
 * Riding on target without a break multiplies the cookies you pick up: the longer the
 * streak, the more each one is worth. Free rides (no target) have no streak.
 */

export interface StreakLevel {
  /** Seconds on target in a row needed for this level. */
  after: number;
  multiplier: number;
}

export const STREAK_LEVELS: readonly StreakLevel[] = [
  { after: 0, multiplier: 1 },
  { after: 45, multiplier: 2 },
  { after: 150, multiplier: 3 },
];

/** A dip under the target this short does not break the streak (a gear change, a sip). */
const GRACE_S = 4;

export interface StreakStatus {
  seconds: number;
  multiplier: number;
  /** 0..1 towards the next level (1 on the last one). */
  progress: number;
}

export class ZoneStreak {
  /** Seconds on target in a row. */
  seconds = 0;
  /** Longest streak of the ride. */
  best = 0;
  private outFor = 0;

  /** Returns the new multiplier when a level was just reached, else 0. */
  update(dt: number, zone: PowerZone, hasTarget: boolean): number {
    if (!hasTarget) {
      this.seconds = 0;
      return 0;
    }
    const before = this.multiplier;
    if (zone === 'zone' || zone === 'over') {
      this.outFor = 0;
      this.seconds += dt;
      this.best = Math.max(this.best, this.seconds);
    } else {
      this.outFor += dt;
      if (this.outFor > GRACE_S) this.seconds = 0;
    }
    const after = this.multiplier;
    return after > before ? after : 0;
  }

  get multiplier(): number {
    let multiplier = 1;
    for (const level of STREAK_LEVELS)
      if (this.seconds >= level.after) multiplier = level.multiplier;
    return multiplier;
  }

  get status(): StreakStatus {
    const next = STREAK_LEVELS.find((l) => l.after > this.seconds);
    const current = [...STREAK_LEVELS].reverse().find((l) => l.after <= this.seconds)!;
    return {
      seconds: this.seconds,
      multiplier: current.multiplier,
      progress: next ? (this.seconds - current.after) / (next.after - current.after) : 1,
    };
  }
}
