/**
 * A route as a smooth 3D polyline resampled at a fixed step, with fast lookups by distance.
 *
 * Coordinates are metres: x = east, y = north, z = elevation above sea level.
 * Control points are interpolated with a centripetal Catmull-Rom spline (no loops or cusps),
 * then resampled by arc length and the elevation is smoothed so gradients feel like a real road.
 */

export type ControlPoint = readonly [x: number, y: number, z: number];
export type PlanPoint = readonly [x: number, y: number];
/** (fraction of the route length, elevation in metres) */
export type ElevationKey = readonly [fraction: number, z: number];

export interface TrackSample {
  distance: number;
  x: number;
  y: number;
  z: number;
  /** Direction of travel in the horizontal plane, radians (0 = east, π/2 = north). */
  heading: number;
  /** Rise over run, e.g. 0.07 for 7%. */
  gradient: number;
}

export interface TrackBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

const STEP = 5;
const SUBDIVISIONS = 24;
const GRADIENT_SPAN = 15;

/** How far the elevation is averaged, in samples either side, and how many times. */
export interface Smoothing {
  radius: number;
  passes: number;
}

/** A road that rolls: nothing sharper than about a hundred metres is left. */
const ROLLING: Smoothing = { radius: 6, passes: 3 };
/** A surveyed road: only its kinks are rounded, a 50 m ramp keeps its gradient. */
export const SURVEYED: Smoothing = { radius: 1, passes: 2 };

export class RouteTrack {
  readonly step = STEP;
  readonly count: number;
  readonly length: number;
  readonly totalAscent: number;
  readonly bounds: TrackBounds;

  private constructor(
    readonly loop: boolean,
    readonly xs: Float32Array,
    readonly ys: Float32Array,
    readonly zs: Float32Array,
  ) {
    this.count = xs.length;
    this.length = (this.count - 1) * STEP;
    this.totalAscent = computeAscent(zs);
    this.bounds = computeBounds(xs, ys, zs);
  }

  static fromControlPoints(points: readonly ControlPoint[], loop: boolean): RouteTrack {
    if (points.length < 2) throw new Error('A route needs at least two control points');
    const dense = densify(points, loop);
    const { xs, ys, zs } = resample(dense, STEP);
    smoothElevation(zs, loop, 6, 3);
    return new RouteTrack(loop, xs, ys, zs);
  }

  /**
   * Build from a horizontal plan plus elevation keyframes placed by fraction of the
   * final (smoothed) route length, so short steep climbs land exactly where intended.
   */
  static fromPlan(
    plan: readonly PlanPoint[],
    elevation: readonly ElevationKey[],
    loop: boolean,
    smoothing: Smoothing = ROLLING,
  ): RouteTrack {
    if (plan.length < 2) throw new Error('A route needs at least two plan points');
    const dense = densify(
      plan.map(([x, y]) => [x, y, 0] as const),
      loop,
    );
    const { xs, ys, zs } = resample(dense, STEP);
    // The keys are in order: walked along once, not searched for every sample.
    let k = 1;
    for (let i = 0; i < zs.length; i++) {
      const f = i / (zs.length - 1);
      while (k < elevation.length - 1 && f > elevation[k][0]) k++;
      zs[i] = keyframeElevation(f, elevation, k);
    }
    smoothElevation(zs, loop, smoothing.radius, smoothing.passes);
    return new RouteTrack(loop, xs, ys, zs);
  }

