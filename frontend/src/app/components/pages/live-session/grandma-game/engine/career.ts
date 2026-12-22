import type { UiIconName } from '../../../../shared/icon/ui-icon.shapes';
import { challengeOf, ChallengeState, dayKey, weekIndex } from './daily-challenge';
import { readGameItem, writeGameItem } from '../game-storage';
import { MONUMENT_CLIMB_IDS } from '../maps/world/monument-climbs';
import type { RideRecap } from './game-session';
import { isRecap } from './ride-checkpoint';
import { WONDER_IDS, WonderId } from './wonders';

/**
 * What a rider has done with grandma over all rides: totals, a level and badges. Fed with
 * the ride's recap as it grows, so nothing is lost when a tab is closed mid-ride.
 * Framework-free; kept in localStorage by `localCareerStore`.
 */

export type BadgeId =
  | 'firstRide'
  | 'regular'
  | 'devoted'
  | 'century'
  | 'grandTour'
  | 'climber'
  | 'everest'
  | 'catcher'
  | 'onARoll'
  | 'metronome'
  | 'summitQueen'
  | 'ghostBuster'
  | 'globetrotter'
  | 'firstSummit'
  | 'monuments'
  | 'allWeather'
  | 'inseparable'
  | 'longHaul'
  | 'dreamer';

/** A region counts as visited once a km has been ridden in it (or, before the world, a lap). */
export function visited(routes: Career['routes'], id: string): boolean {
  const r = routes[id];
  return !!r && (r.km >= VISITED_KM || r.laps > 0);
}
const VISITED_KM = 1;

export interface RouteCareer {
  rides: number;
  laps: number;
  km: number;
}

export interface Career {
  rides: number;
  seconds: number;
  km: number;
  climbed: number;
  attacksCaught: number;
  climbRecords: number;
  ghostsBeaten: number;
  /** Longest on-target streak of any ride, seconds. */
  bestStreak: number;
  /** Longest ride, seconds. */
  longestRide: number;
  /** Best share of a ride (20 min at least) spent beside grandma, percent. */
  bestTogether: number;
  routes: Record<string, RouteCareer>;
  /** Lights ridden under (day, dusk…). */
  ambiances: string[];
  /** Famous climbs ridden to the top. */
  summits: string[];
  /** The wonders met on the road, on any ride (see `wonders.ts`). */
  wonders: WonderId[];
  /** Badge → when it was won (epoch ms). */
  badges: Partial<Record<BadgeId, number>>;
  /** Weeks in a row with a ride, up to `lastWeek` (see `liveWeekStreak`). */
  weekStreak: number;
  lastWeek: number;
  /** The challenge of the last day ridden. */
  challenge?: ChallengeState;
  /** The ride being ridden, as last counted: one that comes back after a reload goes on from it. */
  riding?: RideRecap;
}

export interface Badge {
  id: BadgeId;
  icon: UiIconName;
  /** Progress towards the badge, 0..1 (1 = won). */
  progress: (career: Career, routeIds: readonly string[]) => number;
}

/** A ride counts once it lasted this long: opening the game by mistake is not a ride. */
export const RIDE_MIN_S = 300;
const TOGETHER_MIN_S = 1200;
/** The stored career is at most this far ahead of the checkpoint of the same ride, seconds. */
const RESUME_WITHIN_S = 60;
const AMBIANCE_COUNT = 5;

const towards = (value: number, goal: number) => Math.min(1, Math.max(0, value / goal));

export const BADGES: readonly Badge[] = [
  { id: 'firstRide', icon: 'bike', progress: (c) => towards(c.rides, 1) },
  { id: 'regular', icon: 'star', progress: (c) => towards(c.rides, 10) },
  { id: 'devoted', icon: 'heart', progress: (c) => towards(c.rides, 50) },
  { id: 'century', icon: 'flag', progress: (c) => towards(c.km, 100) },
  { id: 'grandTour', icon: 'trophy', progress: (c) => towards(c.km, 1000) },
  { id: 'climber', icon: 'mountain', progress: (c) => towards(c.climbed, 2000) },
  { id: 'everest', icon: 'mountain', progress: (c) => towards(c.climbed, 8848) },
  { id: 'catcher', icon: 'rocket', progress: (c) => towards(c.attacksCaught, 10) },
  { id: 'onARoll', icon: 'sparkles', progress: (c) => towards(c.bestStreak, 150) },
  { id: 'metronome', icon: 'metronome', progress: (c) => towards(c.bestStreak, 600) },
  { id: 'summitQueen', icon: 'medal', progress: (c) => towards(c.climbRecords, 5) },
  { id: 'ghostBuster', icon: 'ghost', progress: (c) => towards(c.ghostsBeaten, 1) },
  {
    id: 'globetrotter',
    icon: 'flag',
    progress: (c, regions) =>
      towards(regions.filter((id) => visited(c.routes, id)).length, regions.length),
  },
  { id: 'firstSummit', icon: 'mountain', progress: (c) => towards(c.summits.length, 1) },
  {
    id: 'monuments',
    icon: 'trophy',
    progress: (c) => towards(c.summits.length, MONUMENT_CLIMB_IDS.length),
  },
  {
    id: 'allWeather',
    icon: 'cloud-sun',
    progress: (c) => towards(c.ambiances.length, AMBIANCE_COUNT),
  },
  { id: 'inseparable', icon: 'users', progress: (c) => towards(c.bestTogether, 90) },
  { id: 'longHaul', icon: 'timer', progress: (c) => towards(c.longestRide, 3600) },
  {
    id: 'dreamer',
    icon: 'sparkles',
    progress: (c) => towards(c.wonders.length, WONDER_IDS.length),
  },
];

