/** What the game tells the picture about the ride, from one tick of the session. */
import type { SessionTick } from '../engine/game-session';
import { leadOf } from '../engine/grandma-race';
import type { Banner, RideState, TargetZone } from './sketch-world';

export interface RideExtras {
  /** Rider's place on the lap, metres. */
  lapDistance: number;
  cadence: number;
  /** Power over target (0: no target). */
  effort: number;
  /** Power over threshold (0: unknown). */
  intensity?: number;
  /** True when the workout sets a target: the road under the rider shows the power zone. */
  hasTarget?: boolean;
  paused: boolean;
  /** Grandma's words, translated; null: silent. */
  speech: string | null;
  /** The banner that closes the workout block: metres ahead, its words, the next target. */
  banner: Banner | null;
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
    intensity: extras.intensity ?? 0,
    zone: extras.hasTarget && !extras.paused ? (race.zone as TargetZone) : null,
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
  };
}
