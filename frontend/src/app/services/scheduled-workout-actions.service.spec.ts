import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmDialogService } from '../components/shared/confirm-dialog/confirm-dialog.service';
import { AuthService } from './auth.service';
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

describe('ScheduledWorkoutActionsService skip', () => {
  let actions: ScheduledWorkoutActionsService;
  let toast: ErrorToastService;
  let toasts: Toast[] = [];
  const calendar = {
    markSkipped: vi.fn(() => of({ ...workout, status: 'SKIPPED' })),
    markSkippedAs: vi.fn(async () => true),
    markCompleted: vi.fn(() => of({ ...workout, status: 'COMPLETED' })),
    deleteScheduledWorkout: vi.fn(() => of(undefined)),
  };
  const ask = vi.fn(async (_question: { message: string }) => false);
  let user$: BehaviorSubject<{ id: string } | null>;
  const statusShown = (): string => actions.withPendingSkips([workout])[0].status;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    localStorage.setItem('token', 'mine');
    user$ = new BehaviorSubject<{ id: string } | null>({ id: 'me' });
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { user$ } },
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
    actions.skip(workout).subscribe();
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.removeItem('token');
    // Instances of earlier tests still listen for pagehide: leave them nothing to send.
    TestBed.resetTestingModule();
  });

  it('shows the workout as skipped at once and tells the server after the undo window', () => {
    expect(statusShown()).toBe('SKIPPED');
    expect(calendar.markSkipped).not.toHaveBeenCalled();
    vi.advanceTimersByTime(8000);
    expect(calendar.markSkipped).toHaveBeenCalledExactlyOnceWith('w1');
    expect(toasts).toEqual([]);
  });

  it('waits while the athlete is on the Undo toast', () => {
    toast.hold(true);
    vi.advanceTimersByTime(20000);
    expect(calendar.markSkipped).not.toHaveBeenCalled();
    expect(toasts).toHaveLength(1);
    toast.hold(false);
    expect(calendar.markSkipped).toHaveBeenCalledExactlyOnceWith('w1');
    expect(toasts).toEqual([]);
  });

  it('never reaches the server when undone, even late', () => {
    toast.hold(true);
    vi.advanceTimersByTime(20000);
    toast.runAction(toasts[0].id);
    toast.hold(false);
    vi.advanceTimersByTime(20000);
    expect(statusShown()).toBe('PENDING');
    expect(calendar.markSkipped).not.toHaveBeenCalled();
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

  it('is not lost when marking the workout done fails', () => {
    calendar.markCompleted.mockReturnValueOnce(throwError(() => new Error('503')));
    actions.complete(workout).subscribe({ error: () => undefined });
    expect(statusShown()).toBe('SKIPPED');
    vi.advanceTimersByTime(8000);
    expect(calendar.markSkipped).toHaveBeenCalledExactlyOnceWith('w1');
  });

  it('is not lost when removing the workout fails, and goes with it otherwise', async () => {
    ask.mockResolvedValue(true);
    calendar.deleteScheduledWorkout.mockReturnValueOnce(throwError(() => new Error('503')));
    actions.remove(workout).subscribe({ error: () => undefined });
    await vi.advanceTimersByTimeAsync(10);
    expect(statusShown()).toBe('SKIPPED');
    actions.remove(workout).subscribe();
    await vi.advanceTimersByTimeAsync(20000);
    expect(calendar.deleteScheduledWorkout).toHaveBeenCalledTimes(2);
    expect(calendar.markSkipped).not.toHaveBeenCalled();
    ask.mockResolvedValue(false);
  });

  it('is sent, and no longer undoable, when the app goes away', () => {
    window.dispatchEvent(new Event('pagehide'));
    expect(calendar.markSkippedAs).toHaveBeenCalledExactlyOnceWith('mine', 'w1');
    expect(toasts).toEqual([]);
  });

  it('is still sent for its own account after signing out', () => {
    localStorage.removeItem('token');
    window.dispatchEvent(new Event('pagehide'));
    expect(calendar.markSkippedAs).toHaveBeenCalledExactlyOnceWith('mine', 'w1');
    expect(calendar.markSkipped).not.toHaveBeenCalled();
  });

  it('is never sent as the next account when another one signs in', () => {
    localStorage.setItem('token', 'theirs');
    user$.next({ id: 'them' });
    expect(calendar.markSkippedAs).toHaveBeenCalledExactlyOnceWith('mine', 'w1');
    expect(toasts).toEqual([]);
    vi.advanceTimersByTime(20000);
    expect(calendar.markSkipped).not.toHaveBeenCalled();
  });

  it('stays undoable when the same account is only updated', () => {
    user$.next({ id: 'me' });
    expect(calendar.markSkippedAs).not.toHaveBeenCalled();
    expect(toasts).toHaveLength(1);
  });

  it('says so when a skip sent on the way out did not work', async () => {
    calendar.markSkippedAs.mockResolvedValueOnce(false);
    window.dispatchEvent(new Event('pagehide'));
    await Promise.resolve();
    expect(toasts.map((t) => t.message)).toEqual(['CALENDAR.SKIP_FAILED']);
    expect(statusShown()).toBe('PENDING');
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