export function emptyCareer(): Career {
  return {
    rides: 0,
    seconds: 0,
    km: 0,
    climbed: 0,
    attacksCaught: 0,
    climbRecords: 0,
    ghostsBeaten: 0,
    bestStreak: 0,
    longestRide: 0,
    bestTogether: 0,
    routes: {},
    ambiances: [],
    summits: [],
    wonders: [],
    badges: {},
    weekStreak: 0,
    lastWeek: 0,
  };
}

/**
 * Experience: every minute, kilometre and metre climbed counts, badges most. Time weighs as
 * much as distance (an hour at 30 km/h earns 240 + 120): the same workout must not pay a
 * strong rider half as much again as a beginner.
 */
export function experience(career: Career): number {
  return Math.floor(
    career.km * 4 +
      career.climbed * 0.1 +
      (career.seconds / 60) * 4 +
      Object.keys(career.badges).length * 50,
  );
}

export interface Level {
  level: number;
  /** Share of the way to the next level, 0..1. */
  progress: number;
  /** Experience still needed for the next level. */
  toNext: number;
}

/** Experience needed to reach `level` (level 1 = 0): each level asks 50 more than the last. */
export function experienceFor(level: number): number {
  const n = level - 1;
  return 100 * n + 25 * n * (n - 1);
}

export function levelOf(xp: number): Level {
  let level = 1;
  while (experienceFor(level + 1) <= xp) level++;
  const from = experienceFor(level);
  const to = experienceFor(level + 1);
  return { level, progress: (xp - from) / (to - from), toNext: to - xp };
}

/** `n` when it is a gain, else 0 (less than nothing, or not a number at all). */
const more = (n: number): number => (Number.isFinite(n) && n > 0 ? n : 0);

/**
 * Adds one ride to a career as it goes: call `update` with each recap of the ride; it
 * returns the badges that recap just won.
 */
export class CareerTracker {
  private last: RideRecap | null = null;
  private counted = false;
  private challengeWon = false;

  constructor(
    readonly career: Career,
    private readonly ambiance: string,
    private readonly routeIds: readonly string[],
    private readonly now: () => number = Date.now,
  ) {}

  update(recap: RideRecap): BadgeId[] {
    const c = this.career;
    const last = this.last;
    // Back from a reload, the road counted after the checkpoint is ridden again: nothing new.
    if (last && recap.rideSeconds < last.rideSeconds) return [];
    // A figure that is not a number (a sensor gone mad) adds nothing: it must never reach
    // the totals, which a NaN would wipe when they are next read.
    const delta = (pick: (r: RideRecap) => number) => more(pick(recap) - (last ? pick(last) : 0));
    // The world is one map: the km are counted in each region they were ridden in.
    const regionOf = (id: string) => (c.routes[id] ??= { rides: 0, laps: 0, km: 0 });
    const route = regionOf(recap.mapId);
    const km = delta((r) => r.distanceKm);
    c.seconds += delta((r) => r.rideSeconds);
    c.km += km;
    const regions = Object.entries(recap.regions ?? {});
    if (!regions.length) route.km += km;
    for (const [id, regionKm] of regions)
      regionOf(id).km += more(
        (regionKm ?? 0) - (last?.regions?.[id as keyof typeof recap.regions] ?? 0),
      );
    route.laps += delta((r) => r.laps);
    c.climbed += delta((r) => r.climbed);
    c.attacksCaught += delta((r) => r.attacksCaught);
    c.climbRecords += delta((r) => r.climbRecords);
    // A ride ahead of its ghost early on can lose it again before the end.
    if (recap.ghostBeaten !== !!last?.ghostBeaten)
      c.ghostsBeaten = Math.max(0, c.ghostsBeaten + (recap.ghostBeaten ? 1 : -1));
    for (const id of recap.summits) if (!c.summits.includes(id)) c.summits.push(id);
    c.bestStreak = Math.max(c.bestStreak, more(recap.bestStreak));
    c.longestRide = Math.max(c.longestRide, more(recap.rideSeconds));
    if (recap.rideSeconds >= TOGETHER_MIN_S)
      c.bestTogether = Math.max(c.bestTogether, more(recap.togetherPct));
    if (!this.counted && recap.rideSeconds >= RIDE_MIN_S) {
      this.counted = true;
      c.rides++;
      route.rides++;
      if (!c.ambiances.includes(this.ambiance)) c.ambiances.push(this.ambiance);
      this.countWeek();
    }
    this.followChallenge(recap);
    this.last = c.riding = recap;
    return this.award();
  }

