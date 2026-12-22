import { describe, expect, it } from 'vitest';
import { RaceGoal } from '../../../services/race-goal.service';
import { buildRange } from './calendar.utils';
import { buildVm, CalendarData, CalendarSource, windowKey } from './calendar-vm';
import { EMPTY_PREFS } from './calendar.utils';

const view = { mode: 'week' as const, anchor: new Date() };
const week = windowKey(buildRange('week', view.anchor));

function vm(data: CalendarData | null, goalsFailed = false) {
  return buildVm({
    view,
    data,
    prefs: EMPTY_PREFS,
    goals: [] as RaceGoal[],
    goalsFailed,
    plans: [],
    selectedKey: null,
  });
}
const loaded = (...failed: CalendarSource[]): CalendarData => ({
  window: week,
  schedule: [],
  sessions: [],
  clubSessions: [],
  failed,
});

describe('calendar view model', () => {
  it('suggests filling a week only when everything answered', () => {
    expect(vm(loaded()).emptyAhead).toBe(true);
    expect(vm(null).emptyAhead).toBe(false);
    expect(vm(loaded('clubSessions')).emptyAhead).toBe(false);
    expect(vm(loaded(), true)).toMatchObject({ emptyAhead: false, failed: ['goals'] });
  });

  it('shows totals only with both the plan and the activities', () => {
    expect(vm(loaded('clubSessions')).hasTotals).toBe(true);
    expect(vm(loaded('sessions')).hasTotals).toBe(false);
    expect(vm(loaded('sessions')).allFailed).toBe(false);
    expect(vm(loaded('schedule', 'sessions')).allFailed).toBe(true);
  });

  it('is loading, not failed, while another week is asked for', () => {
    const state = vm({ ...loaded('schedule', 'sessions'), window: 'another|week' });
    expect(state).toMatchObject({ loading: true, failed: [], allFailed: false });
  });
});
