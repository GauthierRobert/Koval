import { ClubRaceGoalResponse } from '../../../../../../models/club.model';

export type RacePriority = 'A' | 'B' | 'C';
export type SportIconKey = 'CYCLING' | 'RUNNING' | 'SWIMMING' | 'BRICK';

/** A club race goal with the date facts every view needs, computed once. */
export interface RaceRow {
  key: string;
  goal: ClubRaceGoalResponse;
  date: Date | null;
  daysUntil: number | null;
  isPast: boolean;
  /** Highest priority any member gave this race. */
  topPriority: RacePriority;
  /** Sport key understood by `app-sport-icon` (triathlon shows as multisport); null = no icon. */
  iconSport: SportIconKey | null;
}

/** One month of the season board. */
export interface SeasonMonth {
  key: string;
  date: Date;
  isCurrent: boolean;
  races: RaceRow[];
}

const DAY_MS = 86_400_000;

export function rowKey(goal: ClubRaceGoalResponse): string {
  return goal.raceId ?? `${goal.title}|${goal.raceDate ?? ''}`;
}

export function parseRaceDate(raw: string | undefined | null): Date | null {
  if (!raw) return null;
  const d = new Date(raw + 'T00:00:00');
  return isNaN(d.getTime()) ? null : d;
}

export function topPriority(goal: ClubRaceGoalResponse): RacePriority {
  if (goal.participants.some((p) => p.priority === 'A')) return 'A';
  if (goal.participants.some((p) => p.priority === 'B')) return 'B';
  return 'C';
}

function iconSport(sport: string): SportIconKey | null {
  if (sport === 'TRIATHLON' || sport === 'BRICK') return 'BRICK';
  if (sport === 'CYCLING' || sport === 'RUNNING' || sport === 'SWIMMING') return sport;
  return null;
}

export function toRaceRows(goals: ClubRaceGoalResponse[], now = new Date()): RaceRow[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return goals
    .map((goal) => {
      const date = parseRaceDate(goal.raceDate);
      const daysUntil = date ? Math.round((date.getTime() - today) / DAY_MS) : null;
      return {
        key: rowKey(goal),
        goal,
        date,
        daysUntil,
        isPast: daysUntil !== null && daysUntil < 0,
        topPriority: topPriority(goal),
        iconSport: iconSport(goal.sport),
      };
    })
    .sort((a, b) => (a.date?.getTime() ?? Infinity) - (b.date?.getTime() ?? Infinity));
}

/** Twelve months from November of `seasonStartYear`, each holding its races (dated rows only). */
export function toSeasonMonths(
  rows: RaceRow[],
  seasonStartYear: number,
  now = new Date(),
): SeasonMonth[] {
  return Array.from({ length: 12 }, (_, i) => {
    const date = new Date(seasonStartYear, 10 + i, 1);
    return {
      key: `${date.getFullYear()}-${date.getMonth()}`,
      date,
      isCurrent: date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth(),
      races: rows.filter(
        (r) =>
          r.date !== null &&
          r.date.getFullYear() === date.getFullYear() &&
          r.date.getMonth() === date.getMonth(),
      ),
    };
  });
}

/** A finish time as `1:45:00` or `45:30`: hours optional, minutes and seconds below 60. */
export function isTargetTime(text: string): boolean {
  return /^(\d{1,2}:)?[0-5]?\d:[0-5]\d$/.test(text.trim());
}
