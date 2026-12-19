import { RiderBody } from './cycling-physics';
import { AttackDirector, NO_ATTACK } from './grandma-attack';
import { initialRaceState, leadOf, RaceState, stepRace, togetherPct } from './grandma-race';
import { ActiveEvent, EventDirector, EventKind } from './race-events';
import { REGIONS } from '../maps/world/world-regions';
import type { RegionId } from '../maps/world/world-types';
import { Climb, ClimbResult, ClimbTimer } from './climb-segments';
import { GhostMoment, GhostRace } from './ghost-ride';
import {
  raceCheckpoint,
  raceFrom,
  replayRoads,
  routeCheckpoint,
  SessionCheckpoint,
} from './ride-checkpoint';
import { keepGhost, RecordStore, RouteRecords } from './ride-records';
import { RideTally } from './ride-tally';
import {
  GhostStatus,
  HudSnapshot,
  mergeTicks,
  RideRecap,
  SessionInput,
  SessionTick,
} from './session-types';
import { OwnPace } from './own-pace';
import { SteadyZone } from './steady-zone';
import { SummitFinder } from './summit-finder';
import { Leg, legKey, RouteStart, WorldRoute } from './world-route';
import { ZoneStreak } from './zone-streak';

/** Records of rides through the world are kept under this name. */
export const WORLD_RECORDS = 'world';

/**
 * One ride through the world: owns the road (built as it is ridden), the race state and the
 * event director. Framework-free so the Angular component stays a thin shell (and this
 * stays testable).
 */

export type {
  GhostStatus,
  HudSnapshot,
  PlayEvents,
  RideRecap,
  SessionInput,
  SessionTick,
} from './session-types';

/** Watts as the ride takes them: a missing or broken reading is no power. */
const watts = (value: number) => (Number.isFinite(value) ? Math.max(0, value) : 0);
/** Free ride: under this speed (m/s) and this power, the rider has stopped. */
const STOPPED_MS = 1;
const STOPPED_W = 20;
/** Not in the first seconds: every ride starts from a standstill. */
const STOPPED_AFTER_S = 20;

const DEFAULT_MASS = 75;
/** Longest physics step: keeps the ride accurate when frames are slow. */
export const PHYSICS_STEP_S = 0.05;
const BIKE_MASS = 8;

export class GameSession {
  readonly track: WorldRoute;
  private readonly director: EventDirector;
  private readonly rider: RiderBody;
  private readonly attack: AttackDirector;
  private state: RaceState = initialRaceState();
  /** The climbs of the roads taken so far (ride distances), timed against your best. */
  readonly climbs: Climb[] = [];
  /** The record key of each climb, same order. */
  private readonly climbKeys: string[] = [];
  private readonly climbTimer = new ClimbTimer();
  private readonly streak = new ZoneStreak();
  private readonly zone = new SteadyZone();
  private wasPaused = true;
  private readonly pace = new OwnPace();
  private readonly records?: RouteRecords;
  /** The start the ghost belongs to: the place and the first road taken from it. */
  private readonly ghostKey: string;
  /** The duel with the ghost stored when the ride started, whatever is saved since. */
  private readonly ghosts = new GhostRace();
  private readonly tally = new RideTally();
  private readonly summit: SummitFinder;
  /** The region under the wheels, and the distance counted to its kilometres so far. */
  private regionNow: RegionId;
  private countedTo = 0;

