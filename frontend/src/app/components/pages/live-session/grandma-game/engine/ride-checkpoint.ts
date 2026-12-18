/**
 * A ride as it stands, small enough to be written beside the workout's own checkpoint every
 * few seconds: after a reload (or a crash) the game comes back where it was, on the same
 * roads, with its distance, its time, grandma where she was and what the ride had earned.
 * Kept with the workout's checkpoint, so it lives exactly as long: gone once the ride is
 * saved or discarded.
 *
 * What is read back is checked field by field: a checkpoint of another shape (an older
 * version, a hand-edited storage) is no checkpoint, and the ride starts afresh.
 */
import type { BadgeId } from './career';
import type { GhostCurve } from './ghost-ride';
import { isGhostCurve } from './ghost-ride';
import { initialRaceState, MAX_LAG, MAX_LEAD } from './grandma-race';
import type { GrandmaMood, PowerZone, RaceState } from './grandma-race';
import type { RideRecap } from './session-types';
import { legKey, LOCK_M, RouteStart, WorldRoute } from './world-route';

/** Bumped when the shape changes: an older checkpoint is then left alone. */
export const CHECKPOINT_VERSION = 1;

/** The way through the world: the start, every road taken, and the pick at the junction ahead. */
export interface RouteCheckpoint {
  start: string;
  /** `legKey`s in the order ridden; the first is the road the ride left the start by. */
  roads: string[];
  /** The road picked at the open junction (null: none yet), and whether the rider picked it. */
  pick: string | null;
  byUser: boolean;
}

export type RaceCheckpoint = Pick<
  RaceState,
  | 'riderDist'
  | 'grandmaDist'
  | 'inZoneSeconds'
  | 'togetherSeconds'
  | 'chaseSeconds'
  | 'rideSeconds'
  | 'totalDistance'
  | 'climbed'
  | 'zone'
  | 'mood'
  | 'apart'
>;

/** What the ride has counted so far, for its recap. */
export interface TallyCheckpoint {
  attacks: number;
  attacksCaught: number;
  climbRecords: number;
  summits: string[];
  regionKm: Record<string, number>;
}

export interface GhostCheckpoint {
  /** The ride's own curve so far (see `GhostCurve.dist`). */
  dist: number[];
  lead: number | null;
  beaten: boolean;
  saved: boolean;
  parted: boolean;
  /**
   * The ghost the ride started against (null: there was none). Kept here because the ride
   * takes its place in the records as soon as it beats it.
   */
  rival: GhostCurve | null;
}

export interface SessionCheckpoint {
  route: RouteCheckpoint;
  race: RaceCheckpoint;
  tally: TallyCheckpoint;
  streak: { seconds: number; best: number };
  /** The timed climb being ridden: its place among the ride's climbs, and when it began. */
  climb: { index: number; startedAt: number } | null;
  ghost: GhostCheckpoint;
}

/** Where the career stands with this ride: what of it is already counted. */
export interface CareerCheckpoint {
  last: RideRecap | null;
  counted: boolean;
  badges: BadgeId[];
  startLevel: number;
}

export interface RideCheckpoint {
  v: number;
  session: SessionCheckpoint;
  career: CareerCheckpoint;
}

const ZONES: readonly PowerZone[] = ['low', 'close', 'zone', 'over'];
const MOODS: readonly GrandmaMood[] = ['together', 'encouraging', 'waiting', 'boosting'];

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
/** A count, a distance, a time: finite and not negative. */
const isAmount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isStrings = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((s) => typeof s === 'string');
const allAmounts = (o: Record<string, unknown>, keys: readonly string[]) =>
  keys.every((k) => isAmount(o[k]));

function isRoute(v: unknown): v is RouteCheckpoint {
  return (
    isObject(v) &&
    typeof v['start'] === 'string' &&
    isStrings(v['roads']) &&
    v['roads'].length > 0 &&
    (v['pick'] === null || typeof v['pick'] === 'string') &&
    typeof v['byUser'] === 'boolean'
  );
}

function isRace(v: unknown): v is RaceCheckpoint {
  const amounts = ['riderDist', 'inZoneSeconds', 'togetherSeconds', 'chaseSeconds', 'rideSeconds'];
  return (
    isObject(v) &&
    allAmounts(v, [...amounts, 'totalDistance', 'climbed']) &&
    typeof v['grandmaDist'] === 'number' &&
    Number.isFinite(v['grandmaDist']) &&
    ZONES.includes(v['zone'] as PowerZone) &&
    MOODS.includes(v['mood'] as GrandmaMood) &&
    typeof v['apart'] === 'boolean'
  );
}

function isTally(v: unknown): v is TallyCheckpoint {
  return (
    isObject(v) &&
    allAmounts(v, ['attacks', 'attacksCaught', 'climbRecords']) &&
    isStrings(v['summits']) &&
    isObject(v['regionKm']) &&
    Object.values(v['regionKm']).every(isAmount)
  );
}

