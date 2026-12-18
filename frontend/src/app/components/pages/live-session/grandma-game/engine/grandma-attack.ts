import type { PowerZone } from './grandma-race';
import { SeededRandom } from './seeded-random';

/**
 * Grandma's attacks: now and then, while you ride on target, she shouts "catch me!", lights
 * her rockets and opens a gap. Holding the target closes it, in most of the time she gives:
 * a chase the rider sees and wins by not letting go. Fading lets her slip away. Going over
 * the target does not close it any faster: the game rewards the workout, not a sprint.
 * Pure and deterministic for a seed.
 */

export type AttackPhase = 'idle' | 'sprint' | 'chase';

export interface AttackStatus {
  phase: AttackPhase;
  /** Metres she is ahead during an attack (0 when idle). */
  gap: number;
  /** Seconds left to catch her (0 when idle). */
  timeLeft: number;
}

export interface AttackUpdate {
  /** Lead grandma must hold now, or null when no attack drives her. */
  lead: number | null;
  /** True during the sprint: her rockets are lit. */
  rockets: boolean;
  started: boolean;
  caught: boolean;
  escaped: boolean;
  /** The attack was dropped: the workout has no target to chase her with any more. */
  calledOff: boolean;
}

/** A step without an attack (the ride is paused). */
export const NO_ATTACK: AttackUpdate = {
  lead: null,
  rockets: false,
  started: false,
  caught: false,
  escaped: false,
  calledOff: false,
};

/** Seconds of steady riding on target before she may attack. */
export const ATTACK_WARMUP_S = 20;
/** Gap she opens in the sprint. */
export const ATTACK_GAP_M = 30;
/** Within this gap she counts as caught. */
export const CAUGHT_GAP_M = 3;
/** Time to catch her before she gives up and waits. */
export const CHASE_S = 75;
const SPRINT_S = 4;
const MAX_GAP_M = 45;
/** m/s of gap closed (negative) or opened per power zone during the chase. */
const GAP_RATE: Record<PowerZone, number> = { zone: -0.6, over: -0.6, close: -0.2, low: 0.6 };
const FIRST_ATTACK_S: [number, number] = [150, 300];
/** Five or six an hour: often enough to wait for, seldom enough to stay an event. */
const NEXT_ATTACK_S: [number, number] = [420, 780];

export class AttackDirector {
  private readonly rng: SeededRandom;
  private phase: AttackPhase = 'idle';
  private gap = 0;
  private sprintFrom = 0;
  private timer = 0;
  private steady = 0;
  private nextAt: number;

  constructor(seed: number) {
    this.rng = new SeededRandom(seed);
    this.nextAt = this.rng.range(...FIRST_ATTACK_S);
  }

  get status(): AttackStatus {
    return {
      phase: this.phase,
      gap: this.phase === 'idle' ? 0 : this.gap,
      timeLeft: this.phase === 'chase' ? Math.max(0, CHASE_S - this.timer) : 0,
    };
  }

  /**
   * One step of ride time. `hasTarget` is false when there is nothing to hold (a rider
   * without a workout who is hardly pedalling): no attacks then. `lead` is where grandma
   * rides now.
   */
  update(
    dt: number,
    rideSeconds: number,
    zone: PowerZone,
    hasTarget: boolean,
    lead: number,
  ): AttackUpdate {
    const out: AttackUpdate = {
      lead: null,
      rockets: false,
      started: false,
      caught: false,
      escaped: false,
      calledOff: false,
    };
    // Nothing to hold any more mid-attack (a block without a target started, with no pace
    // of the rider's own yet): "holding" would catch her for nothing, so she just comes back.
    if (this.phase !== 'idle' && !hasTarget) {
      out.calledOff = true;
      this.finish(rideSeconds);
      return out;
    }
    const onTarget = zone === 'zone' || zone === 'over';
    switch (this.phase) {
      case 'idle':
        this.steady = onTarget && hasTarget ? this.steady + dt : 0;
        if (rideSeconds >= this.nextAt && this.steady >= ATTACK_WARMUP_S) {
          this.phase = 'sprint';
          this.timer = 0;
          this.sprintFrom = Math.max(0, lead);
          this.gap = this.sprintFrom;
          out.started = true;
          out.lead = this.gap;
          out.rockets = true;
        }
        return out;
      case 'sprint': {
        this.timer += dt;
        const t = Math.min(1, this.timer / SPRINT_S);
        this.gap = this.sprintFrom + (ATTACK_GAP_M - this.sprintFrom) * (1 - (1 - t) * (1 - t));
        out.lead = this.gap;
        out.rockets = t < 1;
        if (t >= 1) {
          this.phase = 'chase';
          this.timer = 0;
        }
        return out;
      }
      case 'chase':
        this.timer += dt;
        this.gap = Math.min(MAX_GAP_M, Math.max(0, this.gap + GAP_RATE[zone] * dt));
        if (this.gap <= CAUGHT_GAP_M) {
          out.caught = true;
          this.finish(rideSeconds);
          return out;
        }
        if (this.timer >= CHASE_S) {
          out.escaped = true;
          this.finish(rideSeconds);
          return out;
        }
        out.lead = this.gap;
        return out;
    }
  }

  /** A ride picked up at `rideSeconds` (after a reload): she lets the rider settle first. */
  resume(rideSeconds: number): void {
    this.nextAt = rideSeconds + this.rng.range(...FIRST_ATTACK_S);
  }

  private finish(rideSeconds: number): void {
    this.phase = 'idle';
    this.gap = 0;
    this.timer = 0;
    this.steady = 0;
    this.nextAt = rideSeconds + this.rng.range(...NEXT_ATTACK_S);
  }
}
