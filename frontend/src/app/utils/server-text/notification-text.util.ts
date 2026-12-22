import type { TranslateService } from '@ngx-translate/core';
import { formatDayHeader, formatDayTime } from '../date.utils';
import { parseServerDay, SERVER_DAY } from './server-date.util';
import { ServerPhrase, translatePhrase } from './server-phrase';

const NAMESPACE = 'NOTIFICATION_TEXT';

/** What a notification needs to be written in the user's language. */
export interface ServerNotification {
  type?: string | null;
  title: string;
  body: string;
  /** Tells the year of a date in the text, which has none. */
  createdAt?: string;
}

/** Titles the backend writes in English; a chat message or a club name is left as it is. */
const TITLES: readonly ServerPhrase[] = [
  [/^Coach invitation$/i, 'TITLE_COACH_INVITE'],
  [/^New (Training|Workout|Club Training) Assigned$/i, 'TITLE_WORKOUT_ASSIGNED'],
  [/^New week planned$/i, 'TITLE_WEEK_PLANNED'],
  [/^Workout Completed$/i, 'TITLE_WORKOUT_DONE'],
  [/^Workout feedback$/i, 'TITLE_FEEDBACK'],
  [/^Session imported/i, 'TITLE_IMPORTED'],
  [/^Workout Reminder$/i, 'TITLE_REMINDER'],
  [/^You're In!$/i, 'TITLE_SPOT'],
  [/^New Group Session$/i, 'TITLE_SESSION_NEW'],
  [/^(?<club>.+) — New Session$/, 'TITLE_SESSION_NEW_IN'],
  [/^(?<club>.+) — Open Session$/, 'TITLE_SESSION_OPEN_IN'],
  [/^Session Cancelled$/i, 'TITLE_SESSION_CANCELLED'],
  [/^Session Removed$/i, 'TITLE_SESSION_REMOVED'],
  [/^Recurring Series Cancelled$/i, 'TITLE_SERIES_CANCELLED'],
  [/^New reply$/i, 'TITLE_REPLY'],
  [/^You were mentioned$/i, 'TITLE_MENTION'],
  [/^You're in the spotlight!$/i, 'TITLE_SPOTLIGHT_YOU'],
  [/^New club spotlight$/i, 'TITLE_SPOTLIGHT'],
  [/^Coach Announcement$/i, 'TITLE_ANNOUNCEMENT'],
  [/^New Training Plan$/i, 'TITLE_PLAN'],
];

const BODIES: readonly ServerPhrase[] = [
  [
    /^(?<name>.+) invited you to join their team\. Redeem code (?<code>\S+) in Koval/,
    'COACH_INVITE',
  ],
  [/^(?<name>.+) assigned you a workout for (?<date>.+)$/, 'WORKOUT_ASSIGNED'],
  [/^(?<name>.+) planned your week of (?<date>.+)$/, 'WEEK_PLANNED'],
  [/^(?<name>.+?) completed "(?<workout>.+)"$/, 'WORKOUT_DONE'],
  [/^(?<name>.+?) left feedback on "(?<workout>.+)"$/, 'FEEDBACK'],
  [/^Your session is ready/, 'IMPORTED'],
  [/^You have 1 workout scheduled/, 'REMINDER_ONE'],
  [/^You have (?<count>\d+) workouts scheduled/, 'REMINDER_MANY'],
  [/^(?<club>.+?) — A spot opened in "(?<session>.+)" \((?<date>.*)\)\./, 'SPOT_ON'],
  [/^(?<club>.+?) — A spot opened in "(?<session>.+)"\./, 'SPOT'],
  [
    /^(?<club>.+?) — "(?<session>.+)" \((?<date>.*)\) has been cancelled: (?<reason>.+)$/s,
    'SESSION_CANCELLED_WHY',
  ],
  [/^(?<club>.+?) — "(?<session>.+)" \((?<date>.*)\) has been cancelled$/, 'SESSION_CANCELLED'],
  [/^(?<club>.+?) — "(?<session>.+)" \((?<date>.*)\) has been removed$/, 'SESSION_REMOVED'],
  [/^(?<name>.+?) created a training session: (?<session>.*)$/, 'SESSION_NEW'],
  [/^(?<name>.+?) cancelled the session: (?<session>.*)$/, 'SESSION_CANCELLED_BY'],
  [/^(?<name>.+?) cancelled all future sessions for: (?<session>.*)$/, 'SERIES_CANCELLED_BY'],
  [/^(?<name>.+?) replied: (?<text>.+)$/s, 'REPLY'],
  [/^(?<name>.+?) mentioned you in a spotlight$/, 'MENTION_SPOTLIGHT'],
  [/^(?<name>.+?) mentioned you: (?<text>.+)$/s, 'MENTION'],
  [/^(?<name>.+?) spotlighted you: (?<text>.+)$/s, 'SPOTLIGHT_YOU'],
  [/^You've been assigned: (?<plan>.+)$/, 'PLAN'],
];

/** The backend writes its notifications in English: here they are in the user's language. */
export function notificationText<T extends ServerNotification>(
  notification: T,
  translate: TranslateService | null,
): T {
  // In a chat room both lines are what people wrote.
  if (notification.type === 'CHAT_MESSAGE') return notification;
  const body = withReadableDates(notification.body, notification.createdAt);
  return {
    ...notification,
    title: translatePhrase(notification.title, TITLES, NAMESPACE, translate) ?? notification.title,
    body: translatePhrase(body, BODIES, NAMESPACE, translate) ?? body,
  };
}

/** "2026-12-24" and "(Thu 24 Dec, 18:00)" as the app writes dates. */
function withReadableDates(body: string, createdAt: string | undefined): string {
  const near = createdAt ? new Date(createdAt) : new Date();
  return body
    .replace(/\b\d{4}-\d{2}-\d{2}$/, (iso) => formatDayHeader(iso))
    .replace(new RegExp(`(\\(|" — )(${SERVER_DAY.source})(?=\\)|$)`), (_, before, day) => {
      return before + formatDayTime(parseServerDay(day, near));
    });
}
