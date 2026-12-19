import type { AttackStatus } from './grandma-attack';
import type { GrandmaMood, RaceState } from './grandma-race';
import type { ActiveEvent } from './race-events';
import type { MonumentClimbId } from '../maps/world/monument-climbs';
import type { RegionId } from '../maps/world/world-types';
import type { ClimbResult, ClimbStatus } from './climb-segments';

/** What goes into a ride step and what comes out of it: the session's inputs and reports. */

export interface SessionInput {
  powerW: number;
  targetW: number;
  paused: boolean;
  /**
   * False while a structured workout is ridden: grandma only attacks on a free ride, where
   * nothing else sets the pace (left out: she may attack).
   */
  attacks?: boolean;
}

/** What happened in the attack, on the climbs and with the ghost during a tick. */
export interface PlayEvents {
  attackStarted: boolean;
  attackCaught: boolean;
  attackEscaped: boolean;
  climbStarted: boolean;
  /** A timed climb was just topped. */
  climbFinished: ClimbResult | null;
  /** You just passed your ghost / it just passed you. */
  ghostPassed: boolean;
  ghostLost: boolean;
  /** You and your ghost took different roads: the duel is over for this ride. */
  ghostParted: boolean;
}

/** Where your ghost is (null when there is none, its ride was over by now, or your roads parted). */
export interface GhostStatus {
  /** Metres it is ahead of you (negative: behind). */
  gap: number;
  /** Its distance on your road, to place it on the map and the profile. */
  lapDistance: number;
  altitude: number;
}

/** The ride in a few numbers, for the summary shown when it ends. */
export interface RideRecap {
  /** The region the ride started in. */
  mapId: string;
  /** Kilometres ridden in each region. */
  regions: Partial<Record<RegionId, number>>;
  rideSeconds: number;
  distanceKm: number;
  climbed: number;
  /** Share of the ride spent beside grandma, percent (her attacks left out). */
  togetherPct: number;
  attacksCaught: number;
  attacks: number;
  /** Longest on-target streak, seconds. */
  bestStreak: number;
  climbRecords: number;
  /** Famous climbs ridden to the top on this ride. */
  summits: MonumentClimbId[];
  /** Metres ahead of your ghost at the end (null: no ghost). */
  ghostLead: number | null;
  /** Laps finished (a ride through the world has none). */
  laps: number;
  /** This ride beat the ghost it started against and took its place. */
  ghostBeaten: boolean;
}

export interface SessionTick {
  race: RaceState;
  events: readonly ActiveEvent[];
  startedEvents: ActiveEvent[];
  surface: number;
  play: PlayEvents;
  attack: AttackStatus;
  /** Metres your ghost is ahead of you (negative: behind); null when there is none. */
  ghostGap: number | null;
}

export interface HudSnapshot {
  zone: RaceState['zone'];
  mood: GrandmaMood;
  /** Metres grandma rides ahead of you (about 0 when side by side). */
  lead: number;
  speedKmh: number;
  distanceKm: number;
  gradientPct: number;
  altitude: number;
  /** Grandma's altitude, to place her on the elevation profile. */
  grandmaAltitude: number;
  climbed: number;
  inZoneSeconds: number;
  togetherSeconds: number;
  /** Share of the ride spent beside grandma, percent (her attacks left out). */
  togetherPct: number;
  rideSeconds: number;
  riderDist: number;
  grandmaDist: number;
  /** Metres to the next summit (top of the current climb), or null if not climbing. */
  toSummit: number | null;
  attack: AttackStatus;
  /** The timed climb you are on, if any. */
  climb: ClimbStatus | null;
  ghost: GhostStatus | null;
  /** The region under the wheels. */
  region: RegionId;
}

/** Two steps of one tick as one report: whatever happened in either is told. */
export function mergeTicks(tick: SessionTick, next: SessionTick): SessionTick {
  return {
    ...next,
    startedEvents: [...tick.startedEvents, ...next.startedEvents],
    play: {
      attackStarted: tick.play.attackStarted || next.play.attackStarted,
      attackCaught: tick.play.attackCaught || next.play.attackCaught,
      attackEscaped: tick.play.attackEscaped || next.play.attackEscaped,
      climbStarted: tick.play.climbStarted || next.play.climbStarted,
      climbFinished: next.play.climbFinished ?? tick.play.climbFinished,
      ghostPassed: tick.play.ghostPassed || next.play.ghostPassed,
      ghostLost: tick.play.ghostLost || next.play.ghostLost,
      ghostParted: tick.play.ghostParted || next.play.ghostParted,
    },
    race: {
      ...next.race,
      justRegrouped: next.race.justRegrouped || tick.race.justRegrouped,
    },
  };
}
