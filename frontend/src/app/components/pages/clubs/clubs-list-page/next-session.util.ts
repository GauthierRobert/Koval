import { CalendarClubSession } from '../../../../services/calendar.service';

/** The first session of each club that has not started yet, cancelled ones left out. */
export function nextSessionByClub(
  sessions: readonly CalendarClubSession[],
  now: Date,
): Map<string, CalendarClubSession> {
  const next = new Map<string, CalendarClubSession>();
  for (const s of sessions) {
    if (s.cancelled || new Date(s.scheduledAt) < now) continue;
    const current = next.get(s.clubId);
    if (!current || s.scheduledAt < current.scheduledAt) next.set(s.clubId, s);
  }
  return next;
}
