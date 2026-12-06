import { RiderBody } from './cycling-physics';
import { GrandmaMood, initialRaceState, leadOf, RaceState, stepRace } from './grandma-race';
import { ActiveEvent, EventDirector, EventKind } from './race-events';
import { RouteTrack } from './route-track';
import { seedFrom } from './seeded-random';
import { RouteMap } from '../maps/map-types';

/**
 * One ride on one map: owns the track, the race state and the event director.
 * Framework-free so the Angular component stays a thin shell (and this stays testable).
 */

export interface SessionInput {
  powerW: number;
  targetW: number;
  paused: boolean;
}

export interface SessionTick {
  race: RaceState;
  events: readonly ActiveEvent[];
  startedEvents: ActiveEvent[];
  surface: number;
}

export interface HudSnapshot {
  zone: RaceState['zone'];
  mood: GrandmaMood;
  /** Metres grandma rides ahead of you (about 0 when side by side). */
  lead: number;
  speedKmh: number;
  distanceKm: number;
  lap: number;
  lapFraction: number;
  gradientPct: number;
  altitude: number;
  /** Grandma's altitude, to place her on the elevation profile. */
  grandmaAltitude: number;
  climbed: number;
  inZoneSeconds: number;
  togetherSeconds: number;
  rideSeconds: number;
  riderDist: number;
  grandmaDist: number;
  /** Metres to the next summit (top of the current climb), or null if not climbing. */
  toSummit: number | null;
}

const DEFAULT_MASS = 75;
/** Longest physics step: keeps the ride accurate when frames are slow. */
export const PHYSICS_STEP_S = 0.05;
const BIKE_MASS = 8;

export class GameSession {
  readonly track: RouteTrack;
  private readonly director: EventDirector;
  private readonly rider: RiderBody;
  private readonly cobbles: [number, number][];
  private state: RaceState = initialRaceState();

  constructor(
    readonly map: RouteMap,
    riderMassKg: number | undefined,
  ) {
    this.track = RouteTrack.fromPlan(map.plan, map.elevation, map.loop);
    this.director = new EventDirector(map.events, seedFrom(map.id) ^ Date.now());
    const mass =
      (riderMassKg && riderMassKg > 35 && riderMassKg < 200 ? riderMassKg : DEFAULT_MASS) +
      BIKE_MASS;
    this.rider = { massKg: mass, cda: 0.32, crr: 0.004 };
    this.cobbles = map.sections
      .filter((s) => s.kind === 'cobbles')
      .map((s) => [s.from * this.track.length, s.to * this.track.length]);
  }

  get race(): RaceState {
    return this.state;
  }

  get activeEvents(): readonly ActiveEvent[] {
    return this.director.activeEvents;
  }

  /**
   * Advances the ride by `elapsed` seconds of real time in small physics steps, so a
   * computer drawing 5 frames a second rides exactly as far as one drawing 60. Events
   * started and lap/regroup flags raised in any of the steps are all reported.
   */
  advance(elapsed: number, input: SessionInput): SessionTick {
    const steps = Math.max(1, Math.ceil(elapsed / PHYSICS_STEP_S - 1e-9));
    const dt = elapsed / steps;
    let tick = this.step(dt, input);
    for (let i = 1; i < steps; i++) {
      const next = this.step(dt, input);
      tick = {
        ...next,
        startedEvents: [...tick.startedEvents, ...next.startedEvents],
        race: {
          ...next.race,
          justFinishedLap: next.race.justFinishedLap || tick.race.justFinishedLap,
          justRegrouped: next.race.justRegrouped || tick.race.justRegrouped,
        },
      };
    }
    return tick;
  }

  step(dt: number, input: SessionInput): SessionTick {
    const effects = this.director.effects(this.state.rideSeconds);
    // Without a target (free ride) grandma treats your own power as the target.
    const targetW = input.targetW > 0 ? input.targetW : input.powerW;
    this.state = stepRace(
      this.state,
      dt,
      { ...input, targetW },
      {
        track: this.track,
        rider: this.rider,
        effects,
        surfaceAt: (d) => this.surfaceAt(d),
      },
    );
    const startedEvents = input.paused
      ? []
      : this.director.update(this.state.rideSeconds, {
          gradient: this.track.gradientAt(this.state.riderDist),
          gap: -leadOf(this.state),
        });
    return {
      race: this.state,
      events: this.director.activeEvents,
      startedEvents,
      surface: this.surfaceAt(this.state.riderDist),
    };
  }

  /** Forces an event right now (used for the first ride's warm welcome and by tests). */
  trigger(kind: EventKind): ActiveEvent {
    return this.director.start(kind, this.state.rideSeconds);
  }

  surfaceAt(distance: number): number {
    const d = this.track.wrap(distance);
    return this.cobbles.some(([a, b]) => d >= a && d <= b) ? 2.2 : 1;
  }

  snapshot(): HudSnapshot {
    const s = this.state;
    return {
      zone: s.zone,
      mood: s.mood,
      lead: leadOf(s),
      speedKmh: s.riderSpeed * 3.6,
      distanceKm: s.totalDistance / 1000,
      lap: s.lap,
      lapFraction: this.track.wrap(s.riderDist) / this.track.length,
      gradientPct: this.track.gradientAt(s.riderDist) * 100,
      altitude: this.track.elevationAt(s.riderDist),
      grandmaAltitude: this.track.elevationAt(s.grandmaDist),
      climbed: s.climbed,
      inZoneSeconds: s.inZoneSeconds,
      togetherSeconds: s.togetherSeconds,
      rideSeconds: s.rideSeconds,
      riderDist: this.track.wrap(s.riderDist),
      grandmaDist: this.track.wrap(s.grandmaDist),
      toSummit: this.distanceToSummit(s.riderDist),
    };
  }

  private distanceToSummit(distance: number): number | null {
    if (this.track.gradientAt(distance) < 0.02) return null;
    const step = 25;
    let best = distance;
    let bestZ = this.track.elevationAt(distance);
    for (let d = distance + step; d < distance + 4000; d += step) {
      if (!this.track.loop && d > this.track.length) break;
      const z = this.track.elevationAt(d);
      if (z > bestZ + 0.5) {
        best = d;
        bestZ = z;
      } else if (z < bestZ - 8) {
        break;
      }
    }
    return best - distance > 50 ? best - distance : null;
  }
}
