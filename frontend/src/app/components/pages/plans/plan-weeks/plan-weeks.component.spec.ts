import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { beforeEach, describe, expect, it, Mock, vi } from 'vitest';

import { PlanWeeksComponent } from './plan-weeks.component';
import { ConfirmDialogService } from '../../../shared/confirm-dialog/confirm-dialog.service';
import { DayOfWeek, PlanDay, PlanWeek, TrainingPlan } from '../../../../models/plan.model';

/** Edits are pure functions from plan-editing.ts: these tests check which plan is emitted. */
describe('PlanWeeksComponent — editing', () => {
  let fixture: ComponentFixture<PlanWeeksComponent>;
  let component: PlanWeeksComponent;
  let edited: Mock<(plan: TrainingPlan) => void>;

  function makePlan(days: PlanDay[] = [], extraWeeks: PlanWeek[] = []): TrainingPlan {
    return {
      id: 'plan-1',
      title: 'Tri base',
      sportType: 'BRICK',
      createdBy: 'me',
      startDate: '2030-01-07',
      durationWeeks: 1 + extraWeeks.length,
      status: 'DRAFT',
      weeks: [{ weekNumber: 1, days }, ...extraWeeks],
      athleteIds: [],
      createdAt: '2030-01-01T00:00:00Z',
    };
  }

  /** The last plan emitted. */
  const saved = (): TrainingPlan => edited.mock.calls.at(-1)![0];

  function showPlan(days: PlanDay[] = [], extraWeeks: PlanWeek[] = []): TrainingPlan {
    return show(makePlan(days, extraWeeks));
  }

  function show(plan: TrainingPlan): TrainingPlan {
    fixture.componentRef.setInput('plan', plan);
    return plan;
  }

  function pick(day: DayOfWeek, index: number | null): void {
    component.picking.set({ weekNumber: 1, day, index });
  }

  beforeEach(() => {
    edited = vi.fn();
    TestBed.configureTestingModule({
      imports: [PlanWeeksComponent],
      providers: [provideTranslateService()],
    });
    fixture = TestBed.createComponent(PlanWeeksComponent);
    component = fixture.componentInstance;
    component.edited.subscribe(edited);
  });

  it('adding to an empty day creates it with the workout and notes', () => {
    const plan = showPlan();
    pick('MONDAY', null);
    component.onPicked({ trainingId: 'swim-1', notes: 'Easy swim' });

    expect(saved().weeks[0].days).toEqual([
      { dayOfWeek: 'MONDAY', trainingIds: ['swim-1'], scheduledWorkoutIds: [], notes: 'Easy swim' },
    ]);
    // the original object is untouched
    expect(plan.weeks[0].days).toEqual([]);
  });

  it('adding to a day with a workout appends instead of replacing, without duplicates', () => {
    showPlan([{ dayOfWeek: 'MONDAY', trainingIds: ['swim-1'], scheduledWorkoutIds: [] }]);
    pick('MONDAY', null);
    component.onPicked({ trainingId: 'bike-1', notes: '' });
    expect(saved().weeks[0].days[0].trainingIds).toEqual(['swim-1', 'bike-1']);

    pick('MONDAY', null);
    component.onPicked({ trainingId: 'swim-1', notes: '' });
    expect(saved().weeks[0].days[0].trainingIds).toEqual(['swim-1']);
  });

  it('editing replaces only the targeted workout', () => {
    showPlan([{ dayOfWeek: 'MONDAY', trainingIds: ['swim-1', 'bike-1'], scheduledWorkoutIds: [] }]);
    pick('MONDAY', 1);
    component.onPicked({ trainingId: 'run-1', notes: '' });
    expect(saved().weeks[0].days[0].trainingIds).toEqual(['swim-1', 'run-1']);
  });

  it('removing via the picker drops only that workout, and the day when it was the last', () => {
    showPlan([{ dayOfWeek: 'MONDAY', trainingIds: ['swim-1', 'bike-1'], scheduledWorkoutIds: [] }]);
    pick('MONDAY', 0);
    component.onPicked(null);
    expect(saved().weeks[0].days[0].trainingIds).toEqual(['bike-1']);

    showPlan([{ dayOfWeek: 'MONDAY', trainingIds: ['swim-1'], scheduledWorkoutIds: [] }]);
    pick('MONDAY', 0);
    component.onPicked(null);
    expect(saved().weeks[0].days).toEqual([]);
  });

  it('cancelling the picker in add mode saves nothing', () => {
    showPlan();
    pick('MONDAY', null);
    component.onPicked(null);
    expect(edited).not.toHaveBeenCalled();
  });

  it('week actions duplicate and add weeks, keeping durationWeeks in sync', () => {
    const plan = showPlan([
      { dayOfWeek: 'TUESDAY', trainingIds: ['bike-1'], scheduledWorkoutIds: [] },
    ]);
    component.onWeekAction(plan.weeks[0], 'duplicate');
    expect(saved().weeks).toHaveLength(2);
    expect(saved().durationWeeks).toBe(2);
    expect(saved().weeks[1].days[0].trainingIds).toEqual(['bike-1']);

    component.addWeek();
    expect(saved().weeks.map((w) => w.weekNumber)).toEqual([1, 2]);
  });

  it('removing a week with workouts asks first and keeps it when the user cancels', async () => {
    const ask = vi.spyOn(TestBed.inject(ConfirmDialogService), 'ask').mockResolvedValue(false);
    const plan = showPlan(
      [{ dayOfWeek: 'TUESDAY', trainingIds: ['bike-1'], scheduledWorkoutIds: [] }],
      [{ weekNumber: 2, days: [] }],
    );
    component.onWeekAction(plan.weeks[0], 'remove');
    await Promise.resolve();
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ danger: true }));
    expect(edited).not.toHaveBeenCalled();

    ask.mockResolvedValue(true);
    component.onWeekAction(plan.weeks[0], 'remove');
    await vi.waitFor(() => expect(edited).toHaveBeenCalled());
    expect(saved().weeks).toHaveLength(1);
  });

  it('removes an empty week without asking', async () => {
    const ask = vi.spyOn(TestBed.inject(ConfirmDialogService), 'ask');
    const plan = showPlan([], [{ weekNumber: 2, days: [] }]);
    component.onWeekAction(plan.weeks[1], 'remove');
    await vi.waitFor(() => expect(edited).toHaveBeenCalled());
    expect(ask).not.toHaveBeenCalled();
    expect(saved().weeks).toHaveLength(1);
  });

  it('moves a workout dragged to another week', () => {
    showPlan(
      [{ dayOfWeek: 'TUESDAY', trainingIds: ['bike-1'], scheduledWorkoutIds: [] }],
      [{ weekNumber: 2, days: [] }],
    );
    component.moveWorkout({
      from: { weekNumber: 1, day: 'TUESDAY', index: 0 },
      to: { weekNumber: 2, day: 'FRIDAY', index: 0 },
    });
    expect(saved().weeks[0].days).toEqual([]);
    expect(saved().weeks[1].days[0]).toMatchObject({
      dayOfWeek: 'FRIDAY',
      trainingIds: ['bike-1'],
    });
  });

  it('opens the week in progress and folds what is behind', () => {
    const plan = show({
      ...makePlan(
        [],
        [2, 3].map((weekNumber) => ({ weekNumber, days: [] })),
      ),
      status: 'ACTIVE',
    });
    fixture.componentRef.setInput('focusWeek', 2);
    expect(plan.weeks.map((w) => component.isOpen(w))).toEqual([false, true, true]);

    component.setAll(false);
    expect(plan.weeks.some((w) => component.isOpen(w))).toBe(false);
    component.show(3);
    expect(component.isOpen(plan.weeks[2])).toBe(true);
  });
});
