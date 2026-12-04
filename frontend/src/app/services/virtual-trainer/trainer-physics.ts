/**
 * Rider + smart trainer model behind the virtual trainer. Deliberately simple, but it behaves
 * the way the app must cope with:
 *
 * - ERG: the brake holds the target power whatever the cadence, reaching it in ~1 s, as long as
 *   the rider keeps the flywheel turning (no power below ~30 rpm, the "ERG death spiral");
 * - simulation / free ride: the rider produces their own effort and the speed follows road
 *   physics (grade, rolling and air resistance);
 * - heart rate drifts towards a level set by the power, with a realistic lag.
 */

export type TrainerMode = 'free' | 'erg' | 'sim';

export interface SimulationParameters {
  /** % */
  grade: number;
  /** Rolling resistance coefficient. */
  crr: number;
  /** Wind resistance coefficient, kg/m (0.5 · air density · CdA). */
  cw: number;
  /** Head wind, m/s. */
  windSpeed: number;
}

export interface RiderSettings {
  /** Effort when the trainer does not impose a power (free ride / simulation), watts. */
  freePower: number;
  /** Cadence the rider tries to hold, rpm; 0 = stopped pedalling. */
  cadence: number;
  /** Rider + bike mass, kg. */
  massKg: number;
  /** Peak-to-peak power noise, watts (0 = perfectly steady, for tests). */
  noiseW: number;
}

export const FLAT_ROAD: SimulationParameters = { grade: 0, crr: 0.004, cw: 0.51, windSpeed: 0 };

/** Below this cadence an ERG brake cannot hold any load. */
const ERG_MIN_CADENCE = 30;
const G = 9.81;

export class TrainerPhysics {
  mode: TrainerMode = 'free';
  ergTarget = 0;
  sim: SimulationParameters = { ...FLAT_ROAD };
  readonly rider: RiderSettings;

  power = 0;
  cadence = 0;
  /** km/h */
  speed = 0;
  heartRate = 72;
  /** metres */
  distance = 0;

  private readonly random: () => number;

  constructor(rider: Partial<RiderSettings> = {}, seed = 1) {
    this.rider = { freePower: 170, cadence: 88, massKg: 82, noiseW: 6, ...rider };
    this.random = mulberry32(seed);
    // The rider is already spinning when the trainer wakes up.
    this.cadence = this.rider.cadence;
    this.power = this.rider.cadence > 0 ? this.rider.freePower : 0;
    this.speed = speedFor(this.power, FLAT_ROAD, this.rider.massKg) * 3.6;
  }

  /** Advances the model by `dt` seconds. */
  step(dt: number): void {
    if (dt <= 0) return;
    this.cadence = approach(this.cadence, this.rider.cadence, dt, 1.5);

    let wanted: number;
    if (this.cadence < 1) wanted = 0;
    else if (this.mode === 'erg') wanted = this.cadence >= ERG_MIN_CADENCE ? this.ergTarget : 0;
    else wanted = this.rider.freePower;
    this.power = Math.max(0, approach(this.power, wanted, dt, 0.8));

    const params = this.mode === 'sim' ? this.sim : FLAT_ROAD;
    const v = speedFor(this.power, params, this.rider.massKg);
    this.speed = approach(this.speed, v * 3.6, dt, 2);
    this.distance += (this.speed / 3.6) * dt;
    this.heartRate = approach(this.heartRate, 62 + this.power * 0.42, dt, 20);
  }

  /** Power as a sensor reports it: model value plus measurement noise. */
  measuredPower(): number {
    if (this.power < 1) return 0;
    const noise = (this.random() - 0.5) * this.rider.noiseW;
    return Math.max(0, Math.round(this.power + noise));
  }
}

/** First-order lag: moves `value` towards `target` with time constant `tau` seconds. */
function approach(value: number, target: number, dt: number, tau: number): number {
  return target + (value - target) * Math.exp(-dt / tau);
}

/** Steady speed (m/s) for a power on a road: P = v·m·g·(crr + slope) + cw·(v + wind)²·v. */
export function speedFor(power: number, p: SimulationParameters, massKg: number): number {
  if (power <= 0) return 0;
  const slope = Math.sin(Math.atan(p.grade / 100));
  const needed = (v: number) =>
    v * massKg * G * (p.crr + slope) + p.cw * (v + p.windSpeed) ** 2 * v - power;
  let lo = 0;
  let hi = 40;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (needed(mid) > 0) hi = mid;
    else lo = mid;
  }
  return lo;
}

/** Small seeded PRNG so simulated rides are reproducible in tests. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
