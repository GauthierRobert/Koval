import { User } from '../../../../models/user.model';

export type GettingStartedStepId = 'reference' | 'connect' | 'workout' | 'schedule' | 'goal';

export interface GettingStartedStep {
  id: GettingStartedStepId;
  labelKey: string;
  hintKey: string;
  done: boolean;
  /** Router link for the step's action; null when the action opens a dialog instead. */
  route: string | null;
}

export interface GettingStartedInput {
  user: User | null;
  workoutCount: number;
  scheduledCount: number;
  goalCount: number;
}

const DEVICE_ACCOUNTS = ['strava', 'garmin', 'polar', 'suunto', 'coros', 'zwift'] as const;

/** Build the ordered onboarding checklist from what the account already has. */
export function buildGettingStartedSteps(input: GettingStartedInput): GettingStartedStep[] {
  const { user } = input;
  const hasReference = !!(user?.ftp || user?.functionalThresholdPace || user?.criticalSwimSpeed);
  const linked = user?.linkedAccounts;
  const hasConnectedApp = !!linked && DEVICE_ACCOUNTS.some((k) => linked[k]);
  return [
    {
      id: 'reference',
      labelKey: 'DASHBOARD.GS_REFERENCE',
      hintKey: 'DASHBOARD.GS_REFERENCE_HINT',
      done: hasReference,
      route: '/analytics/reference-values',
    },
    {
      id: 'connect',
      labelKey: 'DASHBOARD.GS_CONNECT',
      hintKey: 'DASHBOARD.GS_CONNECT_HINT',
      done: hasConnectedApp,
      route: null,
    },
    {
      id: 'workout',
      labelKey: 'DASHBOARD.GS_WORKOUT',
      hintKey: 'DASHBOARD.GS_WORKOUT_HINT',
      done: input.workoutCount > 0,
      route: '/trainings/new',
    },
    {
      id: 'schedule',
      labelKey: 'DASHBOARD.GS_SCHEDULE',
      hintKey: 'DASHBOARD.GS_SCHEDULE_HINT',
      done: input.scheduledCount > 0,
      route: '/calendar',
    },
    {
      id: 'goal',
      labelKey: 'DASHBOARD.GS_GOAL',
      hintKey: 'DASHBOARD.GS_GOAL_HINT',
      done: input.goalCount > 0,
      route: '/goals',
    },
  ];
}

/**
 * The checklist is for new accounts: hide it once most steps are done so established
 * athletes are not nagged about the one feature they never use.
 */
export function shouldShowGettingStarted(steps: GettingStartedStep[]): boolean {
  return steps.filter((s) => s.done).length < 4;
}
