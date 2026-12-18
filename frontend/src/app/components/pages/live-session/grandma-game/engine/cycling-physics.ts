/**
 * Road-cycling physics: converts power into speed on a given gradient, with inertia,
 * so climbs feel slow, descents fast and surges take a moment to build speed.
 *
 * Model: P·η = v·(m·g·(Crr·cosθ + sinθ) + ½·ρ·CdA·(v − wind)²)
 */

export interface RiderBody {
  /** Rider + bike mass, kg. */
  massKg: number;
  /** Drag area, m². ~0.32 on the hoods, ~0.25 in the drops. */
  cda: number;
  /** Rolling resistance coefficient. ~0.004 tarmac, ~0.009 cobbles. */
  crr: number;
}

export interface RoadConditions {
  gradient: number;
  /** Positive = tailwind, m/s. */
  windMs: number;
  /** Multiplies CdA (drafting < 1, headwind gusts > 1). */
  dragFactor: number;
  /** Multiplies Crr (cobbles, wet roads). */
  rollingFactor: number;
}

export const DEFAULT_CONDITIONS: RoadConditions = {
  gradient: 0,
  windMs: 0,
  dragFactor: 1,
  rollingFactor: 1,
};

const G = 9.81;
const AIR_DENSITY = 1.2;
const DRIVETRAIN_EFFICIENCY = 0.97;
/** Wheels/legs rotational inertia expressed as extra mass. */
const ROTATIONAL_MASS = 1.2;
export const MAX_SPEED_MS = 25;
/** Power below this (very slow speeds) is applied as if v were this, avoiding P/v → ∞. */
const MIN_EFFECTIVE_SPEED = 0.5;
/**
 * Whoever keeps pushing on the pedals keeps moving: on a wall too steep for their legs they
 * go up at a brisk walk, as riders do on the Koppenberg, rather than stall on the slope. The
 * walk is brisker the harder they push, so effort still counts where the legs cannot ride.
 * It is kinder than the physics on purpose: a light or new rider must not spend half the
 * ride at 2 km/h, watching a wall that never ends.
 */
export const WALKING_SPEED_MS = 1.8;
/** Soft-pedalling: the bike stands still below `STILL_W`, and is pushed slowly at `STROLL_W`. */
const STILL_W = 10;
const STROLL_W = 60;
const STROLL_SPEED_MS = 1.2;
/** From this power the walk is at its briskest. */
const BRISK_W = 200;
/**
 * Riders brake down a steep hill: from `BRAKE_FROM` (as a gradient) the top speed comes down
 * with the slope, to `BRAKED_SPEED_MS` on the steepest. Nobody drops down the cobbles of the
 * Koppenberg at 90 km/h.
 */
const BRAKE_FROM = -0.04;
const BRAKE_PER_GRADE = 117;
const BRAKED_SPEED_MS = 13;

/** The fastest a rider lets the bike go on a road of this gradient (m/s). */
export function topSpeed(gradient: number): number {
  if (gradient >= BRAKE_FROM) return MAX_SPEED_MS;
  return Math.max(BRAKED_SPEED_MS, MAX_SPEED_MS + (gradient - BRAKE_FROM) * BRAKE_PER_GRADE);
}

/** The slowest a rider pushing `powerW` goes, whatever the slope (m/s). */
export function walkingSpeed(powerW: number): number {
  if (powerW <= STILL_W) return 0;
  if (powerW < STROLL_W) return (STROLL_SPEED_MS * (powerW - STILL_W)) / (STROLL_W - STILL_W);
  const effort = Math.min(1, (powerW - STROLL_W) / (BRISK_W - STROLL_W));
  return STROLL_SPEED_MS + (WALKING_SPEED_MS - STROLL_SPEED_MS) * effort;
}

export function resistiveForce(speedMs: number, body: RiderBody, road: RoadConditions): number {
  const theta = Math.atan(road.gradient);
  const rolling = body.massKg * G * body.crr * road.rollingFactor * Math.cos(theta);
  const gravity = body.massKg * G * Math.sin(theta);
  const airSpeed = speedMs - road.windMs;
  const drag = 0.5 * AIR_DENSITY * body.cda * road.dragFactor * airSpeed * Math.abs(airSpeed);
  // Rolling resistance never pushes you backwards.
  return (speedMs > 0.05 ? rolling : 0) + gravity + drag;
}

/** Advance speed by `dt` seconds under `powerW`. Returns the new speed (m/s, ≥ 0). */
export function stepSpeed(
  speedMs: number,
  powerW: number,
  dt: number,
  body: RiderBody,
  road: RoadConditions,
): number {
  const propulsive =
    (Math.max(0, powerW) * DRIVETRAIN_EFFICIENCY) / Math.max(speedMs, MIN_EFFECTIVE_SPEED);
  const accel =
    (propulsive - resistiveForce(speedMs, body, road)) / (body.massKg + ROTATIONAL_MASS);
  return Math.min(topSpeed(road.gradient), Math.max(walkingSpeed(powerW), speedMs + accel * dt));
}

/** Steady-state speed for a constant power (bisection on the power balance). */
export function steadySpeed(powerW: number, body: RiderBody, road: RoadConditions): number {
  const net = (v: number) => powerW * DRIVETRAIN_EFFICIENCY - v * resistiveForce(v, body, road);
  let lo = 0;
  let hi = MAX_SPEED_MS;
  if (net(hi) > 0) return hi;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (net(mid) > 0) lo = mid;
    else hi = mid;
  }
  return Math.max(walkingSpeed(powerW), (lo + hi) / 2);
}
