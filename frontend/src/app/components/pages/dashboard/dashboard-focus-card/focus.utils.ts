import { CalendarClubSession } from '../../../../services/calendar.service';
import { isOpenStatus, ScheduledWorkout } from '../../../../services/coach.service';
import { SavedSession } from '../../../../services/history.service';

/**
 * What today is about: a workout to do, a day already done, a workout skipped, a club session,
 * a rest day with something ahead, or a calendar with nothing in it.
 */
export type FocusState = 'planned' | 'done' | 'skipped' | 'club' | 'rest' | 'empty';

export interface FocusView {
  state: FocusState;
  /** The workout shown in full; null for a club-only, rest or empty day. */
  main: ScheduledWorkout | null;
  /** The activity recorded for a finished workout. */
  session: SavedSession | null;
  /** The day's other workouts. */
  others: ScheduledWorkout[];
  /** Club sessions of today the athlete joined, in time order. */
  clubSessions: CalendarClubSession[];
  /** First workout still to do after today. */
  next: ScheduledWorkout | null;
}

export function buildFocus(
  schedule: ScheduledWorkout[],
  clubSessions: CalendarClubSession[],
  sessions: SavedSession[],
  todayKey: string,
): FocusView {
  const today = schedule.filter((w) => w.scheduledDate === todayKey);
  const clubs = clubSessions
    .filter((c) => c.joined && !c.cancelled && c.scheduledAt?.slice(0, 10) === todayKey)
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const next =
    schedule
      .filter((w) => w.scheduledDate > todayKey && isOpenStatus(w.status))
      .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))[0] ?? null;

  const main =
    today.find((w) => isOpenStatus(w.status)) ??
    today.find((w) => w.status === 'COMPLETED') ??
    today[0] ??
    null;

  return {
    state: main ? workoutState(main) : clubs.length ? 'club' : next ? 'rest' : 'empty',
    main,
    session: sessionOf(main, sessions),
    others: today.filter((w) => w !== main),
    clubSessions: clubs,
    next,
  };
}

function sessionOf(
  workout: ScheduledWorkout | null,
  sessions: SavedSession[],
): SavedSession | null {
  if (!workout) return null;
  return (
    sessions.find((s) => s.id === workout.sessionId || s.scheduledWorkoutId === workout.id) ?? null
  );
}

function workoutState(workout: ScheduledWorkout): FocusState {
  if (isOpenStatus(workout.status)) return 'planned';
  return workout.status === 'COMPLETED' ? 'done' : 'skipped';
}
