import { inject, Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { defer, from, Observable, of, Subject, throwError } from 'rxjs';
import {
  catchError,
  distinctUntilChanged,
  filter,
  map,
  skip,
  switchMap,
  take,
  tap,
} from 'rxjs/operators';
import { ConfirmDialogService } from '../components/shared/confirm-dialog/confirm-dialog.service';
import { formatDayHeader } from '../utils/date.utils';
import { AuthService } from './auth.service';
import { CalendarService } from './calendar.service';
import { ScheduledWorkout } from './coach.service';
import { ErrorToastService, ToastAction } from './error-toast.service';

/** How long "Undo" stays on screen after a skip, which is sent to the server only then. */
const SKIP_UNDO_MS = 8000;

interface PendingSkip {
  /** Session the athlete skipped with: signing out or in as someone else must not change it. */
  token: string | null;
  timer: ReturnType<typeof setTimeout>;
  undo: ToastAction;
}

function currentToken(): string | null {
  return localStorage.getItem('token');
}

/** The answer to a status change lacks the training's title and numbers: keep the known ones. */
function withStatus(workout: ScheduledWorkout, updated: ScheduledWorkout): ScheduledWorkout {
  return {
    ...workout,
    status: updated.status,
    completedAt: updated.completedAt ?? workout.completedAt,
    sessionId: updated.sessionId ?? workout.sessionId,
  };
}

/**
 * What an athlete does with a planned workout (done, skip, move, copy, remove), with the same
 * confirmation and undo wherever it is done from. Screens showing a schedule reload on
 * {@link changed$}. HTTP errors are surfaced by the error interceptor.
 */
@Injectable({ providedIn: 'root' })
export class ScheduledWorkoutActionsService {
  private readonly calendar = inject(CalendarService);
  private readonly toast = inject(ErrorToastService);
  private readonly translate = inject(TranslateService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  private readonly changedSubject = new Subject<void>();
  /** Emits after every edit that succeeded, an undo included. */
  readonly changed$ = this.changedSubject.asObservable();

  /** Skips still in their undo window, by workout id. */
  private readonly pendingSkips = new Map<string, PendingSkip>();

  constructor() {
    // The app may not come back from the background: send what is still waiting.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.sendPendingSkips();
    });
    window.addEventListener('pagehide', () => this.sendPendingSkips());
    // Another account signs in without a page load: its screens have nothing to undo.
    inject(AuthService)
      .user$.pipe(
        map((user) => user?.id),
        filter((id) => !!id),
        distinctUntilChanged(),
        skip(1),
      )
      .subscribe(() => this.sendPendingSkips());
  }

  notifyChanged(): void {
    this.changedSubject.next();
  }

  complete(workout: ScheduledWorkout): Observable<ScheduledWorkout> {
    return this.insteadOfSkip(workout, () => this.calendar.markCompleted(workout.id)).pipe(
      map((done) => withStatus(workout, done)),
      tap(() => this.notifyChanged()),
    );
  }

  /**
   * Skips the workout and offers to take it back. The server cannot turn a skipped workout back
   * into a planned one, so the skip is only sent once "Undo" is gone; until then
   * {@link withPendingSkips} shows it as skipped.
   */
  skip(workout: ScheduledWorkout): Observable<ScheduledWorkout> {
    return defer(() => {
      this.dropPendingSkip(workout.id);
      const undo: ToastAction = {
        label: this.text('CALENDAR.UNDO'),
        undo: true,
        onClick: () => {
          if (this.dropPendingSkip(workout.id)) this.notifyChanged();
        },
      };
      const send = (): void => {
        if (this.pendingSkips.get(workout.id)?.undo === undo) this.sendSkip(workout.id);
      };
      const timer = setTimeout(() => this.toast.whenReleased(send), SKIP_UNDO_MS);
      this.pendingSkips.set(workout.id, { timer, undo, token: currentToken() });
      this.notifyChanged();
      this.toast.showWithAction(this.text('CALENDAR.SKIPPED'), undo, 'info', SKIP_UNDO_MS);
      return of<ScheduledWorkout>({ ...workout, status: 'SKIPPED' });
    });
  }

  /** A schedule as loaded from the server, with the skips it does not know about yet. */
  withPendingSkips(schedule: ScheduledWorkout[]): ScheduledWorkout[] {
    if (!this.pendingSkips.size) return schedule;
    return schedule.map((w) => (this.pendingSkips.has(w.id) ? { ...w, status: 'SKIPPED' } : w));
  }

  /** Moves the workout and offers to take it back: a drag easily lands on the wrong day. */
  move(workout: ScheduledWorkout, dateKey: string): Observable<ScheduledWorkout> {
    return this.calendar.rescheduleWorkout(workout.id, dateKey).pipe(
      tap(() => {
        this.notifyChanged();
        this.toast.showWithAction(this.text('CALENDAR.MOVED_TO', { date: this.day(dateKey) }), {
          label: this.text('CALENDAR.UNDO'),
          undo: true,
          onClick: () =>
            this.calendar
              .rescheduleWorkout(workout.id, workout.scheduledDate)
              .subscribe({ next: () => this.notifyChanged(), error: () => undefined }),
        });
      }),
    );
  }

  /** Plans the same training again on `dateKey`; the original stays where it is. */
  copy(workout: ScheduledWorkout, dateKey: string): Observable<ScheduledWorkout> {
    return this.calendar.scheduleWorkout(workout.trainingId, dateKey, workout.notes).pipe(
      tap((copied) => {
        this.notifyChanged();
        this.toast.showWithAction(this.text('CALENDAR.COPIED_TO', { date: this.day(dateKey) }), {
          label: this.text('CALENDAR.UNDO'),
          undo: true,
          onClick: () =>
            this.calendar
              .deleteScheduledWorkout(copied.id)
              .subscribe({ next: () => this.notifyChanged(), error: () => undefined }),
        });
      }),
    );
  }

  /**
   * Removing cannot be undone, so it asks first; emits nothing when the user declines.
   * `inLibrary` is false when the training itself was deleted: nothing of it is left then.
   */
  remove(workout: ScheduledWorkout, inLibrary = true): Observable<void> {
    const title = workout.trainingTitle || workout.title;
    const message = inLibrary ? 'CALENDAR.REMOVE_MESSAGE' : 'CALENDAR.REMOVE_MESSAGE_GONE';
    return from(
      this.confirmDialog.ask({
        title: this.text('CALENDAR.REMOVE_TITLE'),
        message: title
          ? this.text(message, { title, date: this.day(workout.scheduledDate) })
          : this.text('CALENDAR.REMOVE_MESSAGE_UNTITLED'),
        confirmLabel: this.text('CALENDAR.REMOVE_CONFIRM'),
        danger: true,
      }),
    ).pipe(
      filter((confirmed) => confirmed),
      switchMap(() =>
        this.insteadOfSkip(workout, () => this.calendar.deleteScheduledWorkout(workout.id)),
      ),
      tap(() => {
        this.notifyChanged();
        this.toast.show(this.text('CALENDAR.REMOVED'), 'success', 3000);
      }),
    );
  }

  /**
   * Another change that makes a skip still in its undo window pointless. When that change fails,
   * the workout is skipped again: the athlete had asked for it, and the server never heard of it.
   */
  private insteadOfSkip<T>(workout: ScheduledWorkout, request: () => Observable<T>): Observable<T> {
    return defer(() => {
      const skipped = this.dropPendingSkip(workout.id);
      return request().pipe(
        catchError((err) => {
          if (skipped) this.skip(workout).subscribe();
          return throwError(() => err);
        }),
      );
    });
  }

  /** The page goes away, or the account changes: no more undo, and no time to wait. */
  private sendPendingSkips(): void {
    for (const id of [...this.pendingSkips.keys()]) this.sendSkip(id, true);
  }

  private sendSkip(id: string, leaving = false): void {
    const token = this.pendingSkips.get(id)?.token;
    if (!this.dropPendingSkip(id)) return;
    if (token && (leaving || token !== currentToken())) {
      void this.calendar.markSkippedAs(token, id).then((sent) => {
        if (!sent) this.toast.show(this.text('CALENDAR.SKIP_FAILED'), 'warning');
        this.notifyChanged();
      });
      return;
    }
    this.calendar.markSkipped(id).subscribe({
      // Either way the screen shows what the server holds; errors are toasted by the interceptor.
      next: () => this.notifyChanged(),
      error: () => this.notifyChanged(),
    });
  }

  /** Ends the undo window, its toast included; false when there was none. */
  private dropPendingSkip(id: string): boolean {
    const pending = this.pendingSkips.get(id);
    if (!pending) return false;
    clearTimeout(pending.timer);
    this.pendingSkips.delete(id);
    this.toast.toasts$.pipe(take(1)).subscribe((toasts) => {
      const shown = toasts.find((t) => t.action === pending.undo);
      if (shown) this.toast.dismiss(shown.id);
    });
    return true;
  }

  private text(key: string, params?: Record<string, string>): string {
    return this.translate.instant(key, params);
  }

  /** "Thursday 24 December" in the UI language. */
  private day(dateKey: string): string {
    return formatDayHeader(dateKey, 'long');
  }
}
