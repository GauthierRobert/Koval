/**
 * Your ghost: the distance-over-time curve of your best ride from a start, replayed next to
 * you as a pale rider, a marker on the map and on the profile. It also remembers the roads
 * it took: a duel only means something while both rides are on the same road, so it ends
 * where they part. Pure logic: no rendering, no storage.
 */
import type { GhostCheckpoint } from './ride-checkpoint';

export interface GhostCurve {
  /** Seconds between two samples. */
  step: number;
  /** Total metres ridden at each sample (index 0 = start). */
  dist: number[];
  /** The roads taken in order, with their direction (`road>` or `road<`). */
  roads?: string[];
  /** Ride distance at the end of each of them, metres. */
  ends?: number[];
}

const STEP_S = 5;
/** Four hours: the curve stays a few kilobytes in storage. */
const MAX_SAMPLES = 2880;
/** A ride shorter than this never becomes the ghost. */
const MIN_GHOST_S = 300;
/** Seconds a ride must gain on its ghost over the road they share: a tie beats nobody. */
const WIN_MARGIN_S = 1;
const MAX_ROADS = 400;

export class GhostRecorder {
  readonly curve: GhostCurve & Required<Pick<GhostCurve, 'roads' | 'ends'>> = {
    step: STEP_S,
    dist: [0],
    roads: [],
    ends: [],
  };

  sample(rideSeconds: number, totalDistance: number): void {
    const dist = this.curve.dist;
    while (dist.length < MAX_SAMPLES && rideSeconds >= dist.length * STEP_S)
      dist.push(Math.round(totalDistance));
  }

  /** A road joins the ride: `end` is the ride distance where it ends. */
  road(key: string, end: number): void {
    if (this.curve.roads.length >= MAX_ROADS) return;
    this.curve.roads.push(key);
    this.curve.ends.push(Math.round(end));
  }
}

export function ghostDuration(curve: GhostCurve): number {
  return (curve.dist.length - 1) * curve.step;
}

/** Metres the ghost had ridden after `seconds`, or null once its ride was over. */
export function ghostDistanceAt(curve: GhostCurve, seconds: number): number | null {
  const f = seconds / curve.step;
  const i = Math.floor(f);
  if (f < 0 || i >= curve.dist.length - 1) return null;
  return curve.dist[i] + (curve.dist[i + 1] - curve.dist[i]) * (f - i);
}

/** Seconds a ride took to reach `distance`, or null when it never got there. */
export function ghostTimeTo(curve: GhostCurve, distance: number): number | null {
  const dist = curve.dist;
  const i = dist.findIndex((d) => d >= distance);
  if (i < 0) return null;
  if (i === 0) return 0;
  const span = dist[i] - dist[i - 1];
  return (i - 1 + (span > 0 ? (distance - dist[i - 1]) / span : 1)) * curve.step;
}

/**
 * Metres from the start over which `ride` and `ghost` took the same roads; Infinity while
 * neither has left the other's way. A ghost saved before roads were remembered is only
 * known to share the first one (the start it is kept under).
 */
export function sharedRoad(ride: GhostCurve, ghost: GhostCurve): number {
  const mine = ride.roads ?? [];
  const ends = ride.ends ?? [];
  if (!ghost.roads) return ends[0] ?? Infinity;
  const known = Math.min(mine.length, ghost.roads.length);
  for (let i = 0; i < known; i++) if (mine[i] !== ghost.roads[i]) return ends[i - 1] ?? 0;
  return Infinity;
}

/**
 * True when `ride` should become the ghost: long enough, and faster than the current ghost
 * over the road they share, all of it. Where the two part before the ghost's ride ends, the
 * new ride must also last as long: half an hour on another road does not replace an hour.
 */
export function beatsGhost(ride: GhostCurve, ghost: GhostCurve | undefined): boolean {
  const duration = ghostDuration(ride);
  if (duration < MIN_GHOST_S) return false;
  if (!ghost || !isGhostCurve(ghost)) return true;
  const total = ghost.dist[ghost.dist.length - 1];
  const shared = sharedRoad(ride, ghost);
  const common = Math.min(shared, total);
  if (common <= 0) return ride.dist[ride.dist.length - 1] > total;
  const mine = ghostTimeTo(ride, common);
  const theirs = ghostTimeTo(ghost, common);
  if (mine === null || theirs === null || mine > theirs - WIN_MARGIN_S) return false;
  return shared >= total || duration >= ghostDuration(ghost);
}

