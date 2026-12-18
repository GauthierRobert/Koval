/** The road as the finder reads it. */
export interface SummitRoad {
  /** Where the road built so far ends, metres. */
  readonly end: number;
  gradientAt(distance: number): number;
  elevationAt(distance: number): number;
}

/** The scan walks up to 4 km of road: redone every this many metres ridden, not on every call. */
const RESCAN_M = 25;
const STEP_M = 25;
const LOOK_AHEAD_M = 4000;

/** Finds the top of the climb under the rider, for "x m to the summit". */
export class SummitFinder {
  private from = -Infinity;
  private top: number | null = null;

  constructor(private readonly road: SummitRoad) {}

  /** Metres to the next summit, or null when not climbing. */
  ahead(distance: number): number | null {
    if (Math.abs(distance - this.from) >= RESCAN_M || distance < this.from) {
      this.from = distance;
      this.top = this.scan(distance);
    }
    return this.top !== null && this.top - distance > 0 ? this.top - distance : null;
  }

  /** Distance of the top of the climb at `distance`, or null when not climbing. */
  private scan(distance: number): number | null {
    const road = this.road;
    if (road.gradientAt(distance) < 0.02) return null;
    let best = distance;
    let bestZ = road.elevationAt(distance);
    for (let d = distance + STEP_M; d < distance + LOOK_AHEAD_M; d += STEP_M) {
      if (d > road.end) break;
      const z = road.elevationAt(d);
      if (z > bestZ + 0.5) {
        best = d;
        bestZ = z;
      } else if (z < bestZ - 8) {
        break;
      }
    }
    return best - distance > 50 ? best : null;
  }
}
