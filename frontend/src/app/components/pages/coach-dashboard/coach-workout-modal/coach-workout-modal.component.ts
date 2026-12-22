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
import { Observable } from 'rxjs';
import { isOpenStatus, ScheduledWorkout } from '../../../../services/coach.service';
import { formatDayHeader } from '../../../../utils/date.utils';
import { IconComponent } from '../../../shared/icon/icon.component';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { CalendarRescheduleModalComponent } from '../../calendar/reschedule-modal/calendar-reschedule-modal.component';
import { compactDuration, workoutTitle } from '../athlete-overview-tab/week-board.utils';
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

  readonly title = computed(() => workoutTitle(this.workout()));
  readonly subtitle = computed(() =>
    [this.athleteName(), formatDayHeader(this.workout().scheduledDate + 'T00:00:00')]
      .filter(Boolean)
      .join(' · '),
  );
  readonly duration = computed(() => compactDuration(this.workout().totalDurationSeconds));
  /** Club sessions belong to the club, not to the athlete's plan. */
  readonly editable = computed(() => !this.workout().isClubSession);
  readonly isOpen = computed(() => this.editable() && isOpenStatus(this.workout().status));

  move(dateKey: string): void {
    this.moving.set(false);
    this.run(this.actions.move(this.workout(), dateKey));
  }

  remove(): void {
    this.run(this.actions.remove(this.workout(), this.athleteName()));
  }

  private run(action: Observable<unknown>): void {
    this.busy.set(true);
    action.subscribe({
      next: () => this.closed.emit(),
      error: () => this.busy.set(false),
      complete: () => this.busy.set(false),
    });
  }
}
