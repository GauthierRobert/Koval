import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClubGroup, ClubTrainingSession } from '../../../../../../services/club.service';
import {
  agendaDays,
  countSessions,
  groupIdsOf,
  isOtherGroupSession,
  splitAgenda,
} from './session-agenda.util';

const day = (d: number) => new Date(2026, 11, d);
const session = (over: Partial<ClubTrainingSession>) => over as ClubTrainingSession;
const week = [7, 8, 9, 10, 11, 12, 13].map(day);
const sessions = [
  session({ id: 'mon', scheduledAt: '2026-12-07T18:00:00' }),
  session({ id: 'thu', scheduledAt: '2026-12-10T18:00:00' }),
  session({ id: 'next', scheduledAt: '2026-12-14T18:00:00' }),
];

describe('session agenda', () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date(2026, 11, 9, 12) }));
  afterEach(() => vi.useRealTimers());

  it('keeps the days that have sessions, or the picked day even when it is empty', () => {
    expect(agendaDays(sessions, week, null).map((d) => d.day.getDate())).toEqual([7, 10]);
    expect(agendaDays(sessions, week, day(8))).toEqual([{ day: day(8), sessions: [] }]);
    expect(countSessions(sessions, week)).toBe(2);
  });

  it('sets the days already gone apart in the running week only', () => {
    const days = agendaDays(sessions, week, null);
    const folded = splitAgenda(days, true);
    expect(folded.earlier.map((d) => d.day.getDate())).toEqual([7]);
    expect(folded.current.map((d) => d.day.getDate())).toEqual([10]);
    expect(folded.earlierCount).toBe(1);
    expect(splitAgenda(days, false).current).toBe(days);
  });

  it('tells the sessions of groups the user is not in', () => {
    const groups = [
      { id: 'g1', memberIds: ['me'] },
      { id: 'g2', memberIds: ['them'] },
    ] as ClubGroup[];
    const mine = groupIdsOf(groups, 'me');
    expect([...mine]).toEqual(['g1']);
    expect(groupIdsOf(groups, null).size).toBe(0);
    expect(isOtherGroupSession(session({ clubGroupId: 'g2' }), mine)).toBe(true);
    expect(isOtherGroupSession(session({ clubGroupId: 'g1' }), mine)).toBe(false);
    expect(isOtherGroupSession(session({}), mine)).toBe(false);
    expect(isOtherGroupSession(session({ clubGroupId: 'g2', category: 'OPEN' }), mine)).toBe(false);
  });
});
