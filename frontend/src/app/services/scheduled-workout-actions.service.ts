import { inject, Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { from, Observable, Subject } from 'rxjs';
import { filter, map, switchMap, tap } from 'rxjs/operators';
import { ConfirmDialogService } from '../components/shared/confirm-dialog/confirm-dialog.service';
import { formatDayHeader, toDateKey } from '../utils/date.utils';
import { CalendarService } from './calendar.service';
import { ScheduledWorkout } from './coach.service';
import { ErrorToastService, ToastAction, ToastSeverity } from './error-toast.service';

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

  notifyChanged(): void {
    this.changedSubject.next();
  }

  complete(workout: ScheduledWorkout): Observable<ScheduledWorkout> {
    return this.calendar.markCompleted(workout.id).pipe(
      map((done) => withStatus(workout, done)),
      tap(() => this.changed(workout)),
    );
  }

  /** Skips the workout and offers to take it back. */
  skip(workout: ScheduledWorkout): Observable<ScheduledWorkout> {
    return this.calendar.markSkipped(workout.id).pipe(
      map((skipped) => withStatus(workout, skipped)),
      tap(() => {
        this.changed(workout);
        this.offerUndo(workout, this.text('CALENDAR.SKIPPED'), 'info', () =>
          this.calendar.unskip(workout.id),
        );
      }),
    );
  }

  /**
   * Takes back a skip, whenever it was made: the workout is planned again on its day. A day that
   * is over shows it as missed, so the message says what is left to do.
   */
  unskip(workout: ScheduledWorkout): Observable<ScheduledWorkout> {
    return this.calendar.unskip(workout.id).pipe(
      map((planned) => withStatus(workout, planned)),
      tap(() => {
        this.changed(workout);
        if (workout.scheduledDate < toDateKey(new Date())) {
          this.toast.show(this.text('CALENDAR.UNSKIPPED_PAST'), 'info', 6000);
        } else {
          this.toast.show(this.text('CALENDAR.UNSKIPPED'), 'success', 3000);
        }
      }),
    );
  }

  /** Moves the workout and offers to take it back: a drag easily lands on the wrong day. */
  move(workout: ScheduledWorkout, dateKey: string): Observable<ScheduledWorkout> {
    return this.calendar.rescheduleWorkout(workout.id, dateKey).pipe(
      tap(() => {
        this.changed(workout);
        const message = this.text('CALENDAR.MOVED_TO', { date: this.day(dateKey) });
        this.offerUndo(workout, message, 'success', () =>
          this.calendar.rescheduleWorkout(workout.id, workout.scheduledDate),
        );
      }),
    );
  }

  /** Plans the same training again on `dateKey`; the original stays where it is. */
  copy(workout: ScheduledWorkout, dateKey: string): Observable<ScheduledWorkout> {
    return this.calendar.scheduleWorkout(workout.trainingId, dateKey, workout.notes).pipe(
      tap((copied) => {
        this.notifyChanged();
        const message = this.text('CALENDAR.COPIED_TO', { date: this.day(dateKey) });
        this.offerUndo(copied, message, 'success', () =>
          this.calendar.deleteScheduledWorkout(copied.id),
        );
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
      switchMap(() => this.calendar.deleteScheduledWorkout(workout.id)),
      tap(() => {
        this.changed(workout);
        this.toast.show(this.text('CALENDAR.REMOVED'), 'success', 3000);
      }),
    );
  }

  /** An earlier "Undo" of this workout would take back something that is no longer so. */
  private changed(workout: ScheduledWorkout): void {
    this.toast.dismissUndo(workout.id);
    this.notifyChanged();
  }

  private offerUndo(
    workout: ScheduledWorkout,
    message: string,
    severity: ToastSeverity,
    undo: () => Observable<unknown>,
  ): void {
    const action: ToastAction = {
      label: this.text('CALENDAR.UNDO'),
      undo: true,
      subject: workout.id,
      onClick: () => undo().subscribe({ next: () => this.notifyChanged(), error: () => undefined }),
    };
    this.toast.showWithAction(message, action, severity);
  }

  private text(key: string, params?: Record<string, string>): string {
    return this.translate.instant(key, params);
  }

  /** "Thursday 24 December" in the UI language. */
  private day(dateKey: string): string {
    return formatDayHeader(dateKey, 'long');
  }
}
