import { DistanceCategory, RaceMapPin } from '../../../../services/race.service';

/**
 * Whether an athlete starting today still has time to train for a race:
 * `ready` = a full typical build fits, `tight` = only a short build fits, `late` = not even that.
 */
export type PrepStatus = 'ready' | 'tight' | 'late';

/** `[short build, typical build]` in weeks for an athlete with a regular training base. */
type BuildWeeks = readonly [number, number];

const BUILD_WEEKS: Record<DistanceCategory, BuildWeeks> = {
  TRI_PROMO: [2, 4],
  TRI_SUPER_SPRINT: [3, 6],
  TRI_SPRINT: [6, 10],
  TRI_OLYMPIC: [8, 12],
  TRI_HALF: [12, 20],
  TRI_IRONMAN: [16, 30],
  TRI_ULTRA: [24, 40],
  TRI_AQUATHLON: [4, 8],
  TRI_DUATHLON: [6, 10],
  TRI_AQUABIKE: [10, 16],
  TRI_CROSS: [8, 12],
  RUN_5K: [3, 6],
  RUN_10K: [4, 8],
  RUN_HALF_MARATHON: [8, 12],
  RUN_MARATHON: [12, 18],
  RUN_ULTRA: [16, 24],
  BIKE_GRAN_FONDO: [8, 16],
  BIKE_MEDIO_FONDO: [6, 10],
  BIKE_TT: [4, 8],
  BIKE_ULTRA: [16, 24],
  SWIM_1500M: [4, 8],
  SWIM_5K: [8, 12],
  SWIM_10K: [12, 16],
  SWIM_MARATHON: [16, 24],
  SWIM_ULTRA: [20, 30],
};

/** Race of unknown distance: a middle-of-the-road build. */
const DEFAULT_BUILD: BuildWeeks = [6, 12];

/**
 * Quiet days a goal wants on each side (taper before, recovery after), by priority. C goals are
 * training races: racing near them is fine.
 */
export const GOAL_CLASH_DAYS: Record<MapGoal['priority'], number> = { A: 14, B: 7, C: 0 };

/** A same-sport race this many days before an A goal is a classic tune-up (sharpening, rehearsal). */
export const TUNE_UP_DAYS = { min: 21, max: 56 } as const;

/** What the map needs to know about one of the athlete's goals. */
export interface MapGoal {
  raceId?: string;
  title: string;
  /** `YYYY-MM-DD`. */
  date: string;
  priority: 'A' | 'B' | 'C';
  /** Goal sport (same vocabulary as race sports), for tune-up suggestions. */
  sport?: string;
  /** Distance of the goal's race, when known: a tune-up must be a shorter build. */
  distanceCategory?: DistanceCategory;
}

/** Another goal too close to a race: `days` < 0 means the race comes before the goal. */
export interface GoalClash {
  goal: MapGoal;
  days: number;
}

/** An A goal a race prepares for: `days` before it. */
export interface TuneUp {
  goal: MapGoal;
  days: number;
}

/** A map pin seen through the athlete's training: prep window, goal and clash. */
export interface RaceMapMarker extends RaceMapPin {
  /** Whole weeks between today and the race (0 = this week). */
  weeksOut: number;
  /** Typical build length for the race's distance. */
  buildWeeks: number;
  /** Prep window; a tune-up is `ready` since the goal's build covers it. */
  prep: PrepStatus;
  /** Priority when the race is one of the athlete's goals. */
  goalPriority?: 'A' | 'B' | 'C';
  clash?: GoalClash;
  /** Set when the race is a good tune-up for an A goal (never together with a clash). */
  tuneUp?: TuneUp;
}

/** The race fields the training view reads: shared by map pins and full races. */
export type AssessableRace = Pick<
  RaceMapPin,
  'id' | 'sport' | 'scheduledDate' | 'distanceCategory'
>;

/** How a race fits the athlete's season. */
export type RaceAssessment = Pick<
  RaceMapMarker,
  'weeksOut' | 'buildWeeks' | 'prep' | 'goalPriority' | 'clash' | 'tuneUp'
>;

const DAY_MS = 86_400_000;

