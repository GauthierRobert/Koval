import { CalendarClubSession } from '../../../services/calendar.service';
import { ScheduledWorkout } from '../../../services/coach.service';
import { SavedSession } from '../../../services/history.service';
import { RaceGoal } from '../../../services/race-goal.service';
import { MyClubRoleEntry } from '../../../models/club.model';
import { ClubGroup } from '../../../services/club.service';
import { TrainingPlan } from '../../../models/plan.model';
import { FilterOptions } from './filter-panel/calendar-filter-panel.component';
import {
  buildDayVms,
  buildEntriesByDay,
  buildRange,
  buildWeekRows,
  CalendarMode,
  CalendarRange,
  ClubCalendarPreferences,
  DayVm,
  filterClubSessions,
  groupGoalsByDay,
  hiddenFilterCount,
  indexFilterOptions,
  isoWeek,
  LoadSummary,
  mergeSummaries,
  PlanWeekLabel,
  planWeekAt,
  WeekRowVm,
} from './calendar.utils';
import { SportTotals, sportTotals } from './calendar-totals.util';
import { toDateKey } from '../../../utils/date.utils';

/** What fills a calendar, each from its own request. */
export type CalendarSource = 'schedule' | 'sessions' | 'clubSessions' | 'goals';

/** Without the planned workouts or the activities, a day's entries and totals mean nothing. */
export function lacksEntries(failed: CalendarSource[]): boolean {
  return failed.includes('schedule') || failed.includes('sessions');
}

export interface CalendarData {
  /** `startKey|endKey` of the window this data was fetched for. */
  window: string;
  schedule: ScheduledWorkout[];
  sessions: SavedSession[];
  clubSessions: CalendarClubSession[];
  /** Sources that could not be loaded: their empty list says nothing. */
  failed: CalendarSource[];
}

/** A month row with its per-sport totals. */
export interface MonthRowVm extends WeekRowVm {
  sports: SportTotals[];
}

export interface CalendarVm {
  range: CalendarRange;
  isoWeek: number;
  loading: boolean;
  /** Parts of the period that could not be loaded; a day without entries is then no rest day. */
  failed: CalendarSource[];
  /** Neither plan nor activities: an error in place of the calendar. */
  allFailed: boolean;
  /** The totals of the period are worth showing. */
  hasTotals: boolean;
  days: DayVm[];
  rows: MonthRowVm[];
  /** Per-sport totals of the visible period (the week, or the month itself). */
  sports: SportTotals[];
  selected: DayVm | null;
  summary: LoadSummary;
  plan: PlanWeekLabel | null;
  hiddenFilters: number;
  /**
   * Nothing planned, done or targeted in a period that is not over yet: the page suggests how
   * to fill it instead of showing a bare grid of rest days.
   */
  emptyAhead: boolean;
}

export interface ViewState {
  mode: CalendarMode;
  anchor: Date;
}

export const windowKey = (r: CalendarRange): string => `${r.startKey}|${r.endKey}`;

export function buildVm(input: {
  view: ViewState;
  data: CalendarData | null;
  prefs: ClubCalendarPreferences;
  goals: RaceGoal[];
  goalsFailed: boolean;
  plans: TrainingPlan[];
  selectedKey: string | null;
}): CalendarVm {
  const { view, data, prefs, goals, goalsFailed, plans, selectedKey } = input;
  const range = buildRange(view.mode, view.anchor);
  const fresh = !!data && data.window === windowKey(range);
  const entries = fresh
    ? buildEntriesByDay(data.schedule, data.sessions, filterClubSessions(data.clubSessions, prefs))
    : new Map();
  const days = buildDayVms(range, entries, groupGoalsByDay(goals));
  const inPeriod = days.filter((d) => d.inPeriod);
  const failed: CalendarSource[] = fresh
    ? [...data.failed, ...(goalsFailed ? ['goals' as const] : [])]
    : [];
  const emptyAhead =
    fresh &&
    !failed.length &&
    range.endKey >= toDateKey(new Date()) &&
    inPeriod.every((d) => d.entries.length === 0 && d.goals.length === 0);
  const selected =
    days.find((d) => d.day.key === selectedKey) ??
    inPeriod.find((d) => d.day.isToday) ??
    inPeriod[0] ??
    null;

  return {
    range,
    isoWeek: isoWeek(range.days[0].date),
    loading: !fresh,
    failed,
    allFailed: failed.includes('schedule') && failed.includes('sessions'),
    hasTotals: !lacksEntries(failed),
    days,
    rows:
      view.mode === 'month'
        ? buildWeekRows(days, plans).map((row) => ({
            ...row,
            sports: sportTotals(row.days.flatMap((d) => d.entries)),
          }))
        : [],
    sports: sportTotals(inPeriod.flatMap((d) => d.entries)),
    selected,
    summary: mergeSummaries(inPeriod.map((d) => d.summary)),
    plan: view.mode === 'week' ? planWeekAt(plans, range.days[0].date) : null,
    hiddenFilters: hiddenFilterCount(prefs),
    emptyAhead,
  };
}

/** The planned workouts (any status but skipped) on the days of the period itself. */
export function plannedWorkoutsInPeriod(vm: CalendarVm): ScheduledWorkout[] {
  return vm.days
    .filter((d) => d.inPeriod)
    .flatMap((d) => d.entries)
    .flatMap((e) => (e.kind === 'scheduled' || e.kind === 'fused' ? [e.scheduled] : []))
    .filter((sw) => sw.status !== 'SKIPPED');
}

export function buildFilterOptions(
  roles: MyClubRoleEntry[],
  groups: Map<string, ClubGroup[]>,
  clubSessions: CalendarClubSession[],
): FilterOptions {
  const { seriesByClub, hasSingleSessions } = indexFilterOptions(clubSessions);
  return {
    clubs: roles.map((r) => ({
      clubId: r.clubId,
      clubName: r.clubName,
      groups: groups.get(r.clubId) ?? [],
      series: seriesByClub.get(r.clubId) ?? [],
    })),
    hasSingleSessions,
  };
}