  /** What of the ride is counted so far: a ride that comes back after a reload goes on from it. */
  get counting(): { last: RideRecap | null; counted: boolean } {
    return { last: this.last, counted: this.counted };
  }

  /**
   * `from`: what was counted when the ride's checkpoint was written. The career is stored
   * more often than the checkpoint: what it counted of the ride after it is not counted again.
   */
  resume(from: { last: RideRecap | null; counted: boolean }): void {
    const stored = this.career.riding;
    const since = stored ? stored.rideSeconds - (from.last?.rideSeconds ?? 0) : -1;
    this.last = stored && since >= 0 && since < RESUME_WITHIN_S ? stored : from.last;
    this.counted = from.counted || (this.last === stored && stored!.rideSeconds >= RIDE_MIN_S);
  }

  /** True once, right after this ride reached the challenge of the day. */
  takeChallengeWin(): boolean {
    const won = this.challengeWon;
    this.challengeWon = false;
    return won;
  }

  private countWeek(): void {
    const c = this.career;
    const week = weekIndex(new Date(this.now()));
    if (week === c.lastWeek) return;
    c.weekStreak = week === c.lastWeek + 1 ? c.weekStreak + 1 : 1;
    c.lastWeek = week;
  }

  private followChallenge(recap: RideRecap): void {
    const day = dayKey(new Date(this.now()));
    const c = this.career;
    if (c.challenge?.day !== day) c.challenge = { day, best: 0, done: false };
    const challenge = challengeOf(day);
    const value = challenge.value(recap);
    c.challenge.best = Math.max(c.challenge.best, value);
    if (c.challenge.done || value < challenge.goal) return;
    c.challenge.done = true;
    this.challengeWon = true;
  }

  private award(): BadgeId[] {
    const won: BadgeId[] = [];
    for (const badge of BADGES) {
      if (this.career.badges[badge.id] || badge.progress(this.career, this.routeIds) < 1) continue;
      this.career.badges[badge.id] = this.now();
      won.push(badge.id);
    }
    return won;
  }
}

export interface CareerStore {
  load(): Career;
  save(career: Career): void;
}

const KEY = 'koval.grandmaGame.career';
const COUNTERS = [
  'rides',
  'seconds',
  'km',
  'climbed',
  'attacksCaught',
  'climbRecords',
  'ghostsBeaten',
  'bestStreak',
  'longestRide',
  'bestTogether',
  'weekStreak',
  'lastWeek',
] as const;

/** Reads a stored career, dropping anything malformed. */
export function sanitizeCareer(raw: unknown): Career {
  const career = emptyCareer();
  if (!raw || typeof raw !== 'object') return career;
  const saved = raw as Partial<Career>;
  const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
  for (const key of COUNTERS) career[key] = count(saved[key]);
  if (saved.routes && typeof saved.routes === 'object')
    for (const [id, r] of Object.entries(saved.routes))
      if (r && typeof r === 'object')
        career.routes[id] = { rides: count(r.rides), laps: count(r.laps), km: count(r.km) };
  if (isRecap(saved.riding)) career.riding = saved.riding;
  if (Array.isArray(saved.ambiances))
    career.ambiances = [...new Set(saved.ambiances.filter((a) => typeof a === 'string'))];
  if (Array.isArray(saved.summits))
    career.summits = MONUMENT_CLIMB_IDS.filter((id) => saved.summits!.includes(id));
  if (Array.isArray(saved.wonders))
    career.wonders = WONDER_IDS.filter((id) => saved.wonders!.includes(id));
  if (saved.badges && typeof saved.badges === 'object')
    for (const badge of BADGES) {
      const at = count(saved.badges[badge.id]);
      if (at) career.badges[badge.id] = at;
    }
  const challenge = saved.challenge;
  if (challenge && typeof challenge.day === 'string')
    career.challenge = { day: challenge.day, best: count(challenge.best), done: !!challenge.done };
  return career;
}

export function localCareerStore(): CareerStore {
  return {
    load: () => {
      try {
        return sanitizeCareer(JSON.parse(readGameItem(KEY) ?? 'null'));
      } catch {
        return emptyCareer();
      }
    },
    save: (career) => writeGameItem(KEY, JSON.stringify(career)),
  };
}