  constructor(
    readonly start: RouteStart,
    riderMassKg: number | undefined,
    /** Best climb times and the ghost, kept between rides (none: nothing is remembered). */
    private readonly store?: RecordStore,
    seed: number = Date.now() & 0x7fffffff,
  ) {
    this.records = store?.load(WORLD_RECORDS, 0);
    this.track = new WorldRoute(start, seed, (leg) => this.addRoad(leg));
    this.ghostKey = `${this.track.start.id}>${this.track.legAt(0).road.id}`;
    this.ghosts.ghost = this.records?.ghosts?.[this.ghostKey];
    // Left to itself at a junction, the ride takes the road its ghost took: the duel goes on.
    this.track.follow(this.ghosts.ghost?.roads);
    this.summit = new SummitFinder(this.track);
    this.regionNow = this.track.start.region;
    // Its own numbers: the road picked at a junction must not foretell the next event.
    this.director = new EventDirector(REGIONS[this.regionNow].events, seed ^ 0x2545f491);
    this.attack = new AttackDirector(seed ^ 0x5bd1e995);
    const mass =
      (riderMassKg && riderMassKg > 35 && riderMassKg < 200 ? riderMassKg : DEFAULT_MASS) +
      BIKE_MASS;
    this.rider = { massKg: mass, cda: 0.32, crr: 0.004 };
  }

  /** True when this ride races a ghost: the scene then builds its rider. */
  get hasGhost(): boolean {
    return !!this.ghosts.ghost;
  }

  get race(): RaceState {
    return this.state;
  }

  /** The region under the wheels. */
  get region(): RegionId {
    return this.regionNow;
  }

  get activeEvents(): readonly ActiveEvent[] {
    return this.director.activeEvents;
  }

  /**
   * Advances the ride by `elapsed` seconds of real time in small physics steps, so a
   * computer drawing 5 frames a second rides exactly as far as one drawing 60. Events
   * started and regroup flags raised in any of the steps are all reported.
   */
  advance(elapsed: number, input: SessionInput): SessionTick {
    const steps = Math.max(1, Math.ceil(elapsed / PHYSICS_STEP_S - 1e-9));
    const dt = elapsed / steps;
    let tick = this.step(dt, input);
    for (let i = 1; i < steps; i++) tick = mergeTicks(tick, this.step(dt, input));
    return tick;
  }

  step(dt: number, raw: SessionInput): SessionTick {
    // A sensor that drops out mid-reading must not turn the whole ride into NaN.
    const input = { ...raw, powerW: watts(raw.powerW), targetW: watts(raw.targetW) };
    this.track.update(this.state.riderDist);
    this.followRegion();
    const effects = this.director.effects(this.state.rideSeconds);
    // Without a target (free ride) grandma treats your own power as the target.
    const targetW = input.targetW > 0 ? input.targetW : input.powerW;
    const hasTarget = input.targetW > 0;
    // On a free ride her attacks ask for the rider's own pace of the last minute.
    const chased = this.attack.status.phase !== 'idle';
    const pace = hasTarget || input.paused ? 0 : this.pace.update(dt, input.powerW, chased);
    // Setting off again after a stop: the legs get the time to come back to the target.
    if (this.wasPaused && !input.paused) this.zone.restart();
    this.wasPaused = input.paused;
    const steady = input.paused
      ? this.state.zone
      : this.zone.update(dt, input.powerW, hasTarget ? input.targetW : chased ? pace : 0);
    // Free ride: whoever has stopped is not "riding beside her", she waits up the road.
    const stopped =
      !hasTarget &&
      this.state.rideSeconds > STOPPED_AFTER_S &&
      this.state.riderSpeed < STOPPED_MS &&
      input.powerW < STOPPED_W;
    const zone = stopped && !input.paused ? 'low' : steady;
    // A structured workout sets the pace itself: her attacks are for free rides only, and
    // one under way when a workout starts is called off.
    const attacks = input.attacks !== false;
    const attack = input.paused
      ? NO_ATTACK
      : this.attack.update(
          dt,
          this.state.rideSeconds,
          zone,
          attacks && (hasTarget || pace > 0),
          leadOf(this.state),
        );
    this.state = stepRace(
      this.state,
      dt,
      { ...input, targetW },
      {
        track: this.track,
        rider: this.rider,
        effects,
        surfaceAt: (d) => this.surfaceAt(d),
        leadOverride: attack.lead,
        attackRockets: attack.rockets,
        zone,
      },
    );
    // Caught: she is beside you again, and "back together" must not talk over the medal.
    if (attack.caught) this.state = { ...this.state, apart: false, justRegrouped: false };
    if (!input.paused) this.streak.update(dt, zone);
    const climb = input.paused ? null : this.timeClimbs();
    const climbFinished = climb && climb !== 'started' ? climb : null;
    this.tally.attack(attack);
    const duel = input.paused ? null : this.followGhost();
    const startedEvents = input.paused
      ? []
      : this.director.update(this.state.rideSeconds, {
          gradient: this.track.gradientAt(this.state.riderDist),
          gap: -leadOf(this.state),
          speed: this.state.riderSpeed,
        });
    return {
      race: this.state,
      events: this.director.activeEvents,
      startedEvents,
      surface: this.surfaceAt(this.state.riderDist),
      play: {
        attackStarted: attack.started,
        attackCaught: attack.caught,
        attackEscaped: attack.escaped,
        climbStarted: climb === 'started',
        climbFinished,
        ghostPassed: duel === 'passed',
        ghostLost: duel === 'lost',
        ghostParted: duel === 'parted',
      },
      attack: this.attack.status,
      ghostGap: this.ghostGap(),
    };
  }

