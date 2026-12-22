import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmDialogService } from '../components/shared/confirm-dialog/confirm-dialog.service';
import { toDateKey } from '../utils/date.utils';
import { CalendarService } from './calendar.service';
import { ScheduledWorkout } from './coach.service';
import { ErrorToastService, Toast } from './error-toast.service';
import { ScheduledWorkoutActionsService } from './scheduled-workout-actions.service';

const workout = {
  id: 'w1',
  status: 'PENDING',
  trainingTitle: 'Ride',
  scheduledDate: '2026-12-23',
} as ScheduledWorkout;

describe('ScheduledWorkoutActionsService', () => {
  let actions: ScheduledWorkoutActionsService;
  let toast: ErrorToastService;
  let toasts: Toast[] = [];
  let changes = 0;
  // The answers of the server lack the title of the workout.
  const answer = (status: string) => of({ id: 'w1', status } as ScheduledWorkout);
  const calendar = {
    markSkipped: vi.fn(() => answer('SKIPPED')),
    unskip: vi.fn(() => answer('PENDING')),
    markCompleted: vi.fn(() => answer('COMPLETED')),
    rescheduleWorkout: vi.fn(() => answer('PENDING')),
    deleteScheduledWorkout: vi.fn(() => of(undefined)),
  };
  const ask = vi.fn(async (_question: { message: string }) => true);

  beforeEach(() => {
    vi.clearAllMocks();
    changes = 0;
    TestBed.configureTestingModule({
      providers: [
        { provide: CalendarService, useValue: calendar },
        { provide: ConfirmDialogService, useValue: { ask } },
        {
          provide: TranslateService,
          useValue: { instant: (key: string) => key, getCurrentLang: () => 'en' },
        },
      ],
    });
    actions = TestBed.inject(ScheduledWorkoutActionsService);
    toast = TestBed.inject(ErrorToastService);
    toast.toasts$.subscribe((list) => (toasts = list));
    actions.changed$.subscribe(() => changes++);
  });

  it('skips at once, and keeps what the answer leaves out', () => {
    let skipped: ScheduledWorkout | undefined;
    actions.skip(workout).subscribe((w) => (skipped = w));
    expect(calendar.markSkipped).toHaveBeenCalledExactlyOnceWith('w1');
    expect(skipped).toMatchObject({ status: 'SKIPPED', trainingTitle: 'Ride' });
    expect(changes).toBe(1);
  });

  it('takes a skip back on the server', () => {
    actions.skip(workout).subscribe();
    toast.runAction(toasts[0].id);
    expect(calendar.unskip).toHaveBeenCalledExactlyOnceWith('w1');
    expect(changes).toBe(2);
    expect(toasts).toEqual([]);
  });

  it('offers no undo when the skip failed', () => {
    calendar.markSkipped.mockReturnValueOnce(throwError(() => new Error('503')));
    const failed = vi.fn();
    actions.skip(workout).subscribe({ error: failed });
    expect(failed).toHaveBeenCalledOnce();
    expect(toasts).toEqual([]);
    expect(changes).toBe(0);
  });

  it('plans a workout skipped earlier again', () => {
    let planned: ScheduledWorkout | undefined;
    const today = toDateKey(new Date());
    actions
      .unskip({ ...workout, status: 'SKIPPED', scheduledDate: today })
      .subscribe((w) => (planned = w));
    expect(planned).toMatchObject({ status: 'PENDING', trainingTitle: 'Ride' });
    expect(toasts.map((t) => t.message)).toEqual(['CALENDAR.UNSKIPPED']);
  });

  it('says that a skip taken back on a past day leaves a missed workout', () => {
    actions.unskip({ ...workout, status: 'SKIPPED', scheduledDate: '2020-01-06' }).subscribe();
    expect(toasts.map((t) => t.message)).toEqual(['CALENDAR.UNSKIPPED_PAST']);
  });

  it('no longer offers to undo a skip once the workout is done, moved or removed', async () => {
    const offered = () => toasts.filter((t) => t.action).map((t) => t.message);
    actions.skip(workout).subscribe();
    actions.complete(workout).subscribe();
    expect(offered()).toEqual([]);

    actions.skip(workout).subscribe();
    actions.move(workout, '2026-12-24').subscribe();
    expect(offered()).toEqual(['CALENDAR.MOVED_TO']);

    actions.remove(workout).subscribe();
    await vi.waitFor(() => expect(offered()).toEqual([]));
  });

  it('does not promise the workout is kept when it was deleted already', () => {
    actions.remove(workout).subscribe();
    actions.remove(workout, false).subscribe();
    expect(ask.mock.calls.map(([question]) => question.message)).toEqual([
      'CALENDAR.REMOVE_MESSAGE',
      'CALENDAR.REMOVE_MESSAGE_GONE',
    ]);
  });
});
