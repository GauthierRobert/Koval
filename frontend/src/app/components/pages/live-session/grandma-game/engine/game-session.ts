import { RiderBody } from './cycling-physics';
import { AttackDirector } from './grandma-attack';
import { initialRaceState, leadOf, powerZone, RaceState, stepRace } from './grandma-race';
import { ActiveEvent, EventDirector, EventKind } from './race-events';
import { REGIONS } from '../maps/world/world-regions';
import type { MonumentClimbId } from '../maps/world/monument-climbs';
import type { RegionId } from '../maps/world/world-types';
import { Climb, ClimbResult, ClimbTimer } from './climb-segments';
import { beatsGhost, GhostCurve, ghostDistanceAt, GhostDuel, GhostRecorder } from './ghost-ride';
import { RecordStore, RouteRecords } from './ride-records';
import {
  GhostStatus,
  HudSnapshot,
  mergeTicks,
  RideRecap,
  SessionInput,
  SessionTick,
} from './session-types';
import { SummitFinder } from './summit-finder';
import { Leg, RouteStart, WorldRoute } from './world-route';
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
  LapResult,
  PlayEvents,
  RideRecap,
  SessionInput,
  SessionTick,
} from './session-types';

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
  private readonly records?: RouteRecords;
  private readonly recorder = new GhostRecorder();
  private readonly duel = new GhostDuel();
  /** The ghost raced on this ride: the one stored when it started, whatever is saved since. */
  private readonly ghost?: GhostCurve;
  private ghostLead: number | null = null;
  private ghostBeaten = false;
  private attacks = 0;
  private attacksCaught = 0;
  private climbRecords = 0;
  private readonly summits: MonumentClimbId[] = [];
  private readonly summit: SummitFinder;
  /** Kilometres per region, the region under the wheels, and the distance counted so far. */
  private readonly regionKm: Partial<Record<RegionId, number>> = {};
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
    this.ghost = this.records?.ghost;
    this.track = new WorldRoute(start, seed, (leg) => this.addClimbs(leg));
    this.summit = new SummitFinder(this.track);
    this.regionNow = this.track.start.region;
    this.director = new EventDirector(REGIONS[this.regionNow].events, seed);
    this.attack = new AttackDirector(seed ^ 0x5bd1e995);
    const mass =
      (riderMassKg && riderMassKg > 35 && riderMassKg < 200 ? riderMassKg : DEFAULT_MASS) +
      BIKE_MASS;
    this.rider = { massKg: mass, cda: 0.32, crr: 0.004 };
  }

  /** True when this ride races a ghost: the scene then builds its rider. */
  get hasGhost(): boolean {
    return !!this.ghost;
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

  step(dt: number, input: SessionInput): SessionTick {
    this.track.update(this.state.riderDist);
    this.followRegion();
    const effects = this.director.effects(this.state.rideSeconds);
    // Without a target (free ride) grandma treats your own power as the target.
    const targetW = input.targetW > 0 ? input.targetW : input.powerW;
    const hasTarget = input.targetW > 0;
    const zone = powerZone(input.powerW, targetW);
    const attack = input.paused
      ? { lead: null, rockets: false, started: false, caught: false, escaped: false }
      : this.attack.update(dt, this.state.rideSeconds, zone, hasTarget, leadOf(this.state));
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
      },
    );
    if (!input.paused) this.streak.update(dt, zone, hasTarget);
    const climb = input.paused ? null : this.timeClimbs();
    const climbFinished = climb && climb !== 'started' ? climb : null;
    if (attack.started) this.attacks++;
    if (attack.caught) this.attacksCaught++;
    const duel = input.paused ? null : this.followGhost();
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
      play: {
        attackStarted: attack.started,
        attackCaught: attack.caught,
        attackEscaped: attack.escaped,
        climbStarted: climb === 'started',
        climbFinished,
        ghostPassed: duel === 'passed',
        ghostLost: duel === 'lost',
        lapFinished: null,
      },
      attack: this.attack.status,
      ghostGap: this.ghostGap(),
    };
  }

  /** Picks the road at the junction ahead (index in its options, left to right). */
  choose(index: number): void {
    this.track.choose(index);
  }

  /** A road just became part of the ride: its climbs are timed too. */
  private addClimbs(leg: Leg): void {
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
    const moved = this.state.totalDistance - this.countedTo;
    this.countedTo = this.state.totalDistance;
    if (moved > 0) this.regionKm[region] = (this.regionKm[region] ?? 0) + moved / 1000;
    if (region === this.regionNow) return;
    this.regionNow = region;
    this.director.setPool(REGIONS[region].events);
  }

  private timeClimbs(): ClimbResult | 'started' | null {
    const result = this.climbTimer.update(this.state.rideSeconds, this.state.riderDist);
    if (result && result !== 'started') this.reachSummit(this.climbs[result.index].id);
    if (result && result !== 'started' && result.record) {
      // The first time up only sets the reference: a record needs a time to beat.
      if (result.previousBest !== null) this.climbRecords++;
      if (this.records)
        this.records.byKey = {
          ...this.records.byKey,
          [this.climbKeys[result.index]]: Math.round(result.seconds * 10) / 10,
        };
      this.saveRecords();
    }
    return result;
  }

  private reachSummit(id: MonumentClimbId | undefined): void {
    if (id && !this.summits.includes(id)) this.summits.push(id);
  }

  private followGhost(): 'passed' | 'lost' | null {
    this.recorder.sample(this.state.rideSeconds, this.state.totalDistance);
    const gap = this.ghostGap();
    // Kept for the recap: a ride longer than its ghost still says how the duel ended.
    if (gap !== null) this.ghostLead = -gap;
    return this.duel.update(gap);
  }

  /** Metres your ghost is ahead of you right now (null: no ghost, or its ride was over). */
  private ghostGap(): number | null {
    const ghost = this.ghost;
    if (!ghost) return null;
    const distance = ghostDistanceAt(ghost, this.state.rideSeconds);
    return distance === null ? null : distance - this.state.totalDistance;
  }

  /**
   * Call when the ride ends, and now and then during it (a closed tab never says goodbye):
   * the ride becomes the ghost of the next ones if it beats the ghost it started against.
   */
  finish(): void {
    if (!this.records || !beatsGhost(this.recorder.curve, this.ghost)) return;
    this.records.ghost = { step: this.recorder.curve.step, dist: [...this.recorder.curve.dist] };
    this.ghostBeaten = !!this.ghost;
    this.saveRecords();
  }

  private saveRecords(): void {
    if (this.records) this.store?.save(WORLD_RECORDS, this.records);
  }

  recap(): RideRecap {
    const s = this.state;
    return {
      mapId: this.track.start.region,
      regions: { ...this.regionKm },
      rideSeconds: s.rideSeconds,
      distanceKm: s.totalDistance / 1000,
      climbed: s.climbed,
      togetherPct: s.rideSeconds > 0 ? Math.round((s.togetherSeconds / s.rideSeconds) * 100) : 0,
      attacksCaught: this.attacksCaught,
      attacks: this.attacks,
      bestStreak: this.streak.best,
      climbRecords: this.climbRecords,
      summits: [...this.summits],
      ghostLead: this.ghostLead,
      laps: 0,
      ghostBeaten: this.ghostBeaten,
    };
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
      lap: s.lap,
      lapFraction: 0,
      gradientPct: this.track.gradientAt(s.riderDist) * 100,
      altitude: this.track.elevationAt(s.riderDist),
      grandmaAltitude: this.track.elevationAt(s.grandmaDist),
      climbed: s.climbed,
      inZoneSeconds: s.inZoneSeconds,
      togetherSeconds: s.togetherSeconds,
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
