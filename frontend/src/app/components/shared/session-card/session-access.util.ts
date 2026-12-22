import { ClubGroup, ClubTrainingSession } from '../../../services/club.service';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export function isSessionPast(session: ClubTrainingSession, now = Date.now()): boolean {
  if (!session.scheduledAt) return false;
  const start = new Date(session.scheduledAt).getTime();
  return start + (session.durationMinutes ?? 0) * 60_000 < now;
}

/** When a group's session opens to the whole club; null when it never does. */
export function openToAllFrom(session: ClubTrainingSession): number | null {
  if (!session.openToAll || !session.scheduledAt) return null;
  const unit = (session.openToAllDelayUnit ?? 'DAYS') === 'HOURS' ? HOUR_MS : DAY_MS;
  return new Date(session.scheduledAt).getTime() - (session.openToAllDelayValue ?? 2) * unit;
}

/** A group's session is for its members, until it opens to everyone. */
export function mayJoinSession(
  session: ClubTrainingSession,
  groups: ClubGroup[],
  userId: string | null,
  now = Date.now(),
): boolean {
  if (!session.clubGroupId || !userId) return true;
  if (groups.some((g) => g.id === session.clubGroupId && g.memberIds.includes(userId))) return true;
  const from = openToAllFrom(session);
  return from !== null && now >= from;
}

/** "Open to everyone in 5 h", as a translation key and its numbers; null when it never opens. */
export function openToAllText(
  session: ClubTrainingSession,
  now = Date.now(),
): { key: string; params: Record<string, number> } | null {
  const from = openToAllFrom(session);
  if (from === null) return null;
  const remaining = from - now;
  if (remaining <= 0) return { key: 'CLUB_SESSIONS.OPEN_TO_ALL_OPENED', params: {} };
  const remainH = Math.ceil(remaining / HOUR_MS);
  return remainH <= 48
    ? { key: 'CLUB_SESSIONS.OPEN_TO_ALL_IN_HOURS', params: { remainH } }
    : {
        key: 'CLUB_SESSIONS.OPEN_TO_ALL_IN_DAYS',
        params: { remainD: Math.ceil(remaining / DAY_MS) },
      };
}
