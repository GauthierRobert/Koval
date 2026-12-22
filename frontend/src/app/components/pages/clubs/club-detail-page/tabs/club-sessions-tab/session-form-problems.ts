import { toDateKey } from '../../../../../../utils/date.utils';
import { SessionFormPayload } from './session-form-mapper';

export type SessionField =
  'title' | 'sport' | 'day' | 'time' | 'endDate' | 'duration' | 'maxParticipants' | 'openDelay';

/** What is wrong with each field, as translation keys. */
export type SessionFormProblems = Partial<Record<SessionField, string>>;

const MAX_DURATION_MINUTES = 24 * 60;

function isBlank(value: unknown): boolean {
  return value == null || String(value).trim() === '';
}

function isWholeFrom(value: unknown, min: number, max = Infinity): boolean {
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max;
}

function whenProblems(
  form: SessionFormPayload,
  mode: 'once' | 'weekly',
  dated: boolean,
): SessionFormProblems {
  const problems: SessionFormProblems = {};
  if (mode === 'weekly') {
    if (isBlank(form['dayOfWeek'])) problems.day = 'CLUB_SESSIONS.HINT_DAY_REQUIRED';
    if (isBlank(form['timeOfDay'])) problems.time = 'CLUB_SESSIONS.HINT_TIME_REQUIRED';
    if (!isBlank(form['endDate']) && form['endDate'] < toDateKey(new Date())) {
      problems.endDate = 'CLUB_SESSIONS.ERROR_END_DATE_PAST';
    }
    return problems;
  }
  if (!isBlank(form['scheduledAt'])) return problems;
  // `date` and `startTime` are what was typed so far; `scheduledAt` exists once both are there.
  if (!dated && isBlank(form['date']) && isBlank(form['startTime'])) return problems;
  if (isBlank(form['date'])) problems.day = 'CLUB_SESSIONS.HINT_DAY_REQUIRED';
  if (isBlank(form['startTime'])) problems.time = 'CLUB_SESSIONS.HINT_TIME_REQUIRED';
  return problems;
}

/** @param dated whether the session must have a day and time (false: an existing one without any). */
export function sessionFormProblems(
  form: SessionFormPayload,
  mode: 'once' | 'weekly',
  dated = true,
): SessionFormProblems {
  const problems = whenProblems(form, mode, dated);
  if (isBlank(form['title'])) problems.title = 'CLUB_SESSIONS.HINT_TITLE_REQUIRED';
  if (isBlank(form['sport'])) problems.sport = 'CLUB_SESSIONS.HINT_SPORT_REQUIRED';
  if (
    !isBlank(form['durationMinutes']) &&
    !isWholeFrom(form['durationMinutes'], 1, MAX_DURATION_MINUTES)
  ) {
    problems.duration = 'CLUB_SESSIONS.ERROR_DURATION';
  }
  if (!isBlank(form['maxParticipants']) && !isWholeFrom(form['maxParticipants'], 1)) {
    problems.maxParticipants = 'CLUB_SESSIONS.ERROR_MAX_PARTICIPANTS';
  }
  if (form['clubGroupId'] && form['openToAll'] && !isWholeFrom(form['openToAllDelayValue'], 1)) {
    problems.openDelay = 'CLUB_SESSIONS.ERROR_OPEN_DELAY';
  }
  return problems;
}
