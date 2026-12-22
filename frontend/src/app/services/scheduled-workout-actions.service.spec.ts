import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmDialogService } from '../components/shared/confirm-dialog/confirm-dialog.service';
import { CalendarService } from './calendar.service';
import { ScheduledWorkout } from './coach.service';
import { ErrorToastService, Toast } from './error-toast.service';
import { ScheduledWorkoutActionsService } from './scheduled-workout-actions.service';

const workout = { id: 'w1', status: 'PENDING', trainingTitle: 'Ride' } as ScheduledWorkout;

describe('ScheduledWorkoutActionsService skip', () => {
  let actions: ScheduledWorkoutActionsService;
  let toast: ErrorToastService;
  let toasts: Toast[] = [];
  const calendar = {
    markSkipped: vi.fn(() => of({ ...workout, status: 'SKIPPED' })),
    markCompleted: vi.fn(() => of({ ...workout, status: 'COMPLETED' })),
  };
  const statusShown = (): string => actions.withPendingSkips([workout])[0].status;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        { provide: CalendarService, useValue: calendar },
        { provide: ConfirmDialogService, useValue: {} },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
      ],
    });
    actions = TestBed.inject(ScheduledWorkoutActionsService);
    toast = TestBed.inject(ErrorToastService);
    toast.toasts$.subscribe((list) => (toasts = list));
    actions.skip(workout).subscribe();
  });

  afterEach(() => vi.useRealTimers());

  it('shows the workout as skipped at once and tells the server after the undo window', () => {
    expect(statusShown()).toBe('SKIPPED');
    expect(calendar.markSkipped).not.toHaveBeenCalled();
    vi.advanceTimersByTime(8000);
    expect(calendar.markSkipped).toHaveBeenCalledExactlyOnceWith('w1');
    expect(toasts).toEqual([]);
  });

  it('never reaches the server when undone', () => {
    toast.runAction(toasts[0].id);
    vi.advanceTimersByTime(20000);
    expect(statusShown()).toBe('PENDING');
    expect(calendar.markSkipped).not.toHaveBeenCalled();
  });

  it('is replaced by marking the workout done', () => {
    actions.complete(workout).subscribe();
    vi.advanceTimersByTime(20000);
    expect(calendar.markCompleted).toHaveBeenCalledOnce();
    expect(calendar.markSkipped).not.toHaveBeenCalled();
  });

  it('is sent, and no longer undoable, when the app goes away', () => {
    window.dispatchEvent(new Event('pagehide'));
    expect(calendar.markSkipped).toHaveBeenCalledOnce();
    expect(toasts).toEqual([]);
  });
});
