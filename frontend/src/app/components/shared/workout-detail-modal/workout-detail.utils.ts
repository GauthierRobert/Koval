import { isOpenStatus, ScheduledWorkout, ScheduleStatus } from '../../../services/coach.service';
import { toDateKey } from '../../../utils/date.utils';

/** The status to show: a planned workout whose day is over was missed, before the nightly job. */
export function displayStatus(
  workout: Pick<ScheduledWorkout, 'status' | 'scheduledDate'>,
  today = new Date(),
): ScheduleStatus {
  const over = workout.scheduledDate < toDateKey(today);
  return over && isOpenStatus(workout.status) ? 'MISSED' : workout.status;
}

/** "Today · Wednesday, Dec 23": the day in words when it is close, then the date. */
export function scheduledDayLabel(dateKey: string, locale: string, today = new Date()): string {
  const date = new Date(dateKey + 'T00:00:00');
  const text = date.toLocaleDateString(locale, { weekday: 'long', month: 'short', day: 'numeric' });
  const midnight = new Date(today).setHours(0, 0, 0, 0);
  const days = Math.round((date.getTime() - midnight) / 86_400_000);
  if (Math.abs(days) > 1) return text;
  const near = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(days, 'day');
  return `${near.charAt(0).toUpperCase()}${near.slice(1)} · ${text}`;
}