  /** Picks the road at the junction ahead (index in its options, left to right). */
  choose(index: number): void {
    this.track.choose(index);
  }

  /** A road just became part of the ride: the ghost remembers it, its climbs are timed too. */
  private addRoad(leg: Leg): void {
    this.ghosts.road(legKey(leg), leg.start + leg.length);
    leg.climbs.forEach((c, i) => {
      // A famous climb keeps its best time under its own name, whatever road leads to it.
      const key = c.id ? `climb:${c.id}` : `${leg.road.id}${leg.reverse ? '<' : '>'}${i}`;
      const climb = { ...c, start: c.start + leg.start, end: c.end + leg.start };
      this.climbs.push(climb);
      this.climbKeys.push(key);
      this.climbTimer.add(climb, this.records?.byKey?.[key] ?? null);
    });
  }

  /** Counts the kilometres of each region, and lets the region's own events happen. */
  private followRegion(): void {
    const region = this.track.regionAt(this.state.riderDist);
    this.tally.ride(region, this.state.totalDistance - this.countedTo);
    this.countedTo = this.state.totalDistance;
    if (region === this.regionNow) return;
    this.regionNow = region;
    this.director.setPool(REGIONS[region].events);
  }

  private timeClimbs(): ClimbResult | 'started' | null {
    const result = this.climbTimer.update(this.state.rideSeconds, this.state.riderDist);
    if (result && result !== 'started') this.tally.summit(this.climbs[result.index].id);
    if (result && result !== 'started' && result.record) {
      // The first time up only sets the reference: a record needs a time to beat.
      if (result.previousBest !== null) this.tally.climbRecords++;
      if (this.records)
        this.records.byKey = {
          ...this.records.byKey,
          [this.climbKeys[result.index]]: Math.round(result.seconds * 10) / 10,
        };
      this.saveRecords();
    }
    return result;
  }

  private followGhost(): GhostMoment | null {
    return this.ghosts.follow(this.state.rideSeconds, this.state.totalDistance);
  }

  /** Metres your ghost is ahead of you right now (null: no duel, see `GhostRace.gap`). */
  private ghostGap(): number | null {
    return this.ghosts.gap(this.state.rideSeconds, this.state.totalDistance);
  }

  /**
   * Call when the ride ends, and now and then during it (a closed tab never says goodbye):
   * the ride becomes the ghost of the next ones from this start once it has beaten the ghost
   * it started against (see `beatsGhost`).
   */
  finish(): void {
    if (!this.records) return;
    const ghost = this.ghosts.keep();
    if (ghost === null) return;
    keepGhost(this.records, this.ghostKey, ghost);
    this.saveRecords();
  }

