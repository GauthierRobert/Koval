import { fractalNoise2D, seedFrom } from '../engine/seeded-random';
import { RouteTrack } from '../engine/route-track';
import { RouteMap } from '../maps/map-types';

/**
 * Ground height anywhere on the map: flattened under the road, blending into the map's
 * natural terrain further away. Uses a bucket grid over road segments so millions of
 * lookups (terrain vertices, scenery placement) stay fast even on weak machines.
 */

export interface RoadProximity {
  /** Distance to the nearest road centre line, metres. */
  distance: number;
  /** Signed lateral offset: positive = right of the direction of travel. */
  lateral: number;
  /** Road elevation, inverse-distance blended across nearby legs (smooth on hairpins). */
  roadZ: number;
}

const SEGMENT_STEP = 4; // samples per segment → 20 m segments
const CELL = 50;
const SEARCH_RADIUS = 160;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class TerrainField {
  private readonly ax: Float32Array;
  private readonly ay: Float32Array;
  private readonly bx: Float32Array;
  private readonly by: Float32Array;
  private readonly az: Float32Array;
  private readonly bz: Float32Array;
  private readonly buckets = new Map<number, number[]>();
  private readonly noise: (x: number, y: number) => number;
  private readonly out: RoadProximity = { distance: 0, lateral: 0, roadZ: 0 };
  /** Per-segment query stamp: avoids allocating a Set on every lookup. */
  private readonly stamp: Uint32Array;
  private query = 0;

  constructor(
    readonly map: RouteMap,
    readonly track: RouteTrack,
  ) {
    this.noise = fractalNoise2D(seedFrom(map.id), 4);
    const n = Math.floor((track.count - 1) / SEGMENT_STEP);
    this.ax = new Float32Array(n);
    this.ay = new Float32Array(n);
    this.bx = new Float32Array(n);
    this.by = new Float32Array(n);
    this.az = new Float32Array(n);
    this.bz = new Float32Array(n);
    this.stamp = new Uint32Array(n);
    for (let s = 0; s < n; s++) {
      const i = s * SEGMENT_STEP;
      const j = Math.min(track.count - 1, i + SEGMENT_STEP);
      this.ax[s] = track.xs[i];
      this.ay[s] = track.ys[i];
      this.bx[s] = track.xs[j];
      this.by[s] = track.ys[j];
      this.az[s] = track.zs[i];
      this.bz[s] = track.zs[j];
      this.index(s);
    }
  }

  /** Nearest-road information at (x, y). Returned object is reused: copy what you keep. */
  proximity(x: number, y: number): RoadProximity {
    const cx = Math.floor(x / CELL);
    const cy = Math.floor(y / CELL);
    const reach = Math.ceil(SEARCH_RADIUS / CELL);
    let best = Infinity;
    let bestLateral = 0;
    let bestZ = 0;
    let weightSum = 0;
    let zSum = 0;
    const q = ++this.query;
    for (let dx = -reach; dx <= reach; dx++) {
      for (let dy = -reach; dy <= reach; dy++) {
        const bucket = this.buckets.get(key(cx + dx, cy + dy));
        if (!bucket) continue;
        for (const s of bucket) {
          if (this.stamp[s] === q) continue;
          this.stamp[s] = q;
          const ex = this.bx[s] - this.ax[s];
          const ey = this.by[s] - this.ay[s];
          const len2 = ex * ex + ey * ey || 1;
          const t = Math.min(
            1,
            Math.max(0, ((x - this.ax[s]) * ex + (y - this.ay[s]) * ey) / len2),
          );
          const px = this.ax[s] + ex * t;
          const py = this.ay[s] + ey * t;
          const d = Math.hypot(x - px, y - py);
          if (d > SEARCH_RADIUS) continue;
          const z = this.az[s] + (this.bz[s] - this.az[s]) * t;
          const w = 1 / Math.pow(d * d + 16, 1.5);
          weightSum += w;
          zSum += z * w;
          if (d < best) {
            best = d;
            bestZ = z;
            // Cross product sign: positive when the point is left of travel.
            const cross = ex * (y - this.ay[s]) - ey * (x - this.ax[s]);
            bestLateral = (cross > 0 ? -1 : 1) * d;
          }
        }
      }
    }
    this.out.distance = best;
    this.out.lateral = bestLateral;
    this.out.roadZ = weightSum > 0 ? zSum / weightSum : bestZ;
    return this.out;
  }

  /** Natural terrain height, ignoring the road. */
  natural(x: number, y: number): number {
    return this.map.terrain.natural(x, y, this.noise);
  }

  /** Final ground height at (x, y). */
  height(x: number, y: number): number {
    const p = this.proximity(x, y);
    const natural = this.natural(x, y);
    if (!isFinite(p.distance)) return natural;
    const shape = this.map.terrain;
    const blend = smoothstep(shape.nearWidth, shape.farWidth, p.distance);
    const near = p.roadZ + shape.near(p.lateral);
    // Limit how fast the ground can rise or fall away from the road, so mountains
    // open into valleys instead of forming walls right next to the tarmac.
    const reach = Math.max(0, p.distance - shape.nearWidth) * shape.maxSlope;
    const offset = Math.min(reach, Math.max(-reach, natural - near));
    return near + offset * blend;
  }

  /** Small deterministic noise in [-1, 1] for colour variation. */
  detail(x: number, y: number): number {
    return this.noise(x / 37 + 100, y / 37 - 100);
  }

  private index(s: number): void {
    const minX = Math.floor(Math.min(this.ax[s], this.bx[s]) / CELL);
    const maxX = Math.floor(Math.max(this.ax[s], this.bx[s]) / CELL);
    const minY = Math.floor(Math.min(this.ay[s], this.by[s]) / CELL);
    const maxY = Math.floor(Math.max(this.ay[s], this.by[s]) / CELL);
    for (let cx = minX; cx <= maxX; cx++) {
      for (let cy = minY; cy <= maxY; cy++) {
        const k = key(cx, cy);
        const bucket = this.buckets.get(k);
        if (bucket) bucket.push(s);
        else this.buckets.set(k, [s]);
      }
    }
  }
}

function key(cx: number, cy: number): number {
  return (cx + 32768) * 65536 + (cy + 32768);
}
