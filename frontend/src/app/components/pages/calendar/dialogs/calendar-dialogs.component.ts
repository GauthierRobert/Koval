import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { ScheduledWorkoutActionsService } from '../../../../services/scheduled-workout-actions.service';
import { TrainingActionModalComponent } from '../../../shared/training-action-modal/training-action-modal.component';
import { WorkoutDetailModalComponent } from '../../../shared/workout-detail-modal/workout-detail-modal.component';
import { CalendarDataService } from '../calendar-data.service';
import { CalendarLinkModalComponent } from '../link-modal/calendar-link-modal.component';
import { CalendarRescheduleModalComponent } from '../reschedule-modal/calendar-reschedule-modal.component';
import { CalendarDialogsState } from './calendar-dialogs.state';

/** The dialogs opened from the calendar: plan, open, move, copy and link. */
@Component({
  selector: 'app-calendar-dialogs',
  standalone: true,
  imports: [
    TrainingActionModalComponent,
    WorkoutDetailModalComponent,
    CalendarLinkModalComponent,
    CalendarRescheduleModalComponent,
  ],
  templateUrl: './calendar-dialogs.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalendarDialogsComponent {
  readonly state = inject(CalendarDialogsState);
  private readonly data = inject(CalendarDataService);
  private readonly actions = inject(ScheduledWorkoutActionsService);

  readonly moveTo = (workout: ScheduledWorkout, dateKey: string): Observable<unknown> =>
    this.actions.move(workout, dateKey);

  readonly copyTo = (workout: ScheduledWorkout, dateKey: string): Observable<unknown> =>
    this.actions.copy(workout, dateKey);

  onScheduled(): void {
    this.state.addDate.set(null);
    this.data.reload();
  }

  onLinked(): void {
    this.state.link.set(null);
    this.data.reload();
  }
}
