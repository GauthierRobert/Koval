import { describe, expect, it } from 'vitest';
import { TrainingPlan } from '../../../models/plan.model';
import { Training } from '../../../models/training.model';
import {
  addWeek,
  addWorkout,
  clearWeek,
  copyWeekToFollowing,
  duplicateWeek,
  moveWorkout,
  neighbourDay,
  removeWeek,
  removeWorkout,
  replaceWorkout,
  setDayNotes,
  weekTotals,
} from './plan-editing';

function plan(): TrainingPlan {
  return {
    id: 'p',
    title: 'P',
    sportType: 'CYCLING',
    createdBy: 'u',
    startDate: '',
    durationWeeks: 3,
    status: 'DRAFT',
    athleteIds: [],
    createdAt: '',
    weeks: [
      {
        weekNumber: 1,
        label: 'Base',
        days: [
          { dayOfWeek: 'TUESDAY', trainingIds: ['a'], scheduledWorkoutIds: ['s1'] },
          { dayOfWeek: 'SATURDAY', trainingIds: ['b', 'c'], scheduledWorkoutIds: [] },
        ],
      },
      { weekNumber: 2, days: [] },
      { weekNumber: 3, label: 'Taper', days: [] },
    ],
  };
}

describe('plan editing', () => {
  it('adds and removes weeks, renumbering and syncing durationWeeks', () => {
    const added = addWeek(plan());
    expect(added.weeks.map((w) => w.weekNumber)).toEqual([1, 2, 3, 4]);
    expect(added.durationWeeks).toBe(4);
    const removed = removeWeek(added, 2);
    expect(removed.weeks.map((w) => w.label)).toEqual(['Base', 'Taper', undefined]);
    expect(removed.durationWeeks).toBe(3);
  });

  it('never removes the last week', () => {
    const one = removeWeek(removeWeek(plan(), 3), 2);
    expect(removeWeek(one, 1).weeks).toHaveLength(1);
  });

  it('duplicates a week after itself without copying calendar links', () => {
    const p = duplicateWeek(plan(), 1);
    expect(p.weeks).toHaveLength(4);
    expect(p.weeks[1].days[0].trainingIds).toEqual(['a']);
    expect(p.weeks[1].days[0].scheduledWorkoutIds).toEqual([]);
    expect(p.weeks[2].weekNumber).toBe(3);
    // original untouched
    expect(plan().weeks).toHaveLength(3);
  });

  it('copies a week to all following weeks and clears a week', () => {
    const p = copyWeekToFollowing(plan(), 1);
    expect(p.weeks[2].days).toHaveLength(2);
    expect(p.weeks[2].label).toBe('Taper');
    expect(clearWeek(p, 1).weeks[0].days).toEqual([]);
  });

  it('adds, removes and moves workouts between days', () => {
    let p = addWorkout(plan(), 2, 'MONDAY', 'x');
    expect(p.weeks[1].days[0]).toMatchObject({ dayOfWeek: 'MONDAY', trainingIds: ['x'] });
    p = moveWorkout(
      p,
      { weekNumber: 1, day: 'SATURDAY', index: 1 },
      { weekNumber: 2, day: 'MONDAY', index: 0 },
    );
    expect(p.weeks[1].days[0].trainingIds).toEqual(['c', 'x']);
    expect(p.weeks[0].days[1].trainingIds).toEqual(['b']);
    p = removeWorkout(p, { weekNumber: 1, day: 'TUESDAY', index: 0 });
    expect(p.weeks[0].days.map((d) => d.dayOfWeek)).toEqual(['SATURDAY']);
  });

  it('reorders within a day', () => {
    const p = moveWorkout(
      plan(),
      { weekNumber: 1, day: 'SATURDAY', index: 0 },
      { weekNumber: 1, day: 'SATURDAY', index: 1 },
    );
    expect(p.weeks[0].days[1].trainingIds).toEqual(['c', 'b']);
  });

  it('finds the day before and after across weeks, and stops at the ends of the plan', () => {
    const slot = { weekNumber: 1, day: 'SUNDAY' as const, index: 0 };
    expect(neighbourDay(slot, 1, 3)).toEqual({ weekNumber: 2, day: 'MONDAY' });
    expect(neighbourDay({ ...slot, weekNumber: 2, day: 'MONDAY' }, -1, 3)).toEqual({
      weekNumber: 1,
      day: 'SUNDAY',
    });
    expect(neighbourDay({ ...slot, day: 'MONDAY' }, -1, 3)).toBeNull();
    expect(neighbourDay({ ...slot, weekNumber: 3 }, 1, 3)).toBeNull();
  });

  it('sums planned volume', () => {
    const t = (id: string, s: number, tss: number) =>
      [id, { id, estimatedDurationSeconds: s, estimatedTss: tss } as Training] as const;
    const map = new Map([t('a', 3600, 60), t('b', 1800, 30)]);
    expect(weekTotals(plan().weeks[0], map)).toEqual({
      workouts: 3,
      durationSeconds: 5400,
      tss: 90,
    });
  });

  it('replaces a workout and sets notes', () => {
    let p = replaceWorkout(plan(), { weekNumber: 1, day: 'SATURDAY', index: 0 }, 'z');
    expect(p.weeks[0].days[1].trainingIds).toEqual(['z', 'c']);
    p = replaceWorkout(p, { weekNumber: 1, day: 'SATURDAY', index: 0 }, 'c');
    expect(p.weeks[0].days[1].trainingIds).toEqual(['c']);
    p = setDayNotes(p, 1, 'SATURDAY', '  Long ride ');
    expect(p.weeks[0].days[1].notes).toBe('Long ride');
  });
});