  /** The length a track built from `plan` has, metres (cheap: no track is kept). */
  static lengthOf(plan: readonly PlanPoint[]): number {
    const dense = densify(
      plan.map(([x, y]) => [x, y, 0] as const),
      false,
    );
    let total = 0;
    for (let i = 1; i < dense.length; i++)
      total += Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]);
    return Math.max(1, Math.round(total / STEP)) * STEP;
  }

  /** Map any distance onto the track: wraps on loops, clamps on point-to-point routes. */
  wrap(distance: number): number {
    if (this.loop) return ((distance % this.length) + this.length) % this.length;
    return Math.min(this.length, Math.max(0, distance));
  }

  elevationAt(distance: number): number {
    return this.lerp(this.zs, distance);
  }

  gradientAt(distance: number): number {
    const a = this.elevationAt(distance - GRADIENT_SPAN);
    const b = this.elevationAt(distance + GRADIENT_SPAN);
    const span = this.loop
      ? GRADIENT_SPAN * 2
      : this.wrap(distance + GRADIENT_SPAN) - this.wrap(distance - GRADIENT_SPAN);
    return span > 0 ? (b - a) / span : 0;
  }

  sample(distance: number, out: TrackSample = emptySample()): TrackSample {
    const d = this.wrap(distance);
    out.distance = d;
    out.x = this.lerp(this.xs, d);
    out.y = this.lerp(this.ys, d);
    out.z = this.lerp(this.zs, d);
    const ax = this.lerp(this.xs, d - 2);
    const ay = this.lerp(this.ys, d - 2);
    const bx = this.lerp(this.xs, d + 2);
    const by = this.lerp(this.ys, d + 2);
    out.heading = Math.atan2(by - ay, bx - ax);
    out.gradient = this.gradientAt(d);
    return out;
  }

  /** Evenly spaced (distance, elevation) pairs for charts. */
  profile(points: number): { distance: number; z: number }[] {
    return Array.from({ length: points }, (_, i) => {
      const distance = (i / (points - 1)) * this.length;
      return { distance, z: this.elevationAt(distance) };
    });
  }

  /** Remaining climbing (metres of ascent) from `distance` to the end of the lap. */
  ascentRemaining(distance: number): number {
    const start = Math.floor(this.wrap(distance) / STEP);
    let ascent = 0;
    for (let i = start + 1; i < this.count; i++) {
      const rise = this.zs[i] - this.zs[i - 1];
      if (rise > 0) ascent += rise;
    }
    return ascent;
  }

  private lerp(values: Float32Array, distance: number): number {
    const d = this.wrap(distance);
    const f = d / STEP;
    const i = Math.min(this.count - 2, Math.floor(f));
    const t = f - i;
    return values[i] + (values[i + 1] - values[i]) * t;
  }
}

export function keyframeElevation(
  fraction: number,
  keys: readonly ElevationKey[],
  from = 1,
): number {
  for (let i = Math.max(1, from); i < keys.length; i++) {
    if (fraction <= keys[i][0]) {
      const [f0, z0] = keys[i - 1];
      const [f1, z1] = keys[i];
      const t = f1 > f0 ? (fraction - f0) / (f1 - f0) : 0;
      return z0 + (z1 - z0) * t;
    }
  }
  return keys[keys.length - 1][1];
}

export function emptySample(): TrackSample {
  return { distance: 0, x: 0, y: 0, z: 0, heading: 0, gradient: 0 };
}

/** Centripetal Catmull-Rom through every control point. */
function densify(points: readonly ControlPoint[], loop: boolean): number[][] {
  const n = points.length;
  const at = (i: number): ControlPoint => {
    if (loop) return points[((i % n) + n) % n];
    if (i < 0) return extrapolate(points[0], points[1]);
    if (i >= n) return extrapolate(points[n - 1], points[n - 2]);
    return points[i];
  };
  const out: number[][] = [];
  const segments = loop ? n : n - 1;
  for (let s = 0; s < segments; s++) {
    const p0 = at(s - 1);
    const p1 = at(s);
    const p2 = at(s + 1);
    const p3 = at(s + 2);
    for (let k = 0; k < SUBDIVISIONS; k++) out.push(catmullRom(p0, p1, p2, p3, k / SUBDIVISIONS));
  }
  out.push([...(loop ? points[0] : points[n - 1])]);
  return out;
}

function extrapolate(edge: ControlPoint, inner: ControlPoint): ControlPoint {
  return [2 * edge[0] - inner[0], 2 * edge[1] - inner[1], 2 * edge[2] - inner[2]];
}

