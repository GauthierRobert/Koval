import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { of, throwError } from 'rxjs';

import { PlanDetailPageComponent } from './plan-detail-page.component';
import { PlanService } from '../../../../services/plan.service';
import { ErrorToastService } from '../../../../services/error-toast.service';
import { ConfirmDialogService } from '../../../shared/confirm-dialog/confirm-dialog.service';
import { DayOfWeek, PlanDay, PlanWeek, TrainingPlan } from '../../../../models/plan.model';

/**
 * The page applies pure edits from plan-editing.ts: it shows the new plan optimistically
 * (restoreSelectedPlan) and saves it (updatePlan). These tests check what gets saved.
 */
describe('PlanDetailPageComponent — editing', () => {
  let component: PlanDetailPageComponent;
  let updatePlan: ReturnType<typeof vi.fn>;
  let restoreSelectedPlan: ReturnType<typeof vi.fn>;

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

  /** The plan passed to the last save. */
  const saved = (): TrainingPlan => updatePlan.mock.calls.at(-1)![1];

  function pick(day: DayOfWeek, editIndex: number | null): void {
    component.pickerWeekNumber = 1;
    component.pickerDayOfWeek = day;
    component.pickerEditIndex = editIndex;
  }

  beforeEach(() => {
    updatePlan = vi.fn(() => of({}));
    restoreSelectedPlan = vi.fn();
    TestBed.configureTestingModule({
      imports: [PlanDetailPageComponent],
      providers: [
        provideTranslateService(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: PlanService,
          useValue: {
            selectedPlan$: of(null),
            selectedPlanLoading$: of(false),
            progress$: of(null),
            analytics$: of(null),
            updatePlan,
            restoreSelectedPlan,
            loadPlan: () => undefined,
            loadProgress: () => undefined,
            loadAnalytics: () => undefined,
          },
        },
      ],
    });
    component = TestBed.createComponent(PlanDetailPageComponent).componentInstance;
  });

  it('adding to an empty day creates it with the workout and notes', () => {
    const plan = makePlan();
    pick('MONDAY', null);
    component.onPickerConfirmed(plan, { trainingId: 'swim-1', notes: 'Easy swim' });

    expect(saved().weeks[0].days).toEqual([
      { dayOfWeek: 'MONDAY', trainingIds: ['swim-1'], scheduledWorkoutIds: [], notes: 'Easy swim' },
    ]);
    expect(restoreSelectedPlan).toHaveBeenCalledWith(saved());
    // the original object is untouched
    expect(plan.weeks[0].days).toEqual([]);
  });

  it('adding to a day with a workout appends instead of replacing, without duplicates', () => {
    const plan = makePlan([
      { dayOfWeek: 'MONDAY', trainingIds: ['swim-1'], scheduledWorkoutIds: [] },
    ]);
    pick('MONDAY', null);
    component.onPickerConfirmed(plan, { trainingId: 'bike-1', notes: '' });
    expect(saved().weeks[0].days[0].trainingIds).toEqual(['swim-1', 'bike-1']);

    component.onPickerConfirmed(plan, { trainingId: 'swim-1', notes: '' });
    expect(saved().weeks[0].days[0].trainingIds).toEqual(['swim-1']);
  });

  it('editing replaces only the targeted workout', () => {
    const plan = makePlan([
      { dayOfWeek: 'MONDAY', trainingIds: ['swim-1', 'bike-1'], scheduledWorkoutIds: [] },
    ]);
    pick('MONDAY', 1);
    component.onPickerConfirmed(plan, { trainingId: 'run-1', notes: '' });
    expect(saved().weeks[0].days[0].trainingIds).toEqual(['swim-1', 'run-1']);
  });

  it('removing via the picker drops only that workout, and the day when it was the last', () => {
    const plan = makePlan([
      { dayOfWeek: 'MONDAY', trainingIds: ['swim-1', 'bike-1'], scheduledWorkoutIds: [] },
    ]);
    pick('MONDAY', 0);
    component.onPickerConfirmed(plan, null);
    expect(saved().weeks[0].days[0].trainingIds).toEqual(['bike-1']);

    const single = makePlan([
      { dayOfWeek: 'MONDAY', trainingIds: ['swim-1'], scheduledWorkoutIds: [] },
    ]);
    component.onPickerConfirmed(single, null);
    expect(saved().weeks[0].days).toEqual([]);
  });

  it('cancelling the picker in add mode saves nothing', () => {
    pick('MONDAY', null);
    component.onPickerConfirmed(makePlan(), null);
    expect(updatePlan).not.toHaveBeenCalled();
  });

  it('week actions duplicate and add weeks, keeping durationWeeks in sync', () => {
    const plan = makePlan([
      { dayOfWeek: 'TUESDAY', trainingIds: ['bike-1'], scheduledWorkoutIds: [] },
    ]);
    component.onWeekAction(plan, plan.weeks[0], 'duplicate');
    expect(saved().weeks).toHaveLength(2);
    expect(saved().durationWeeks).toBe(2);
    expect(saved().weeks[1].days[0].trainingIds).toEqual(['bike-1']);

    component.addWeek(plan);
    expect(saved().weeks.map((w) => w.weekNumber)).toEqual([1, 2]);
  });

  it('removing a week with workouts asks first and keeps it when the user cancels', async () => {
    const ask = vi.spyOn(TestBed.inject(ConfirmDialogService), 'ask').mockResolvedValue(false);
    const plan = makePlan(
      [{ dayOfWeek: 'TUESDAY', trainingIds: ['bike-1'], scheduledWorkoutIds: [] }],
      [{ weekNumber: 2, days: [] }],
    );
    component.onWeekAction(plan, plan.weeks[0], 'remove');
    await Promise.resolve();
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ danger: true }));
    expect(updatePlan).not.toHaveBeenCalled();

    ask.mockResolvedValue(true);
    component.onWeekAction(plan, plan.weeks[0], 'remove');
    await vi.waitFor(() => expect(updatePlan).toHaveBeenCalled());
    expect(saved().weeks).toHaveLength(1);
  });

  it('removes an empty week without asking', async () => {
    const ask = vi.spyOn(TestBed.inject(ConfirmDialogService), 'ask');
    const plan = makePlan([], [{ weekNumber: 2, days: [] }]);
    component.onWeekAction(plan, plan.weeks[1], 'remove');
    await vi.waitFor(() => expect(updatePlan).toHaveBeenCalled());
    expect(ask).not.toHaveBeenCalled();
    expect(saved().weeks).toHaveLength(1);
  });

  it('moves a workout dragged to another week', () => {
    const plan = makePlan(
      [{ dayOfWeek: 'TUESDAY', trainingIds: ['bike-1'], scheduledWorkoutIds: [] }],
      [{ weekNumber: 2, days: [] }],
    );
    component.onWorkoutMoved(plan, {
      from: { weekNumber: 1, day: 'TUESDAY', index: 0 },
      to: { weekNumber: 2, day: 'FRIDAY', index: 0 },
    });
    expect(saved().weeks[0].days).toEqual([]);
    expect(saved().weeks[1].days[0]).toMatchObject({
      dayOfWeek: 'FRIDAY',
      trainingIds: ['bike-1'],
    });
  });

  it('rolls back to the previous plan and shows a toast when saving fails', () => {
    updatePlan.mockReturnValue(throwError(() => new Error('boom')));
    const toastSpy = vi.spyOn(TestBed.inject(ErrorToastService), 'show');
    const plan = makePlan([
      { dayOfWeek: 'MONDAY', trainingIds: ['swim-1'], scheduledWorkoutIds: [] },
    ]);
    pick('MONDAY', null);

    component.onPickerConfirmed(plan, { trainingId: 'bike-1', notes: '' });

    expect(restoreSelectedPlan).toHaveBeenLastCalledWith(plan);
    expect(toastSpy).toHaveBeenCalledWith('PLANS.SAVE_FAILED_REVERTED', 'warning');
  });
});
