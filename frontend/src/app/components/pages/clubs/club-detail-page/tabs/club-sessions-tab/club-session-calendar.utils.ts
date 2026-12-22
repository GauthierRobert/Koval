import { ClubTrainingSession } from '../../../../../../services/club.service';
import { isSameDay } from '../../../../../../utils/date.utils';

export {
  getMonday,
  buildWeekDays,
  isSameDay,
  isToday,
  formatDayHeader,
  formatWeekRange,
  shiftWeek,
} from '../../../../../../utils/date.utils';

export function getSessionsForDay(
  sessions: ClubTrainingSession[],
  day: Date,
): ClubTrainingSession[] {
  return sessions
    .filter((s) => {
      if (!s.scheduledAt) return false;
      return isSameDay(new Date(s.scheduledAt), day);
    })
    .sort((a, b) => (a.scheduledAt ?? '').localeCompare(b.scheduledAt ?? ''));
}

const WEEKDAYS = [
  'SUNDAY',
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
] as const;

/** The first coming date of a weekly session (`MONDAY`, `18:30`); null when the day is unknown. */
export function nextDateFor(dayOfWeek: string, timeOfDay: string, now: Date): Date | null {
  const target = WEEKDAYS.findIndex((d) => d === dayOfWeek);
  if (target < 0) return null;
  const [hours = 0, minutes = 0] = timeOfDay.split(':').map(Number);
  const date = new Date(now);
  date.setDate(date.getDate() + ((target - date.getDay() + 7) % 7));
  date.setHours(hours, minutes, 0, 0);
  if (date <= now) date.setDate(date.getDate() + 7);
  return date;
}
