import { describe, expect, it } from 'vitest';
import { CalendarClubSession } from '../../../../services/calendar.service';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { SavedSession } from '../../../../services/history.service';
import { buildFocus } from './focus.utils';

const TODAY = '2026-12-23';

const workout = (id: string, date: string, over: Partial<ScheduledWorkout> = {}) =>
  ({ id, scheduledDate: date, status: 'PENDING', ...over }) as ScheduledWorkout;

const club = (id: string, over: Partial<CalendarClubSession> = {}) =>
  ({
    id,
    scheduledAt: `${TODAY}T18:00:00`,
    joined: true,
    cancelled: false,
    ...over,
  }) as CalendarClubSession;

describe('buildFocus', () => {
  it('leads with the workout still to do and lists the others', () => {
    const done = workout('a', TODAY, { status: 'COMPLETED' });
    const todo = workout('b', TODAY);
    const view = buildFocus([done, todo], [], [], TODAY);
    expect(view.state).toBe('planned');
    expect(view.main).toBe(todo);
    expect(view.others).toEqual([done]);
  });

  it('shows the recorded activity once the day is done', () => {
    const done = workout('a', TODAY, { status: 'COMPLETED', sessionId: 's1' });
    const session = { id: 's1' } as SavedSession;
    const view = buildFocus([done], [], [session], TODAY);
    expect(view.state).toBe('done');
    expect(view.session).toBe(session);
  });

  it('is a rest day only when nothing is planned and no club session was joined', () => {
    const next = workout('n', '2026-12-25');
    expect(buildFocus([next], [], [], TODAY).state).toBe('rest');
    expect(buildFocus([next], [club('c')], [], TODAY).state).toBe('club');
    const notGoing = [club('c', { joined: false }), club('d', { cancelled: true })];
    expect(buildFocus([next], notGoing, [], TODAY).state).toBe('rest');
  });

  it('points to the nearest workout ahead, never to one already skipped', () => {
    const view = buildFocus(
      [
        workout('far', '2026-12-28'),
        workout('skipped', '2026-12-24', { status: 'SKIPPED' }),
        workout('near', '2026-12-26'),
      ],
      [],
      [],
      TODAY,
    );
    expect(view.next?.id).toBe('near');
  });

  it('tells an empty calendar from a rest day', () => {
    expect(buildFocus([workout('past', '2026-12-21')], [], [], TODAY).state).toBe('empty');
  });
});
