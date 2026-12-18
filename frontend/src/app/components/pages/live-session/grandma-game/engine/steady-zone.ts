import { PowerZone, powerZone } from './grandma-race';

/** Seconds of power the zone is read from: a trainer's watts jump about from one to the next. */
const AVERAGE_S = 3;
/** A zone is only left once the effort is this far past its edge (share of the target). */
const EDGE = 0.015;
/** A target that moves by more than this share at once is a new interval, not a ramp. */
const STEP = 0.04;
/**
 * Seconds the rider gets to come to a new target, and to get going when the ride starts: a
 * trainer in ERG mode is there in three, legs shifting gears by hand need ten or more.
 */
const SETTLE_S = 15;

/**
 * The zone the rider is in, read from a few seconds of power rather than the last sample:
 * someone holding 96 % of the target must not flip between "on target" and "close" every
 * second, with grandma changing her mind and her line each time.
 */
export class SteadyZone {
  private ratio: number | null = null;
  private current: PowerZone = 'zone';
  private target = 0;
  /** The ride opens like a new interval: clipping in from 0 W is not falling behind. */
  private settling = SETTLE_S;

  /**
   * The rider sets off again (the ride was paused): like at the start, the verdict of before
   * stands while they get going. What the legs did before the stop says nothing of now.
   */
  restart(): void {
    this.settling = SETTLE_S;
  }

  /** `targetW` at 0 or less: no target, any effort is on target. */
  update(dt: number, powerW: number, targetW: number): PowerZone {
    const now = targetW > 0 ? powerW / targetW : 1;
    if (this.ratio !== null && Math.abs(targetW - this.target) > Math.max(1, this.target) * STEP)
      this.settling = SETTLE_S;
    this.target = targetW;
    if (this.settling > 0) {
      // A new interval: nobody is on its target the second it starts. The verdict of before
      // stands until the effort gets there, or the rider has plainly not followed.
      this.settling -= dt;
      this.ratio = now;
      if (this.settling <= 0 || powerZone(now, 1) === 'zone') {
        this.settling = 0;
        this.current = powerZone(now, 1);
      }
      return this.current;
    }
    const share = 1 - Math.exp(-Math.max(0, dt) / AVERAGE_S);
    this.ratio = this.ratio === null ? now : this.ratio + (now - this.ratio) * share;
    const lower = powerZone(this.ratio - EDGE, 1);
    const upper = powerZone(this.ratio + EDGE, 1);
    // Right on an edge: stay where you were, if that is one of its two sides.
    if (lower === upper || (this.current !== lower && this.current !== upper))
      this.current = powerZone(this.ratio, 1);
    return this.current;
  }
}
