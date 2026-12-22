import { describe, expect, it } from 'vitest';
import { TrainingPlan } from '../../../models/plan.model';
import { PlanAnalytics, PlanProgress } from '../../../models/plan.model';
import {
  mondayOf,
  pausedWeek,
  planEnd,
  planTiming,
  planWorkouts,
  shownProgress,
  sortPlans,
  startDateFor,
  workoutsBetween,
} from './plan-status';

const plan = (over: Partial<TrainingPlan> = {}): TrainingPlan => ({
  id: 'p',
  title: 'Base',
  sportType: 'CYCLING',
  createdBy: 'me',
  startDate: '2030-01-07',
  durationWeeks: 2,
  status: 'ACTIVE',
  weeks: [
    { weekNumber: 1, days: [] },
    { weekNumber: 2, days: [] },
  ],
  athleteIds: [],
  createdAt: '2030-01-01T00:00:00Z',
  ...over,
});

describe('planTiming', () => {
  it('has no timing without a start date', () => {
    expect(planTiming(plan({ startDate: '' }), '2030-01-07')).toBeNull();
  });

  it('counts weeks from the start date', () => {
    expect(planTiming(plan(), '2030-01-06')).toEqual({ state: 'upcoming', week: 1 });
    expect(planTiming(plan(), '2030-01-07')).toEqual({ state: 'running', week: 1 });
    expect(planTiming(plan(), '2030-01-13')).toEqual({ state: 'running', week: 1 });
    expect(planTiming(plan(), '2030-01-14')).toEqual({ state: 'running', week: 2 });
    expect(planTiming(plan(), '2030-01-21')).toEqual({ state: 'over', week: 2 });
  });
});

describe('planWorkouts', () => {
  it('counts workouts, not days', () => {
    const days = [
      { dayOfWeek: 'MONDAY' as const, trainingIds: ['a', 'b'], scheduledWorkoutIds: [] },
      { dayOfWeek: 'FRIDAY' as const, trainingIds: [], scheduledWorkoutIds: [] },
    ];
    expect(planWorkouts(plan({ weeks: [{ weekNumber: 1, days }] }))).toBe(2);
  });
});

describe('sortPlans', () => {
  it('puts the plan being followed first and finished ones last', () => {
    const ids = sortPlans([
      plan({ id: 'done', status: 'COMPLETED' }),
      plan({ id: 'draft', status: 'DRAFT' }),
      plan({ id: 'now', status: 'ACTIVE' }),
    ]).map((p) => p.id);
    expect(ids).toEqual(['now', 'draft', 'done']);
  });
});

describe('resuming a paused plan', () => {
  const week = (weekNumber: number, days: [trainings: number, onCalendar: boolean][]) => ({
    weekNumber,
    days: days.map(([n, on]) => ({
      dayOfWeek: 'MONDAY' as const,
      trainingIds: Array.from({ length: n }, (_, i) => `t${i}`),
      scheduledWorkoutIds: on ? ['sw'] : [],
    })),
  });

  it('stops in the week that lost some of its workouts', () => {
    const weeks = [
      week(1, [[1, true]]),
      week(2, [
        [1, true],
        [1, false],
      ]),
      week(3, [[1, false]]),
    ];
    expect(pausedWeek({ weeks }, null)).toBe(2);
  });

  it('continues with the next week when the last one was finished', () => {
    const weeks = [week(1, [[1, true]]), week(2, [[1, false]])];
    expect(pausedWeek({ weeks }, null)).toBe(2);
    expect(pausedWeek({ weeks: [week(1, [[1, true]])] }, null)).toBe(1);
  });

  it('falls back to what was done, then to the first week', () => {
    const weeks = [week(1, [[1, false]]), week(2, [[1, false]]), week(3, [[1, false]])];
    const analytics = {
      weeklyBreakdown: [
        { weekNumber: 1, workoutsCompleted: 2, workoutsTotal: 2 },
        { weekNumber: 2, workoutsCompleted: 1, workoutsTotal: 2 },
        { weekNumber: 3, workoutsCompleted: 0, workoutsTotal: 2 },
      ],
    } as PlanAnalytics;
    expect(pausedWeek({ weeks }, analytics)).toBe(2);
    expect(pausedWeek({ weeks }, null)).toBe(1);
  });

  it('moves the start back so that the chosen week begins on the chosen Monday', () => {
    expect(mondayOf('2030-01-09')).toBe('2030-01-07');
    expect(startDateFor('2030-01-21', 1)).toBe('2030-01-21');
    expect(startDateFor('2030-01-23', 3)).toBe('2030-01-07');
    expect(planEnd('2030-01-07', 2)).toBe('2030-01-20');
  });

  it('counts the earlier workouts activating brings back before the chosen week', () => {
    const weeks = [week(1, [[2, false]]), week(2, [[1, false]]), week(3, [[1, false]])];
    // Week 2 starts on the 14th: week 1 falls on the 7th, still ahead on the 7th but not the 8th.
    expect(workoutsBetween({ weeks }, '2030-01-07', '2030-01-07', '2030-01-14')).toBe(2);
    expect(workoutsBetween({ weeks }, '2030-01-07', '2030-01-08', '2030-01-14')).toBe(0);
  });

  it('measures a paused plan against everything it plans', () => {
    const paused = plan({ status: 'PAUSED', weeks: [week(1, [[2, true]]), week(2, [[2, false]])] });
    const progress = { completedWorkouts: 1, totalWorkouts: 1, completionPercent: 100 };
    expect(shownProgress(paused, progress as PlanProgress)).toMatchObject({
      totalWorkouts: 4,
      completionPercent: 25,
    });
  });
});
