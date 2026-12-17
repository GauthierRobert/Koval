import { RiderBody } from './cycling-physics';
import { AttackDirector, AttackUpdate } from './grandma-attack';
import { initialRaceState, leadOf, RaceState, stepRace } from './grandma-race';
import { ActiveEvent, EventDirector, EventKind } from './race-events';
import { REGIONS } from '../maps/world/world-regions';
import type { MonumentClimbId } from '../maps/world/monument-climbs';
import type { RegionId } from '../maps/world/world-types';
import { Climb, ClimbResult, ClimbTimer } from './climb-segments';
import { beatsGhost, GhostCurve, ghostDistanceAt, GhostDuel, GhostRecorder } from './ghost-ride';
import { keepGhost, RecordStore, RouteRecords } from './ride-records';
import {
  GhostStatus,
  HudSnapshot,
  mergeTicks,
  RideRecap,
  SessionInput,
  SessionTick,
} from './session-types';
import { SteadyZone } from './steady-zone';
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
  PlayEvents,
  RideRecap,
  SessionInput,
  SessionTick,
} from './session-types';

const NO_ATTACK: AttackUpdate = {
  lead: null,
  rockets: false,
  started: false,
  caught: false,
  escaped: false,
  calledOff: false,
};

/** Share of the ride spent beside her, percent: the time she attacks is hers, not counted. */
function togetherPct(s: RaceState): number {
  const riding = s.rideSeconds - s.chaseSeconds;
  return riding > 0 ? Math.min(100, Math.round((s.togetherSeconds / riding) * 100)) : 0;
}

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
  private readonly records?: RouteRecords;
  private readonly recorder = new GhostRecorder();
  private readonly duel = new GhostDuel();
  /** The start the ghost belongs to: the place and the first road taken from it. */
  private readonly ghostKey: string;
  /** The ghost raced on this ride: the one stored when it started, whatever is saved since. */
  private readonly ghost?: GhostCurve;
  private ghostLead: number | null = null;
  private ghostBeaten = false;
  /** This ride has been saved as the ghost (it may lose the place again before it ends). */
  private ghostSaved = false;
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
    this.track = new WorldRoute(start, seed, (leg) => this.addClimbs(leg));
    this.ghostKey = `${this.track.start.id}>${this.track.legAt(0).road.id}`;
    this.ghost = this.records?.ghosts?.[this.ghostKey];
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
    const zone = input.paused ? this.state.zone : this.zone.update(dt, input.powerW, input.targetW);
    const attack = input.paused
      ? NO_ATTACK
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
        zone,
      },
    );
    // Caught: she is beside you again, and "back together" must not talk over the medal.
    if (attack.caught) this.state = { ...this.state, apart: false, justRegrouped: false };
    if (!input.paused) this.streak.update(dt, zone, hasTarget);
    const climb = input.paused ? null : this.timeClimbs();
    const climbFinished = climb && climb !== 'started' ? climb : null;
    if (attack.started) this.attacks++;
    if (attack.calledOff) this.attacks--;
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
   * the ride becomes the ghost of the next ones from this start while it beats the ghost it
   * started against. A ride saved early that falls behind later gives the place back.
   */
  finish(): void {
    if (!this.records) return;
    const curve = this.recorder.curve;
    const beats = beatsGhost(curve, this.ghost);
    if (!beats && !this.ghostSaved) return;
    keepGhost(
      this.records,
      this.ghostKey,
      beats ? { step: curve.step, dist: [...curve.dist] } : this.ghost,
    );
    this.ghostSaved = beats;
    this.ghostBeaten = beats && !!this.ghost;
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
      togetherPct: togetherPct(s),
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
