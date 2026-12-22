import { describe, expect, it } from 'vitest';
import { ClubGroup, GroupLinkedTraining } from '../../../services/club.service';
import { sessionLinks } from './training-action-modal.helpers';

const groups = [{ id: 'a' }, { id: 'b' }] as ClubGroup[];
const linked = (...ids: (string | undefined)[]): GroupLinkedTraining[] =>
  ids.map((clubGroupId) => ({ clubGroupId }) as GroupLinkedTraining);
const links = (
  taken: GroupLinkedTraining[],
  { sessionGroupId, all = groups }: { sessionGroupId?: string; all?: ClubGroup[] } = {},
) => {
  const club = { groups: all, groupsPhase: 'ready' as const };
  const result = sessionLinks({ mode: 'session', sessionGroupId }, club, taken);
  return [result.groups.map((g) => g.id).join(), result.wholeClub, result.open];
};

describe('sessionLinks', () => {
  it('offers every group and the whole club to a session without a workout', () => {
    expect(links([])).toEqual(['a,b', true, true]);
  });
  it('offers the groups that have none yet, no longer the whole club', () => {
    expect(links(linked('a'))).toEqual(['b', false, true]);
    expect(links(linked('a', 'b'))).toEqual(['', false, false]);
  });
  it('is closed once the whole club has its workout', () => {
    expect(links(linked(undefined))).toEqual(['', true, false]);
  });
  it('gives a session of one group a single place', () => {
    expect(links([], { sessionGroupId: 'a' })).toEqual(['', true, true]);
    expect(links(linked('a'), { sessionGroupId: 'a' })).toEqual(['', false, false]);
  });
  it('takes one workout in a club without groups', () => {
    expect(links([], { all: [] })).toEqual(['', true, true]);
    expect(links(linked('x'), { all: [] })).toEqual(['', false, false]);
  });
  it('waits for the groups', () => {
    const club = { groups: [], groupsPhase: 'loading' as const };
    expect(sessionLinks({ mode: 'session' }, club, []).open).toBe(false);
  });
  it('does not limit planning outside a session', () => {
    const club = { groups, groupsPhase: 'ready' as const };
    expect(sessionLinks({ mode: 'coach-assign' }, club, linked(undefined))).toEqual({
      groups,
      wholeClub: true,
      open: true,
    });
  });
});
