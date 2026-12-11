import type { UiIconName } from '../../../../shared/icon/ui-icon.shapes';
import type { RideRecap } from './game-session';

/**
 * Grandma's challenge of the day: one small goal to reach within a single ride, the same
 * for everyone on a given date, worth a few cookies once.
 */
export interface Challenge {
  /** Translation key suffix: `GRANDMA_GAME.CHALLENGE_<KEY>` (the goal is written in it). */
  key: string;
  icon: UiIconName;
  goal: number;
  /** How far a ride has got, in the goal's unit. */
  value: (recap: RideRecap) => number;
}

/** Cookies won for the challenge of the day. */
export const CHALLENGE_REWARD = 10;

export const CHALLENGES: readonly Challenge[] = [
  { key: 'DISTANCE', icon: 'route', goal: 15, value: (r) => r.distanceKm },
  { key: 'COOKIES', icon: 'espresso', goal: 25, value: (r) => r.cookies },
  { key: 'STREAK', icon: 'sparkles', goal: 300, value: (r) => r.bestStreak },
  {
    key: 'TOGETHER',
    icon: 'users',
    goal: 20,
    // Minutes beside grandma.
    value: (r) => (r.rideSeconds * r.togetherPct) / 100 / 60,
  },
  { key: 'CLIMB', icon: 'mountain', goal: 200, value: (r) => r.climbed },
  { key: 'ATTACK', icon: 'rocket', goal: 2, value: (r) => r.attacksCaught },
  { key: 'TIME', icon: 'timer', goal: 30, value: (r) => r.rideSeconds / 60 },
];

/** Where the rider stands on a day's challenge. */
export interface ChallengeState {
  /** Local date, `YYYY-MM-DD`. */
  day: string;
  /** Best value reached by one ride that day. */
  best: number;
  done: boolean;
}

/** The rider's own calendar day. */
export function dayKey(date: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function challengeOf(day: string): Challenge {
  let hash = 0;
  for (let i = 0; i < day.length; i++) hash = (hash * 31 + day.charCodeAt(i)) >>> 0;
  return CHALLENGES[hash % CHALLENGES.length];
}

/** Monday-based week number since 1970, in the rider's time zone. */
export function weekIndex(date: Date): number {
  const localDay = Math.floor((date.getTime() - date.getTimezoneOffset() * 60000) / 86400000);
  // 1 January 1970 was a Thursday.
  return Math.floor((localDay + 3) / 7);
}

/**
 * Weeks in a row with a ride, as of `date`: a streak whose last ride is older than last
 * week is over.
 */
export function liveWeekStreak(weekStreak: number, lastWeek: number, date: Date): number {
  return weekIndex(date) - lastWeek <= 1 ? weekStreak : 0;
}
