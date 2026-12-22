import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { of, throwError } from 'rxjs';

import { hasFeedbackContent, WorkoutFeedbackComponent } from './workout-feedback.component';
import { CalendarService } from '../../../services/calendar.service';
import { ScheduledWorkout } from '../../../services/coach.service';

const workout = (over: Partial<ScheduledWorkout> = {}): ScheduledWorkout =>
  ({
    id: 'sw-1',
    trainingId: 't-1',
    athleteId: 'me',
    assignedBy: 'coach',
    scheduledDate: '2026-12-01',
    status: 'COMPLETED',
    sportType: 'CYCLING',
    ...over,
  }) as ScheduledWorkout;

describe('WorkoutFeedbackComponent', () => {
  let saveFeedback: ReturnType<typeof vi.fn>;
  let component: WorkoutFeedbackComponent;

  beforeEach(() => {
    TestBed.resetTestingModule();
    saveFeedback = vi.fn((_id: string, f: object) =>
      of(workout({ feedback: { ...f, updatedAt: '2026-12-01T10:00:00' } })),
    );
    TestBed.configureTestingModule({
      imports: [WorkoutFeedbackComponent],
      providers: [
        provideTranslateService(),
        { provide: CalendarService, useValue: { saveFeedback } },
      ],
    });
    component = TestBed.createComponent(WorkoutFeedbackComponent).componentInstance;
    component.workout = workout();
    component.editable = true;
  });

  it('needs at least one value before saving', () => {
    expect(component.canSave()).toBe(false);
    component.setComment('   ');
    expect(component.canSave()).toBe(false);
    component.setFeeling(4);
    expect(component.canSave()).toBe(true);
    expect(hasFeedbackContent({ rpe: 7 })).toBe(true);
  });

  it('sends trimmed values and shows the saved feedback', () => {
    const saved: ScheduledWorkout[] = [];
    component.saved.subscribe((w) => saved.push(w));
    component.setFeeling(2);
    component.setRpe(8);
    component.setComment('  heavy legs ');
    component.save();

    expect(saveFeedback).toHaveBeenCalledWith('sw-1', {
      comment: 'heavy legs',
      feeling: 2,
      rpe: 8,
    });
    expect(component.feedback()?.feeling).toBe(2);
    expect(component.editing()).toBe(false);
    expect(saved).toHaveLength(1);
  });

  it('toggles a feeling off when clicked twice', () => {
    component.setFeeling(3);
    component.setFeeling(3);
    expect(component.feeling()).toBeNull();
  });

  it('toggles the effort off when clicked twice', () => {
    component.setRpe(6);
    expect(component.rpe()).toBe(6);
    component.setRpe(6);
    expect(component.rpe()).toBeNull();
  });

  it('says what is missing instead of saving nothing', () => {
    component.save();
    expect(component.nothingToSave()).toBe(true);
    expect(saveFeedback).not.toHaveBeenCalled();
    component.setFeeling(4);
    component.save();
    expect(component.nothingToSave()).toBe(false);
    expect(saveFeedback).toHaveBeenCalledOnce();
  });

  it('keeps a comment being typed when the workout is marked as done meanwhile', () => {
    component.workout = workout({ status: 'MISSED' });
    component.setComment('ran late');
    component.workout = workout({ status: 'COMPLETED' });
    expect(component.comment()).toBe('ran late');
    expect(component.dirty()).toBe(true);
    component.workout = workout({ id: 'sw-2' });
    expect(component.comment()).toBe('');
  });

  it('keeps what was entered, and the reason, when saving fails', () => {
    const failure = { status: 503 };
    saveFeedback.mockReturnValueOnce(throwError(() => failure));
    component.setComment('heavy legs');
    component.save();
    expect(component.saveError()).toBe(failure);
    expect(component.saving()).toBe(false);
    expect(component.comment()).toBe('heavy legs');
  });

  it('asks what happened, without an effort scale, when the workout was not done', () => {
    expect(component.done()).toBe(true);
    component.workout = workout({ status: 'SKIPPED' });
    expect(component.done()).toBe(false);
    expect(component.titleKey()).toBe('WORKOUT_FEEDBACK.TITLE_NOT_DONE');
  });

  it('prefills the form from existing feedback when editing', () => {
    component.workout = workout({ feedback: { feeling: 5, rpe: 4, comment: 'easy' } });
    component.startEditing();
    expect(component.feeling()).toBe(5);
    expect(component.rpe()).toBe(4);
    expect(component.comment()).toBe('easy');
  });
});