function dayIndex(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

function todayIndex(now: Date): number {
  return Math.round(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY_MS);
}

export function buildWeeks(category?: DistanceCategory): BuildWeeks {
  return (category && BUILD_WEEKS[category]) || DEFAULT_BUILD;
}

export function prepStatus(weeksOut: number, category?: DistanceCategory): PrepStatus {
  const [short, typical] = buildWeeks(category);
  return weeksOut >= typical ? 'ready' : weeksOut >= short ? 'tight' : 'late';
}

/** The nearest other goal whose quiet window ({@link GOAL_CLASH_DAYS}) holds the race, if any. */
export function goalClash(
  pin: Pick<RaceMapPin, 'id' | 'scheduledDate'>,
  goals: MapGoal[],
): GoalClash | undefined {
  if (!pin.scheduledDate) return undefined;
  const day = dayIndex(pin.scheduledDate);
  let best: GoalClash | undefined;
  for (const goal of goals) {
    const window = GOAL_CLASH_DAYS[goal.priority];
    if (goal.raceId === pin.id || window === 0) continue;
    const days = day - dayIndex(goal.date);
    if (Math.abs(days) > window) continue;
    const better =
      !best ||
      Math.abs(days) < Math.abs(best.days) ||
      (Math.abs(days) === Math.abs(best.days) && goal.priority < best.goal.priority);
    if (better) best = { goal, days };
  }
  return best;
}

/**
 * The nearest A goal of the same sport the race falls 3 to 8 weeks before, when the race is a
 * shorter build than the goal (or the goal's distance is unknown).
 */
export function tuneUpFor(race: AssessableRace, goals: MapGoal[]): TuneUp | undefined {
  if (!race.scheduledDate || !race.sport) return undefined;
  const sport = race.sport.toUpperCase();
  const day = dayIndex(race.scheduledDate);
  let best: TuneUp | undefined;
  for (const goal of goals) {
    if (goal.priority !== 'A' || goal.raceId === race.id || goal.sport?.toUpperCase() !== sport) {
      continue;
    }
    const days = dayIndex(goal.date) - day;
    if (days < TUNE_UP_DAYS.min || days > TUNE_UP_DAYS.max) continue;
    if (
      goal.distanceCategory &&
      buildWeeks(race.distanceCategory)[1] >= buildWeeks(goal.distanceCategory)[1]
    ) {
      continue;
    }
    if (!best || days < best.days) best = { goal, days };
  }
  return best;
}

/** How a dated race fits the athlete's season from today; null when it has no date. */
export function assessRace(
  race: AssessableRace,
  goals: MapGoal[],
  now = new Date(),
): RaceAssessment | null {
  if (!race.scheduledDate) return null;
  const weeksOut = Math.max(0, Math.floor((dayIndex(race.scheduledDate) - todayIndex(now)) / 7));
  const goalPriority = goals.find((g) => g.raceId === race.id)?.priority;
  const clash = goalClash(race, goals);
  const tuneUp = goalPriority || clash ? undefined : tuneUpFor(race, goals);
  return {
    weeksOut,
    buildWeeks: buildWeeks(race.distanceCategory)[1],
    prep: tuneUp ? 'ready' : prepStatus(weeksOut, race.distanceCategory),
    goalPriority,
    clash,
    tuneUp,
  };
}

/** Adds the training view to every pin that has a date (pins without one cannot be placed in time). */
export function toMarkers(pins: RaceMapPin[], goals: MapGoal[], now = new Date()): RaceMapMarker[] {
  const markers: RaceMapMarker[] = [];
  for (const pin of pins) {
    const assessment = assessRace(pin, goals, now);
    if (assessment) markers.push({ ...pin, ...assessment });
  }
  return markers;
}

/** Whether an athlete can still get ready for the race: not too soon, or one of their goals. */
export function isPreparable(a: RaceAssessment | null): boolean {
  return !!a && (a.prep !== 'late' || !!a.goalPriority);
}

/** One month of the season strip. */
export interface SeasonMonth {
  /** `YYYY-MM`. */
  key: string;
  total: number;
  ready: number;
  tight: number;
  late: number;
  /** Best priority of the athlete's goals that month. */
  goalPriority?: 'A' | 'B' | 'C';
}

/** Longest strip drawn: two seasons. */
const MAX_MONTHS = 24;

/**
 * Race counts per month, from the current month (or the first race) to the last race, with no
 * gap so the strip reads as a calendar. Goals outside the races' range do not extend it.
 */
export function seasonMonths(
  markers: RaceMapMarker[],
  goals: MapGoal[],
  now = new Date(),
): SeasonMonth[] {
  if (markers.length === 0) return [];
  const keys = markers.map((m) => m.scheduledDate!.slice(0, 7)).sort();
  const current = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const first = keys[0] < current ? keys[0] : current;
  const last = keys[keys.length - 1];

  const months: SeasonMonth[] = [];
  const byKey = new Map<string, SeasonMonth>();
  let [y, m] = first.split('-').map(Number);
  while (months.length < MAX_MONTHS) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    if (key > last) break;
    const month: SeasonMonth = { key, total: 0, ready: 0, tight: 0, late: 0 };
    months.push(month);
    byKey.set(key, month);
    m = m === 12 ? 1 : m + 1;
    if (m === 1) y++;
  }
  for (const marker of markers) {
    const month = byKey.get(marker.scheduledDate!.slice(0, 7));
    if (!month) continue;
    month.total++;
    month[marker.prep]++;
  }
  for (const goal of goals) {
    const month = byKey.get(goal.date.slice(0, 7));
    if (month && (!month.goalPriority || goal.priority < month.goalPriority)) {
      month.goalPriority = goal.priority;
    }
  }
  return months;
}

/** Share of each prep status in a group, as whole percentages for a conic gradient. */
export function prepShares(markers: Pick<RaceMapMarker, 'prep'>[]): Record<PrepStatus, number> {
  const n = markers.length || 1;
  const count = (s: PrepStatus) => markers.filter((m) => m.prep === s).length;
  const ready = Math.round((count('ready') / n) * 100);
  const tight = Math.round((count('tight') / n) * 100);
  return { ready, tight, late: Math.max(0, 100 - ready - tight) };
}