export function isGhostCurve(value: unknown): value is GhostCurve {
  const curve = value as GhostCurve | undefined;
  const finite = (d: unknown) => typeof d === 'number' && Number.isFinite(d);
  return (
    !!curve &&
    typeof curve.step === 'number' &&
    curve.step > 0 &&
    Array.isArray(curve.dist) &&
    curve.dist.length > 1 &&
    curve.dist.every(finite) &&
    (curve.roads === undefined ||
      (Array.isArray(curve.roads) &&
        curve.roads.every((r) => typeof r === 'string') &&
        Array.isArray(curve.ends) &&
        curve.ends.length === curve.roads.length &&
        curve.ends.every(finite)))
  );
}

/** Which side of you the ghost is on, with a dead band so it does not flicker. */
export type GhostSide = 'ahead' | 'behind';
const SIDE_BAND_M = 4;

/** Follows the ghost's gap and reports the moments you pass it or it passes you. */
export class GhostDuel {
  private side: GhostSide | null = null;

  /** `gap`: metres the ghost is ahead of you (negative: behind). */
  update(gap: number | null): 'passed' | 'lost' | null {
    if (gap === null) {
      this.side = null;
      return null;
    }
    const side: GhostSide | null =
      gap > SIDE_BAND_M ? 'ahead' : gap < -SIDE_BAND_M ? 'behind' : null;
    if (!side || side === this.side) return null;
    const before = this.side;
    this.side = side;
    if (!before) return null;
    return side === 'behind' ? 'passed' : 'lost';
  }
}

/** How a duel goes on in a step: you pass the ghost, it passes you, or your roads part. */
export type GhostMoment = 'passed' | 'lost' | 'parted';

/** One ride against the ghost it started with: the duel on the road, and who is kept. */
export class GhostRace {
  private readonly recorder = new GhostRecorder();
  private readonly duel = new GhostDuel();
  /** Metres ahead of the ghost when the duel was last on (null: there never was one). */
  lead: number | null = null;
  /** This ride beat the ghost it started against and took its place. */
  beaten = false;
  /** This ride has been handed over as the ghost. */
  private saved = false;
  private parted = false;

  /** The ghost raced: set once, when the ride knows its first road. */
  ghost?: GhostCurve;

  /** A road joins the ride. */
  road(key: string, end: number): void {
    this.recorder.road(key, end);
  }

  /**
   * Metres the ghost is ahead of you (negative: behind); null when there is none, its ride
   * was over by now, or one of you has left the road you shared.
   */
  gap(rideSeconds: number, distance: number): number | null {
    const at = this.ghost ? ghostDistanceAt(this.ghost, rideSeconds) : null;
    if (at === null || this.apart(at, distance)) return null;
    return at - distance;
  }

  /** Records the ride and follows the duel. */
  follow(rideSeconds: number, distance: number): GhostMoment | null {
    this.recorder.sample(rideSeconds, distance);
    const gap = this.gap(rideSeconds, distance);
    if (gap !== null) this.lead = -gap;
    const moment = this.duel.update(gap);
    if (gap !== null || this.parted || !this.ghost) return moment;
    const at = ghostDistanceAt(this.ghost, rideSeconds);
    if (at === null || !this.apart(at, distance)) return moment;
    this.parted = true;
    return 'parted';
  }

  /**
   * The ghost to keep for this start now (null: leave what is stored). The ride takes the
   * place once it beats the ghost it started against.
   */
  keep(): GhostCurve | undefined | null {
    const curve = this.recorder.curve;
    const beats = beatsGhost(curve, this.ghost);
    if (!beats && !this.saved) return null;
    this.saved = beats;
    this.beaten = beats && !!this.ghost;
    if (!beats) return this.ghost;
    return { ...curve, dist: [...curve.dist], roads: [...curve.roads], ends: [...curve.ends] };
  }

  /** The duel as it stands, to come back to (see `ride-checkpoint.ts`). */
  checkpoint(): GhostCheckpoint {
    const { lead, beaten, saved, parted } = this;
    return {
      dist: [...this.recorder.curve.dist],
      lead,
      beaten,
      saved,
      parted,
      rival: this.ghost ?? null,
    };
  }

  /** Picks the duel up again; the roads are told as they are taken again (`road`). */
  resume(from: GhostCheckpoint): void {
    const dist = this.recorder.curve.dist;
    dist.length = 0;
    for (const d of from.dist.slice(0, MAX_SAMPLES)) dist.push(d);
    this.ghost = from.rival ?? undefined;
    this.lead = from.lead;
    this.beaten = from.beaten;
    this.saved = from.saved;
    this.parted = from.parted;
  }

  private apart(ghostAt: number, distance: number): boolean {
    return Math.max(ghostAt, distance) > sharedRoad(this.recorder.curve, this.ghost!);
  }
}
