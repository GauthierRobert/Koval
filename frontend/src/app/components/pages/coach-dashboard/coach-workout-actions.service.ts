import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { TranslateService } from '@ngx-translate/core';
import { from, Observable } from 'rxjs';
import { filter, switchMap, tap } from 'rxjs/operators';
import { environment } from '../../../../environments/environment';
import { ScheduledWorkout } from '../../../services/coach.service';
import { ErrorToastService } from '../../../services/error-toast.service';
import { ScheduledWorkoutActionsService } from '../../../services/scheduled-workout-actions.service';
import { formatDayHeader } from '../../../utils/date.utils';
import { ConfirmDialogService } from '../../shared/confirm-dialog/confirm-dialog.service';
import { workoutTitle } from './athlete-overview-tab/week-board.utils';

/**
 * What a coach does with a workout already on an athlete's calendar. Moving is the same as for
 * the athlete ({@link ScheduledWorkoutActionsService}); taking it off has its own endpoint, the
 * athlete's one refuses anybody else. Screens reload on `ScheduledWorkoutActionsService.changed$`.
 */
@Injectable({ providedIn: 'root' })
export class CoachWorkoutActionsService {
  private readonly http = inject(HttpClient);
  private readonly shared = inject(ScheduledWorkoutActionsService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ErrorToastService);
  private readonly translate = inject(TranslateService);
  private readonly announcer = inject(LiveAnnouncer);

  readonly changed$ = this.shared.changed$;

  move(workout: ScheduledWorkout, dateKey: string): Observable<ScheduledWorkout> {
    // Says it itself, in the toast that offers to undo.
    return this.shared.move(workout, dateKey);
  }

  /** Asks first (it cannot be undone); emits nothing when the coach declines. */
  remove(workout: ScheduledWorkout, athleteName: string): Observable<void> {
    const params = {
      title: workoutTitle(workout),
      name: athleteName,
      date: formatDayHeader(workout.scheduledDate + 'T00:00:00'),
    };
    return from(
      this.confirmDialog.ask({
        title: this.translate.instant('CALENDAR.REMOVE_TITLE'),
        message: this.translate.instant('COACH_WORKOUT.REMOVE_MESSAGE', params),
        confirmLabel: this.translate.instant('CALENDAR.REMOVE_CONFIRM'),
        danger: true,
      }),
    ).pipe(
      filter((confirmed) => confirmed),
      switchMap(() => this.unassign(workout.id)),
      tap(() => {
        this.sayRemoved(workout);
        this.shared.notifyChanged();
      }),
    );
  }

  /** The week behind the dialog shows the change; a screen reader hears it. */
  private sayRemoved(workout: ScheduledWorkout): void {
    void this.announcer.announce(
      this.translate.instant('COACH_WORKOUT.REMOVED_SAID', { title: workoutTitle(workout) }),
    );
  }

  /** The new workout is on the calendar: the one it stands in for goes. */
  finishReplace(old: ScheduledWorkout): Observable<void> {
    return this.unassign(old.id).pipe(
      tap(() => {
        this.toast.show(
          this.translate.instant('COACH_WORKOUT.REPLACED', { title: workoutTitle(old) }),
          'success',
          3000,
        );
        this.shared.notifyChanged();
      }),
    );
  }

  notifyChanged(): void {
    this.shared.notifyChanged();
  }

  private unassign(id: string): Observable<void> {
    return this.http.delete<void>(`${environment.apiUrl}/api/coach/assign/${id}`);
  }
}
