/**
 * The climbs of a route, found from its elevation, and the stopwatch that times you up each
 * of them against your best. Pure logic: no rendering, no storage.
 */
import type { MonumentClimbId } from '../maps/world/monument-climbs';

export interface ClimbTrack {
  readonly length: number;
  elevationAt(distance: number): number;
}

export interface Climb {
  /** Lap distances of the foot and of the top, metres. */
  start: number;
  end: number;
  /** Metres climbed. */
  gain: number;
  /** Average gradient, as a fraction. */
  gradient: number;
  /** A famous climb: its name, what its best time is kept under, its steepest gradient. */
  name?: string;
  id?: MonumentClimbId;
  steepest?: number;
}

const STEP_M = 25;
/** The road must rise this steeply for a climb to start. */
const START_GRADIENT = 0.02;
/** A climb survives a dip of this many metres... */
const MAX_DIP_M = 6;
/** ...and this long a stretch without a new high point. */
const MAX_FLAT_M = 250;
const MIN_GAIN_M = 20;
const MIN_LENGTH_M = 300;

/** Climbs within a lap, in road order (a climb across the lap line counts from the line). */
export function findClimbs(track: ClimbTrack): Climb[] {
  const n = Math.floor(track.length / STEP_M);
  const z = Array.from({ length: n + 1 }, (_, i) => track.elevationAt(i * STEP_M));
  const climbs: Climb[] = [];
  let i = 0;
  while (i < n) {
    if (z[i + 1] - z[i] <= STEP_M * START_GRADIENT) {
      i++;
      continue;
    }
    let top = i;
    for (
      let j = i + 1;
      j <= n && z[j] > z[top] - MAX_DIP_M && (j - top) * STEP_M <= MAX_FLAT_M;
      j++
    )
      if (z[j] > z[top]) top = j;
    const gain = z[top] - z[i];
    const length = (top - i) * STEP_M;
    if (gain >= MIN_GAIN_M && length >= MIN_LENGTH_M)
      climbs.push({ start: i * STEP_M, end: top * STEP_M, gain, gradient: gain / length });
    i = Math.max(top, i) + 1;
  }
  return climbs;
}

export interface ClimbResult {
  index: number;
  seconds: number;
  /** Best time before this one (null: first time up). */
  previousBest: number | null;
  record: boolean;
}

export interface ClimbStatus {
  index: number;
  /** Seconds since the foot of the climb. */
  elapsed: number;
  /** Your best time up, if any. */
  best: number | null;
  /** Metres to the top. */
  toTop: number;
  gain: number;
  /** The climb's name, if it is a famous one. */
  name?: string;
}

/** The timer starts when the foot of a climb is crossed within this distance. */
const START_WINDOW_M = 60;
/** Seconds to gain on the best time for a record. */
const RECORD_BY_S = 1;

export class ClimbTimer {
  private current = -1;
  private startedAt = 0;

  /** `best`: best time per climb (seconds), same order as `climbs`; updated in place. */
  constructor(
    private readonly climbs: Climb[] = [],
    readonly best: (number | null)[] = [],
  ) {
    for (let i = 0; i < climbs.length; i++) this.best[i] ??= null;
    this.best.length = climbs.length;
  }

  /** A climb further down the road (a ride through the world finds them as it goes). */
  add(climb: Climb, best: number | null): void {
    this.climbs.push(climb);
    this.best.push(best);
  }

  /** The climb being timed and when it began (null: none), to come back to after a reload. */
  get running(): { index: number; startedAt: number } | null {
    return this.current < 0 ? null : { index: this.current, startedAt: this.startedAt };
  }

  /** Times that climb again, if the rider at `lapDistance` is still on it. */
  resume(running: { index: number; startedAt: number } | null, lapDistance: number): void {
    const climb = running ? this.climbs[running.index] : undefined;
    if (!running || !climb || lapDistance < climb.start || lapDistance >= climb.end) return;
    this.current = running.index;
    this.startedAt = running.startedAt;
  }

  /**
   * `lapDistance`: the rider's distance on the current lap. Returns the result of a climb
   * finished on this call, 'started' at the foot of one, else null.
   */
  update(rideSeconds: number, lapDistance: number): ClimbResult | 'started' | null {
    if (this.current < 0) {
      const index = this.climbs.findIndex(
        (c) => lapDistance >= c.start && lapDistance < c.start + START_WINDOW_M,
      );
      if (index < 0) return null;
      this.current = index;
      this.startedAt = rideSeconds;
      return 'started';
    }
    const climb = this.climbs[this.current];
    // A new lap or a route change in the middle of a climb: that attempt does not count.
    if (lapDistance < climb.start - 1) {
      this.current = -1;
      return null;
    }
    if (lapDistance < climb.end) return null;
    const index = this.current;
    this.current = -1;
    const seconds = rideSeconds - this.startedAt;
    const previousBest = this.best[index];
    // A record is a second gained at least: a tie is not "0:00 faster".
    const record = previousBest === null || seconds <= previousBest - RECORD_BY_S;
    if (record) this.best[index] = Math.round(seconds * 10) / 10;
    return { index, seconds, previousBest, record };
  }

  status(rideSeconds: number, lapDistance: number): ClimbStatus | null {
    if (this.current < 0) return null;
    const climb = this.climbs[this.current];
    return {
      index: this.current,
      elapsed: rideSeconds - this.startedAt,
      best: this.best[this.current],
      toTop: Math.max(0, climb.end - lapDistance),
      gain: climb.gain,
      name: climb.name,
    };
  }
}
