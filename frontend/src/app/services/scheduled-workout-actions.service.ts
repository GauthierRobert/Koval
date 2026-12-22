import { formatDate } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { from, Observable, Subject } from 'rxjs';
import { filter, map, switchMap, tap } from 'rxjs/operators';
import { ConfirmDialogService } from '../components/shared/confirm-dialog/confirm-dialog.service';
import { angularLocaleFor } from '../utils/locale.util';
import { CalendarService } from './calendar.service';
import { ScheduledWorkout } from './coach.service';
import { ErrorToastService } from './error-toast.service';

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
      tap(() => this.notifyChanged()),
    );
  }

  skip(workout: ScheduledWorkout): Observable<ScheduledWorkout> {
    return this.calendar.markSkipped(workout.id).pipe(
      map((skipped) => withStatus(workout, skipped)),
      tap(() => this.notifyChanged()),
    );
  }

  /** Moves the workout and offers to take it back: a drag easily lands on the wrong day. */
  move(workout: ScheduledWorkout, dateKey: string): Observable<ScheduledWorkout> {
    return this.calendar.rescheduleWorkout(workout.id, dateKey).pipe(
      tap(() => {
        this.notifyChanged();
        this.toast.showWithAction(this.text('CALENDAR.MOVED_TO', { date: this.day(dateKey) }), {
          label: this.text('CALENDAR.UNDO'),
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
      tap(() => {
        this.notifyChanged();
        this.toast.show(
          this.text('CALENDAR.COPIED_TO', { date: this.day(dateKey) }),
          'success',
          3000,
        );
      }),
    );
  }

  /** Removing cannot be undone, so it asks first; emits nothing when the user declines. */
  remove(workout: ScheduledWorkout): Observable<void> {
    const title = workout.trainingTitle || workout.title;
    return from(
      this.confirmDialog.ask({
        title: this.text('CALENDAR.REMOVE_TITLE'),
        message: title
          ? this.text('CALENDAR.REMOVE_MESSAGE', { title, date: this.day(workout.scheduledDate) })
          : this.text('CALENDAR.REMOVE_MESSAGE_UNTITLED'),
        confirmLabel: this.text('CALENDAR.REMOVE_CONFIRM'),
        danger: true,
      }),
    ).pipe(
      filter((confirmed) => confirmed),
      switchMap(() => this.calendar.deleteScheduledWorkout(workout.id)),
      tap(() => this.notifyChanged()),
    );
  }

  private text(key: string, params?: Record<string, string>): string {
    return this.translate.instant(key, params);
  }

  /** "Thursday 24 December" in the UI language. */
  private day(dateKey: string): string {
    const locale = angularLocaleFor(this.translate.getCurrentLang() ?? 'en');
    return formatDate(dateKey + 'T00:00:00', 'EEEE d MMMM', locale);
  }
}
