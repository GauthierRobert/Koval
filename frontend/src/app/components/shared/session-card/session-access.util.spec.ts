import { describe, expect, it } from 'vitest';
import { ClubGroup, ClubTrainingSession } from '../../../services/club.service';
import { isSessionPast, mayJoinSession, openToAllText } from './session-access.util';

const start = new Date('2026-06-10T18:00:00Z').getTime();
const HOUR = 3_600_000;
const session = (extra: Partial<ClubTrainingSession> = {}): ClubTrainingSession =>
  ({ scheduledAt: new Date(start).toISOString(), durationMinutes: 60, ...extra }) as never;
const groups = [{ id: 'g', memberIds: ['member'] }] as ClubGroup[];
const grouped = session({ clubGroupId: 'g', openToAll: true });

describe('session access', () => {
  it('is past once the session has ended, not when it starts', () => {
    expect(isSessionPast(session(), start + HOUR / 2)).toBe(false);
    expect(isSessionPast(session(), start + 2 * HOUR)).toBe(true);
  });

  it('keeps a group session for its members until it opens, two days before by default', () => {
    expect(mayJoinSession(session(), groups, 'other', 0)).toBe(true);
    expect(mayJoinSession(grouped, groups, 'member', 0)).toBe(true);
    expect(mayJoinSession(grouped, groups, 'other', start - 49 * HOUR)).toBe(false);
    expect(mayJoinSession(grouped, groups, 'other', start - 47 * HOUR)).toBe(true);
    expect(mayJoinSession({ ...grouped, openToAll: false }, groups, 'other', start)).toBe(false);
  });

  it('says when it opens, in hours up to two days', () => {
    expect(openToAllText({ ...grouped, openToAll: false })).toBeNull();
    expect(openToAllText(grouped, start - 53 * HOUR)?.params).toEqual({ remainH: 5 });
    expect(openToAllText(grouped, start - 48 * HOUR - 72 * HOUR)?.params).toEqual({ remainD: 3 });
    expect(openToAllText(grouped, start)?.key).toBe('CLUB_SESSIONS.OPEN_TO_ALL_OPENED');
  });
});
