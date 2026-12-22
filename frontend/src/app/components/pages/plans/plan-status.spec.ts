import { describe, expect, it } from 'vitest';
import { TrainingPlan } from '../../../models/plan.model';
import { planTiming, planWorkouts, sortPlans } from './plan-status';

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
