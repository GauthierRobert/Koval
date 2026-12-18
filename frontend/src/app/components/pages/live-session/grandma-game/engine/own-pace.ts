/**
 * The pace of a rider without a target: the power they have settled into over the last
 * minute. It stands for the target when grandma attacks on a free ride ("hold your pace and
 * you catch me"), so a ride without a workout has its chases too.
 */

/** Seconds the pace is averaged over. */
const AVERAGE_S = 60;
/** Below this the rider is rolling along or stopped: no pace to hold, no attack. */
const MIN_PACE_W = 40;

export class OwnPace {
  private watts = 0;
  private held = 0;

  /**
   * One step of ride time. While `hold` (she is up the road) the pace asked for stays the
   * one of before the attack. Returns that pace, or 0 when there is none to speak of.
   */
  update(dt: number, powerW: number, hold: boolean): number {
    this.watts += (powerW - this.watts) * (1 - Math.exp(-Math.max(0, dt) / AVERAGE_S));
    if (!hold) this.held = this.watts;
    return this.held >= MIN_PACE_W ? this.held : 0;
  }
}
