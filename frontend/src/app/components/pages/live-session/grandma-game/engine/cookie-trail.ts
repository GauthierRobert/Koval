import type { PowerZone } from './grandma-race';
import { SeededRandom } from './seeded-random';

/**
 * Grandma's biscuits laid on the road ahead. Reach one while you ride on target and it is
 * yours; reach it while you fade and grandma, who rides ahead of you then, snatches it
 * first. Positions are in total ridden metres (they do not wrap with laps).
 */

export type CookieState = 'ahead' | 'collected' | 'snatched';

export interface Cookie {
  id: number;
  /** Total ridden distance at which the cookie lies. */
  at: number;
  /** Lateral offset across the road, metres (positive: right of the centre line). */
  lateral: number;
  state: CookieState;
  /** Ride time it was collected or snatched (drives the pick-up animation). */
  resolvedAt: number;
}

export interface CookieUpdate {
  collected: number;
  snatched: number;
}

/** Metres ahead of the rider where a new cookie appears (in view, time to react). */
export const COOKIE_AHEAD_M = 90;
const SPACING_M: [number, number] = [110, 210];
/** Resolved cookies stay this long for their animation, then are dropped. */
const KEEP_RESOLVED_S = 1.5;

export class CookieTrail {
  readonly cookies: Cookie[] = [];
  collected = 0;
  snatched = 0;
  private readonly rng: SeededRandom;
  private nextSpawnAt: number;
  private nextId = 1;

  constructor(seed: number) {
    this.rng = new SeededRandom(seed);
    this.nextSpawnAt = 40;
  }

  /** `total`: rider's total ridden metres. */
  update(rideSeconds: number, total: number, zone: PowerZone, hasTarget: boolean): CookieUpdate {
    const out: CookieUpdate = { collected: 0, snatched: 0 };
    if (total >= this.nextSpawnAt) {
      this.cookies.push({
        id: this.nextId++,
        at: total + COOKIE_AHEAD_M,
        // On the rider's side of the road: you ride right of grandma.
        lateral: this.rng.range(0.2, 1.4),
        state: 'ahead',
        resolvedAt: 0,
      });
      this.nextSpawnAt = total + this.rng.range(...SPACING_M);
    }
    const yours = !hasTarget || zone === 'zone' || zone === 'over';
    for (const c of this.cookies) {
      if (c.state !== 'ahead' || total < c.at) continue;
      c.state = yours ? 'collected' : 'snatched';
      c.resolvedAt = rideSeconds;
      if (yours) out.collected++;
      else out.snatched++;
    }
    this.collected += out.collected;
    this.snatched += out.snatched;
    for (let i = this.cookies.length - 1; i >= 0; i--) {
      const c = this.cookies[i];
      if (c.state !== 'ahead' && rideSeconds - c.resolvedAt > KEEP_RESOLVED_S)
        this.cookies.splice(i, 1);
    }
    return out;
  }

  /** Bonus cookies (catching grandma in an attack). */
  award(count: number): void {
    this.collected += count;
  }
}
