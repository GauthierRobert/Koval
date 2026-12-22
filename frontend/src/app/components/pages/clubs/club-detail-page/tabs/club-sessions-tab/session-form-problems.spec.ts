import { describe, expect, it } from 'vitest';
import { sessionFormProblems } from './session-form-problems';

const once = { title: 'Ride', sport: 'CYCLING', scheduledAt: '2030-05-04T09:00' };
const weekly = { title: 'Ride', sport: 'CYCLING', dayOfWeek: 'MONDAY', timeOfDay: '18:30' };

describe('sessionFormProblems', () => {
  it('accepts a complete one-off and weekly session', () => {
    expect(sessionFormProblems(once, 'once')).toEqual({});
    expect(sessionFormProblems(weekly, 'weekly')).toEqual({});
  });

  it('names every missing field', () => {
    expect(
      Object.keys(sessionFormProblems({ title: ' ', sport: '', scheduledAt: '' }, 'once')).sort(),
    ).toEqual(['day', 'sport', 'time', 'title']);
    expect(
      Object.keys(sessionFormProblems({ title: 'a', sport: 'RUNNING' }, 'weekly')).sort(),
    ).toEqual(['day', 'time']);
  });

  it('only asks for the time once the day is chosen', () => {
    const form = { ...once, scheduledAt: '', date: '2030-05-04' };
    expect(Object.keys(sessionFormProblems(form, 'once'))).toEqual(['time']);
  });

  it('leaves an existing session without a date alone, unless only half of it is typed', () => {
    const undated = { ...once, scheduledAt: '' };
    expect(sessionFormProblems(undated, 'once', false)).toEqual({});
    expect(
      Object.keys(sessionFormProblems({ ...undated, startTime: '09:00' }, 'once', false)),
    ).toEqual(['day']);
  });

  it('refuses numbers that make no sense', () => {
    const form = {
      ...once,
      durationMinutes: 0,
      maxParticipants: -2,
      clubGroupId: 'g1',
      openToAll: true,
      openToAllDelayValue: '',
    };
    expect(Object.keys(sessionFormProblems(form, 'once')).sort()).toEqual([
      'duration',
      'maxParticipants',
      'openDelay',
    ]);
  });

  it('ignores the opening delay of a session without a group, where the option is hidden', () => {
    const form = { ...once, clubGroupId: '', openToAll: true, openToAllDelayValue: '' };
    expect(sessionFormProblems(form, 'once')).toEqual({});
  });

  it('refuses a weekly session that already ended', () => {
    expect(sessionFormProblems({ ...weekly, endDate: '2020-01-01' }, 'weekly').endDate).toBe(
      'CLUB_SESSIONS.ERROR_END_DATE_PAST',
    );
  });
});
