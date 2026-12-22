import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable, tap } from 'rxjs';
import { isOpenStatus, ScheduledWorkout } from '../../../../services/coach.service';
import { formatDayHeader } from '../../../../utils/date.utils';
import { IconComponent } from '../../../shared/icon/icon.component';
import { SaveErrorComponent } from '../../../shared/save-error/save-error.component';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { CalendarRescheduleModalComponent } from '../../calendar/reschedule-modal/calendar-reschedule-modal.component';
import { plannedDuration, workoutTitle } from '../athlete-overview-tab/week-board.utils';
import { CoachWorkoutActionsService } from '../coach-workout-actions.service';

/**
 * One workout of an athlete, as the coach sees it: what was planned, what the athlete said about
 * it, and what the coach can change. Moving and replacing are offered while it is still open
 * (planned or missed); a skipped one can be planned again.
 */
@Component({
  selector: 'app-coach-workout-modal',
  standalone: true,
  imports: [
    CalendarRescheduleModalComponent,
    DecimalPipe,
    IconComponent,
    ModalShellComponent,
    RouterLink,
    SaveErrorComponent,
    TranslatePipe,
  ],
  templateUrl: './coach-workout-modal.component.html',
  styleUrl: './coach-workout-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachWorkoutModalComponent {
  private readonly actions = inject(CoachWorkoutActionsService);

  readonly workout = input.required<ScheduledWorkout>();
  readonly athleteName = input('');

  readonly closed = output<void>();
  /** Pick another workout for the same day; the owner removes this one once that is done. */
  readonly replace = output<void>();
  /** Skipped: assign the same workout again. */
  readonly planAgain = output<void>();
  readonly messageAthlete = output<void>();
  /** Completed: open the recorded session's analysis (its id). */
  readonly openSession = output<string>();

  readonly moving = signal(false);
  readonly busy = signal(false);
  readonly failure = signal<unknown>(null);

  readonly title = computed(() => workoutTitle(this.workout()));
  readonly subtitle = computed(() =>
    [this.athleteName(), formatDayHeader(this.workout().scheduledDate + 'T00:00:00')]
      .filter(Boolean)
      .join(' · '),
  );
  readonly duration = computed(() => plannedDuration(this.workout().totalDurationSeconds));
  /** Club sessions belong to the club, not to the athlete's plan. */
  readonly editable = computed(() => !this.workout().isClubSession);
  readonly isOpen = computed(() => this.editable() && isOpenStatus(this.workout().status));

  /** The date dialog keeps itself open when this fails; once it is done, nothing is left here. */
  readonly moveTo = (workout: ScheduledWorkout, dateKey: string): Observable<unknown> =>
    this.actions.move(workout, dateKey).pipe(tap(() => this.closed.emit()));

  remove(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.failure.set(null);
    this.actions.remove(this.workout(), this.athleteName()).subscribe({
      next: () => this.closed.emit(),
      error: (err: unknown) => {
        this.busy.set(false);
        this.failure.set(err);
      },
      complete: () => this.busy.set(false),
    });
  }
}
