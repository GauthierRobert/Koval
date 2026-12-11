/** What the game tells the picture about the ride, from one tick of the session. */
import type { SessionTick } from '../engine/game-session';
import { leadOf } from '../engine/grandma-race';
import type { RideState } from './sketch-world';

/** Cookies farther back than this are behind the camera. */
const COOKIE_BEHIND_M = 12;

export interface RideExtras {
  /** Rider's place on the lap, metres. */
  lapDistance: number;
  cadence: number;
  /** Power over target (0: no target). */
  effort: number;
  paused: boolean;
  /** Grandma's words, translated; null: silent. */
  speech: string | null;
  /** The banner that closes the workout block: metres ahead and what it says; null: none. */
  banner: { ahead: number; label: string } | null;
}

export function rideReport(tick: SessionTick, extras: RideExtras): Omit<RideState, 'at'> {
  const race = tick.race;
  const t = race.rideSeconds;
  return {
    riderD: extras.lapDistance,
    speed: extras.paused ? 0 : race.riderSpeed,
    grandmaLead: leadOf(race),
    leadRate: extras.paused ? 0 : race.grandmaSpeed - race.riderSpeed,
    ghostGap: tick.ghostGap,
    cadence: extras.cadence,
    effort: extras.effort,
    boosting: race.rocket > 0,
    paused: extras.paused,
    speech: extras.speech,
    banner: extras.paused ? null : extras.banner,
    surface: tick.surface,
    events: tick.events.map((e) => ({
      id: e.id,
      kind: e.kind,
      progress: Math.min(1, Math.max(0, (t - e.startedAt) / Math.max(1, e.endsAt - e.startedAt))),
    })),
    cookies: tick.cookies
      .filter((c) => c.at - race.totalDistance > -COOKIE_BEHIND_M)
      .map((c) => ({
        id: c.id,
        ahead: c.at - race.totalDistance,
        lateral: c.lateral,
        state: c.state,
        age: c.state === 'ahead' ? 0 : t - c.resolvedAt,
      })),
  };
}
