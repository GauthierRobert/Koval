import type { UiIconName } from '../../../../shared/icon/ui-icon.shapes';
import { challengeOf, ChallengeState, dayKey, weekIndex } from './daily-challenge';
import type { RideRecap } from './game-session';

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
  | 'sweetTooth'
  | 'cookieFactory'
  | 'catcher'
  | 'onARoll'
  | 'metronome'
  | 'summitQueen'
  | 'ghostBuster'
  | 'globetrotter'
  | 'allWeather'
  | 'inseparable'
  | 'longHaul';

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
  cookies: number;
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
  /** Badge → when it was won (epoch ms). */
  badges: Partial<Record<BadgeId, number>>;
  /** Weeks in a row with a ride, up to `lastWeek` (see `liveWeekStreak`). */
  weekStreak: number;
  lastWeek: number;
  /** The challenge of the last day ridden. */
  challenge?: ChallengeState;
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
  { id: 'sweetTooth', icon: 'espresso', progress: (c) => towards(c.cookies, 100) },
  { id: 'cookieFactory', icon: 'espresso', progress: (c) => towards(c.cookies, 1000) },
  { id: 'catcher', icon: 'rocket', progress: (c) => towards(c.attacksCaught, 10) },
  { id: 'onARoll', icon: 'sparkles', progress: (c) => towards(c.bestStreak, 150) },
  { id: 'metronome', icon: 'metronome', progress: (c) => towards(c.bestStreak, 600) },
  { id: 'summitQueen', icon: 'medal', progress: (c) => towards(c.climbRecords, 5) },
  { id: 'ghostBuster', icon: 'ghost', progress: (c) => towards(c.ghostsBeaten, 1) },
  {
    id: 'globetrotter',
    icon: 'flag',
    progress: (c, routes) =>
      towards(routes.filter((id) => (c.routes[id]?.laps ?? 0) > 0).length, routes.length),
  },
  {
    id: 'allWeather',
    icon: 'cloud-sun',
    progress: (c) => towards(c.ambiances.length, AMBIANCE_COUNT),
  },
  { id: 'inseparable', icon: 'users', progress: (c) => towards(c.bestTogether, 90) },
  { id: 'longHaul', icon: 'timer', progress: (c) => towards(c.longestRide, 3600) },
];

export function emptyCareer(cookies = 0): Career {
  return {
    rides: 0,
    seconds: 0,
    km: 0,
    climbed: 0,
    cookies,
    attacksCaught: 0,
    climbRecords: 0,
    ghostsBeaten: 0,
    bestStreak: 0,
    longestRide: 0,
    bestTogether: 0,
    routes: {},
    ambiances: [],
    badges: {},
    weekStreak: 0,
    lastWeek: 0,
  };
}

/** Experience: every kilometre, metre climbed, minute and cookie counts, badges most. */
export function experience(career: Career): number {
  return Math.floor(
    career.km * 10 +
      career.climbed * 0.1 +
      career.seconds / 60 +
      career.cookies +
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
    const delta = (pick: (r: RideRecap) => number) =>
      Math.max(0, pick(recap) - (last ? pick(last) : 0));
    const route = (c.routes[recap.mapId] ??= { rides: 0, laps: 0, km: 0 });
    const km = delta((r) => r.distanceKm);
    c.seconds += delta((r) => r.rideSeconds);
    c.km += km;
    route.km += km;
    route.laps += delta((r) => r.laps);
    c.climbed += delta((r) => r.climbed);
    c.cookies += delta((r) => r.cookies);
    c.attacksCaught += delta((r) => r.attacksCaught);
    c.climbRecords += delta((r) => r.climbRecords);
    if (recap.ghostBeaten && !last?.ghostBeaten) c.ghostsBeaten++;
    c.bestStreak = Math.max(c.bestStreak, recap.bestStreak);
    c.longestRide = Math.max(c.longestRide, recap.rideSeconds);
    if (recap.rideSeconds >= TOGETHER_MIN_S)
      c.bestTogether = Math.max(c.bestTogether, recap.togetherPct);
    if (!this.counted && recap.rideSeconds >= RIDE_MIN_S) {
      this.counted = true;
      c.rides++;
      route.rides++;
      if (!c.ambiances.includes(this.ambiance)) c.ambiances.push(this.ambiance);
      this.countWeek();
    }
    this.followChallenge(recap);
    this.last = recap;
    return this.award();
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
  'cookies',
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
export function sanitizeCareer(raw: unknown, cookies = 0): Career {
  const career = emptyCareer(cookies);
  if (!raw || typeof raw !== 'object') return career;
  const saved = raw as Partial<Career>;
  const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
  for (const key of COUNTERS) career[key] = count(saved[key]);
  // The jar may hold cookies from before careers existed.
  career.cookies = Math.max(career.cookies, cookies);
  if (saved.routes && typeof saved.routes === 'object')
    for (const [id, r] of Object.entries(saved.routes))
      if (r && typeof r === 'object')
        career.routes[id] = { rides: count(r.rides), laps: count(r.laps), km: count(r.km) };
  if (Array.isArray(saved.ambiances))
    career.ambiances = [...new Set(saved.ambiances.filter((a) => typeof a === 'string'))];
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

/** `cookies`: the jar's lifetime total, for careers started before they were recorded. */
export function localCareerStore(cookies = 0): CareerStore {
  return {
    load: () => {
      try {
        return sanitizeCareer(JSON.parse(localStorage.getItem(KEY) ?? 'null'), cookies);
      } catch {
        return emptyCareer(cookies);
      }
    },
    save: (career) => {
      try {
        localStorage.setItem(KEY, JSON.stringify(career));
      } catch {
        // Private mode or storage full: the career just does not grow.
      }
    },
  };
}
