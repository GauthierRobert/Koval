import { describe, expect, it } from 'vitest';
import { notificationTarget } from './notification-target';

describe('notificationTarget', () => {
  it('opens the page the notification is about', () => {
    expect(notificationTarget('SESSION_IMPORTED', { sessionId: 's-1' })?.commands).toEqual([
      '/history',
      's-1',
    ]);
    expect(notificationTarget('WORKOUT_REMINDER', {})?.commands).toEqual(['/dashboard']);
    expect(notificationTarget('TRAINING_ASSIGNED', {})?.commands).toEqual(['/calendar']);
    expect(notificationTarget('PLAN_ACTIVATED', { planId: 'p-1' })?.commands).toEqual([
      '/plans',
      'p-1',
    ]);
  });

  it('takes a coach to the athlete', () => {
    for (const type of ['WORKOUT_COMPLETED', 'WORKOUT_FEEDBACK']) {
      expect(notificationTarget(type, { athleteId: 'u-2' })).toEqual({
        commands: ['/coach'],
        queryParams: { athleteId: 'u-2' },
      });
    }
  });

  it('takes club news to the feed and club sessions to the club', () => {
    expect(notificationTarget('CLUB_MENTION', { clubId: 'c-1' })?.commands).toEqual([
      '/clubs',
      'c-1',
      'feed',
    ]);
    expect(notificationTarget('SESSION_CANCELLED', { clubId: 'c-1' })?.commands).toEqual([
      '/clubs',
      'c-1',
    ]);
  });

  it('reads the type from the data when the notification has none', () => {
    expect(notificationTarget(null, { type: 'WORKOUT_REMINDER' })?.commands).toEqual([
      '/dashboard',
    ]);
  });

  it('opens the invitation of a coach, ready to accept', () => {
    expect(notificationTarget('COACH_INVITE', { coachId: 'u-9', inviteCode: 'AB12' })).toEqual({
      commands: ['/join', 'AB12'],
    });
  });

  it('has nowhere to go for an unknown type', () => {
    expect(notificationTarget('CHAT_MESSAGE', { roomId: 'r-1' })).toBeNull();
    expect(notificationTarget(undefined, undefined)).toBeNull();
  });
});
