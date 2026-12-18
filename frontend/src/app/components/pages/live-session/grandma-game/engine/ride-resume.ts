import { GameSession } from './game-session';
import {
  CareerCheckpoint,
  CHECKPOINT_VERSION,
  RideCheckpoint,
  SessionCheckpoint,
  startOf,
} from './ride-checkpoint';
import type { RecordStore } from './ride-records';
import type { RouteStart } from './world-route';

export { readRideCheckpoint } from './ride-checkpoint';

/**
 * The ride of a checkpoint, to go on with after a reload: the same roads from the same start,
 * the rider and grandma where they were, the ride's figures as they stood. Null when it
 * cannot be brought back (a place or a road of it is not in the world any more): the ride
 * then starts afresh, as it always did.
 */
export function resumeRide(
  saved: SessionCheckpoint,
  riderMassKg: number | undefined,
  store?: RecordStore,
): GameSession | null {
  try {
    const session = new GameSession(startOf(saved.route), riderMassKg, store);
    return session.restore(saved) ? session : null;
  } catch {
    return null;
  }
}

/**
 * The ride to play: the one of `saved` where it was, with what the career has counted of it
 * (`career`), or a new one from `start` when there is nothing to come back to.
 */
export function openRide(
  saved: RideCheckpoint | null,
  start: RouteStart,
  riderMassKg: number | undefined,
  store?: RecordStore,
): { session: GameSession; career?: CareerCheckpoint } {
  const session = saved && resumeRide(saved.session, riderMassKg, store);
  if (saved && session) return { session, career: saved.career };
  return { session: new GameSession(start, riderMassKg, store) };
}

/** The ride as it stands, to keep with the workout's checkpoint. */
export function rideCheckpoint(
  session: GameSession,
  career: { checkpoint(): CareerCheckpoint },
): RideCheckpoint {
  return { v: CHECKPOINT_VERSION, session: session.checkpoint(), career: career.checkpoint() };
}