function isGhost(v: unknown): v is GhostCheckpoint {
  return (
    isObject(v) &&
    Array.isArray(v['dist']) &&
    v['dist'].length > 0 &&
    v['dist'].every(isAmount) &&
    (v['lead'] === null || (typeof v['lead'] === 'number' && Number.isFinite(v['lead']))) &&
    ['beaten', 'saved', 'parted'].every((k) => typeof v[k] === 'boolean') &&
    (v['rival'] === null || isGhostCurve(v['rival']))
  );
}

function isSession(v: unknown): v is SessionCheckpoint {
  if (!isObject(v)) return false;
  const { streak, climb } = v;
  return (
    isRoute(v['route']) &&
    isRace(v['race']) &&
    isTally(v['tally']) &&
    isObject(streak) &&
    allAmounts(streak, ['seconds', 'best']) &&
    (climb === null || (isObject(climb) && allAmounts(climb, ['index', 'startedAt']))) &&
    isGhost(v['ghost'])
  );
}

/** The figures of a recap the career counts from: all there, all numbers. */
export function isRecap(v: unknown): v is RideRecap {
  return (
    isObject(v) &&
    typeof v['mapId'] === 'string' &&
    allAmounts(v, ['rideSeconds', 'distanceKm', 'climbed', 'togetherPct', 'attacksCaught']) &&
    allAmounts(v, ['attacks', 'bestStreak', 'climbRecords', 'laps']) &&
    isObject(v['regions']) &&
    Object.values(v['regions']).every(isAmount) &&
    isStrings(v['summits']) &&
    typeof v['ghostBeaten'] === 'boolean'
  );
}

function isCareer(v: unknown): v is CareerCheckpoint {
  return (
    isObject(v) &&
    (v['last'] === null || isRecap(v['last'])) &&
    typeof v['counted'] === 'boolean' &&
    isStrings(v['badges']) &&
    isAmount(v['startLevel'])
  );
}

/** `raw` when it is a ride's checkpoint of this version, whole and sound; else null. */
export function readRideCheckpoint(raw: unknown): RideCheckpoint | null {
  if (!isObject(raw) || raw['v'] !== CHECKPOINT_VERSION) return null;
  return isSession(raw['session']) && isCareer(raw['career']) ? (raw as never) : null;
}

/** The numbers of the race to come back to; the speeds are not kept: the ride sets off again. */
export function raceCheckpoint(s: RaceState): RaceCheckpoint {
  return {
    riderDist: s.riderDist,
    grandmaDist: s.grandmaDist,
    inZoneSeconds: s.inZoneSeconds,
    togetherSeconds: s.togetherSeconds,
    chaseSeconds: s.chaseSeconds,
    rideSeconds: s.rideSeconds,
    totalDistance: s.totalDistance,
    climbed: s.climbed,
    zone: s.zone,
    mood: s.mood,
    apart: s.apart,
  };
}

/** The race picked up again: grandma where she was, within what the rules allow her. */
export function raceFrom(saved: RaceCheckpoint): RaceState {
  const lead = Math.min(MAX_LEAD, Math.max(-MAX_LAG, saved.grandmaDist - saved.riderDist));
  return { ...initialRaceState(), ...saved, grandmaDist: saved.riderDist + lead };
}

/** The roads made final so far and the pick at the junction ahead: enough to take them again. */
export function routeCheckpoint(route: WorldRoute): RouteCheckpoint {
  const j = route.junction;
  return {
    start: route.start.id,
    roads: [...route.roads],
    pick: legKey(j.options[j.chosen]),
    byUser: j.byUser,
  };
}

/** Where the ride of a checkpoint started: the place and the first road taken from it. */
export function startOf(saved: RouteCheckpoint): RouteStart {
  return { node: saved.start, road: saved.roads[0].slice(0, -1) };
}

/**
 * Takes the roads of a checkpoint again on a route just started from the same place. False
 * when one of them is not there (the world has changed since): the route is then of no use.
 */
export function replayRoads(route: WorldRoute, saved: RouteCheckpoint): boolean {
  const take = (key: string, byUser: boolean) => {
    const index = route.junction.options.findIndex((o) => legKey(o) === key);
    if (index >= 0) route.choose(index, byUser);
    return index >= 0;
  };
  if (route.start.id !== saved.start || route.roads[0] !== saved.roads[0]) return false;
  for (const key of saved.roads.slice(1)) {
    if (!take(key, true)) return false;
    // Makes the road final and opens the junction at its end.
    route.update(route.junction.at - LOCK_M);
  }
  // The pick at the junction ahead was not final yet: without it, another is as good.
  if (saved.pick !== null) take(saved.pick, saved.byUser);
  return true;
}