function catmullRom(
  p0: ControlPoint,
  p1: ControlPoint,
  p2: ControlPoint,
  p3: ControlPoint,
  t: number,
): number[] {
  const knot = (a: ControlPoint, b: ControlPoint) =>
    Math.max(1e-3, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));
  const t0 = 0;
  const t1 = t0 + knot(p0, p1);
  const t2 = t1 + knot(p1, p2);
  const t3 = t2 + knot(p2, p3);
  const tt = t1 + (t2 - t1) * t;
  const result: number[] = [];
  for (let c = 0; c < 3; c++) {
    const a1 = ((t1 - tt) * p0[c] + (tt - t0) * p1[c]) / (t1 - t0);
    const a2 = ((t2 - tt) * p1[c] + (tt - t1) * p2[c]) / (t2 - t1);
    const a3 = ((t3 - tt) * p2[c] + (tt - t2) * p3[c]) / (t3 - t2);
    const b1 = ((t2 - tt) * a1 + (tt - t0) * a2) / (t2 - t0);
    const b2 = ((t3 - tt) * a2 + (tt - t1) * a3) / (t3 - t1);
    result.push(((t2 - tt) * b1 + (tt - t1) * b2) / (t2 - t1));
  }
  return result;
}

function resample(dense: number[][], step: number) {
  const cumulative = [0];
  for (let i = 1; i < dense.length; i++) {
    const [ax, ay] = dense[i - 1];
    const [bx, by] = dense[i];
    cumulative.push(cumulative[i - 1] + Math.hypot(bx - ax, by - ay));
  }
  const total = cumulative[cumulative.length - 1];
  const count = Math.max(2, Math.round(total / step) + 1);
  const xs = new Float32Array(count);
  const ys = new Float32Array(count);
  const zs = new Float32Array(count);
  let seg = 0;
  for (let i = 0; i < count; i++) {
    const target = Math.min(total, (i / (count - 1)) * total);
    while (seg < dense.length - 2 && cumulative[seg + 1] < target) seg++;
    const span = cumulative[seg + 1] - cumulative[seg] || 1;
    const t = (target - cumulative[seg]) / span;
    xs[i] = dense[seg][0] + (dense[seg + 1][0] - dense[seg][0]) * t;
    ys[i] = dense[seg][1] + (dense[seg + 1][1] - dense[seg][1]) * t;
    zs[i] = dense[seg][2] + (dense[seg + 1][2] - dense[seg][2]) * t;
  }
  return { xs, ys, zs };
}

function smoothElevation(zs: Float32Array, loop: boolean, radius: number, passes: number): void {
  const n = zs.length;
  const copy = new Float32Array(n);
  for (let p = 0; p < passes; p++) {
    copy.set(zs);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      let weight = 0;
      for (let k = -radius; k <= radius; k++) {
        let j = i + k;
        if (loop) j = ((j % (n - 1)) + (n - 1)) % (n - 1);
        else j = Math.min(n - 1, Math.max(0, j));
        sum += copy[j];
        weight++;
      }
      zs[i] = sum / weight;
    }
    if (loop) zs[n - 1] = zs[0];
  }
}

function computeAscent(zs: Float32Array): number {
  let ascent = 0;
  for (let i = 1; i < zs.length; i++) ascent += Math.max(0, zs[i] - zs[i - 1]);
  return ascent;
}

function computeBounds(xs: Float32Array, ys: Float32Array, zs: Float32Array): TrackBounds {
  const b: TrackBounds = {
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity,
    minZ: Infinity,
    maxZ: -Infinity,
  };
  for (let i = 0; i < xs.length; i++) {
    b.minX = Math.min(b.minX, xs[i]);
    b.maxX = Math.max(b.maxX, xs[i]);
    b.minY = Math.min(b.minY, ys[i]);
    b.maxY = Math.max(b.maxY, ys[i]);
    b.minZ = Math.min(b.minZ, zs[i]);
    b.maxZ = Math.max(b.maxZ, zs[i]);
  }
  return b;
}