  private saveRecords(): void {
    if (this.records) this.store?.save(WORLD_RECORDS, this.records);
  }

  recap(): RideRecap {
    const s = this.state;
    return {
      mapId: this.track.start.region,
      regions: { ...this.tally.regionKm },
      rideSeconds: s.rideSeconds,
      distanceKm: s.totalDistance / 1000,
      climbed: s.climbed,
      togetherPct: togetherPct(s),
      attacksCaught: this.tally.attacksCaught,
      attacks: this.tally.attacks,
      bestStreak: this.streak.best,
      climbRecords: this.tally.climbRecords,
      summits: [...this.tally.summits],
      ghostLead: this.ghosts.lead,
      laps: 0,
      ghostBeaten: this.ghosts.beaten,
    };
  }

  /** The ride as it stands, to come back to after a reload (see `ride-checkpoint.ts`). */
  checkpoint(): SessionCheckpoint {
    return {
      route: routeCheckpoint(this.track),
      race: raceCheckpoint(this.state),
      tally: this.tally.checkpoint(this.attack.status.phase !== 'idle'),
      streak: { seconds: this.streak.seconds, best: this.streak.best },
      climb: this.climbTimer.running,
      ghost: this.ghosts.checkpoint(),
    };
  }

  /**
   * Goes on from a checkpoint, on a session just started from the same place (see
   * `resumeRide`). False when it cannot be (a road of it is gone): the session is no use.
   */
  restore(saved: SessionCheckpoint): boolean {
    const race = saved.race;
    this.ghosts.resume(saved.ghost);
    this.track.follow(this.ghosts.ghost?.roads);
    if (!replayRoads(this.track, saved.route) || race.riderDist >= this.track.junction.at)
      return false;
    this.state = raceFrom(race);
    this.track.update(race.riderDist);
    this.tally.resume(saved.tally);
    Object.assign(this.streak, saved.streak);
    this.climbTimer.resume(saved.climb, race.riderDist);
    this.countedTo = race.totalDistance;
    this.regionNow = this.track.regionAt(race.riderDist);
    this.director.setPool(REGIONS[this.regionNow].events);
    this.director.reset(race.rideSeconds);
    this.attack.resume(race.rideSeconds);
    return true;
  }

  /** Forces an event right now (used for the first ride's warm welcome and by tests). */
  trigger(kind: EventKind): ActiveEvent {
    return this.director.start(kind, this.state.rideSeconds);
  }

  surfaceAt(distance: number): number {
    const leg = this.track.legAt(distance);
    const d = distance - leg.start;
    return leg.cobbles.some(([a, b]) => d >= a && d <= b) ? 2.2 : 1;
  }

  snapshot(): HudSnapshot {
    const s = this.state;
    return {
      zone: s.zone,
      mood: s.mood,
      lead: leadOf(s),
      speedKmh: s.riderSpeed * 3.6,
      distanceKm: s.totalDistance / 1000,
      gradientPct: this.track.gradientAt(s.riderDist) * 100,
      altitude: this.track.elevationAt(s.riderDist),
      grandmaAltitude: this.track.elevationAt(s.grandmaDist),
      climbed: s.climbed,
      inZoneSeconds: s.inZoneSeconds,
      togetherSeconds: s.togetherSeconds,
      togetherPct: togetherPct(s),
      rideSeconds: s.rideSeconds,
      riderDist: s.riderDist,
      grandmaDist: s.grandmaDist,
      toSummit: this.summit.ahead(s.riderDist),
      attack: this.attack.status,
      climb: this.climbTimer.status(s.rideSeconds, s.riderDist),
      ghost: this.ghostStatus(),
      region: this.regionNow,
    };
  }

  private ghostStatus(): GhostStatus | null {
    const gap = this.ghostGap();
    if (gap === null) return null;
    const lapDistance = Math.max(0, this.state.riderDist + gap);
    return { gap, lapDistance, altitude: this.track.elevationAt(lapDistance) };
  }
}
