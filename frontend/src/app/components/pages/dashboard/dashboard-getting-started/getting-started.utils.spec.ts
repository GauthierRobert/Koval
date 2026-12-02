import { describe, expect, it } from 'vitest';
import { User } from '../../../../models/user.model';
import { buildGettingStartedSteps, shouldShowGettingStarted } from './getting-started.utils';

const baseUser: User = { id: 'u', role: 'ATHLETE', hasCoach: false };

describe('getting started checklist', () => {
  it('marks every step pending for a brand-new account', () => {
    const steps = buildGettingStartedSteps({
      user: baseUser,
      workoutCount: 0,
      scheduledCount: 0,
      goalCount: 0,
    });
    expect(steps.map((s) => s.done)).toEqual([false, false, false, false, false]);
    expect(shouldShowGettingStarted(steps)).toBe(true);
  });

  it('derives completion from the account data', () => {
    const steps = buildGettingStartedSteps({
      user: {
        ...baseUser,
        ftp: 250,
        linkedAccounts: {
          strava: true,
          google: true,
          garmin: false,
          polar: false,
          suunto: false,
          zwift: false,
          nolioWrite: false,
        },
      },
      workoutCount: 3,
      scheduledCount: 0,
      goalCount: 0,
    });
    expect(steps.filter((s) => s.done).map((s) => s.id)).toEqual([
      'reference',
      'connect',
      'workout',
    ]);
    expect(shouldShowGettingStarted(steps)).toBe(true);
  });

  it('does not count a Google login as a connected training app', () => {
    const [, connect] = buildGettingStartedSteps({
      user: {
        ...baseUser,
        linkedAccounts: {
          strava: false,
          google: true,
          garmin: false,
          polar: false,
          suunto: false,
          zwift: false,
          nolioWrite: false,
        },
      },
      workoutCount: 0,
      scheduledCount: 0,
      goalCount: 0,
    });
    expect(connect.done).toBe(false);
  });

  it('hides once four or more steps are done', () => {
    const steps = buildGettingStartedSteps({
      user: { ...baseUser, ftp: 250, linkedAccounts: { strava: true } as User['linkedAccounts'] },
      workoutCount: 1,
      scheduledCount: 1,
      goalCount: 0,
    });
    expect(shouldShowGettingStarted(steps)).toBe(false);
  });
});
