import {
  ClubGroup,
  ClubMember,
  ClubTrainingSession,
} from '../../../../../../services/club.service';
import { getSessionsForDay, isToday } from './club-session-calendar.utils';

/** One day of the agenda with its sessions. */
export interface AgendaDay {
  day: Date;
  sessions: ClubTrainingSession[];
}

export interface Agenda {
  current: AgendaDay[];
  earlier: AgendaDay[];
  earlierCount: number;
}

/** The groups of the club this user is in. */
export function groupIdsOf(groups: readonly ClubGroup[], userId: string | null): Set<string> {
  if (!userId) return new Set();
  return new Set(groups.filter((g) => g.memberIds.includes(userId)).map((g) => g.id));
}

/** Meant for a group the user is not in (an open session is for everybody). */
export function isOtherGroupSession(s: ClubTrainingSession, mine: ReadonlySet<string>): boolean {
  return s.category !== 'OPEN' && !!s.clubGroupId && !mine.has(s.clubGroupId);
}

/** Agenda groups: the selected day (even if empty), otherwise every day that has sessions. */
export function agendaDays(
  sessions: ClubTrainingSession[],
  week: readonly Date[],
  selected: Date | null,
): AgendaDay[] {
  return (selected ? [selected] : week)
    .map((day) => ({ day, sessions: getSessionsForDay(sessions, day) }))
    .filter((g) => !!selected || g.sessions.length > 0);
}

/** With `fold` (the running week) the days already gone are set apart. */
export function splitAgenda(days: AgendaDay[], fold: boolean): Agenda {
  const earlier = fold ? days.filter((d) => isPastDay(d.day)) : [];
  return {
    current: fold ? days.filter((d) => !isPastDay(d.day)) : days,
    earlier,
    earlierCount: earlier.reduce((n, d) => n + d.sessions.length, 0),
  };
}

export function countSessions(sessions: ClubTrainingSession[], week: readonly Date[]): number {
  return week.reduce((n, day) => n + getSessionsForDay(sessions, day).length, 0);
}

export function isPastDay(day: Date): boolean {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return day < today;
}

export function isRunningWeek(week: readonly Date[]): boolean {
  return week.some(isToday);
}

export function coachesOf(members: readonly ClubMember[]): ClubMember[] {
  return members.filter((m) => m.role === 'COACH' || m.role === 'ADMIN' || m.role === 'OWNER');
}
