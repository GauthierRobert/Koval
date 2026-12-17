import { PowerZone, powerZone } from './grandma-race';

/** Seconds of power the zone is read from: a trainer's watts jump about from one to the next. */
const AVERAGE_S = 3;
/** A zone is only left once the effort is this far past its edge (share of the target). */
const EDGE = 0.015;

/**
 * The zone the rider is in, read from a few seconds of power rather than the last sample:
 * someone holding 96 % of the target must not flip between "on target" and "close" every
 * second, with grandma changing her mind and her line each time.
 */
export class SteadyZone {
  private ratio: number | null = null;
  private current: PowerZone = 'zone';

  /** `targetW` at 0 or less: no target, any effort is on target. */
  update(dt: number, powerW: number, targetW: number): PowerZone {
    const now = targetW > 0 ? powerW / targetW : 1;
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
