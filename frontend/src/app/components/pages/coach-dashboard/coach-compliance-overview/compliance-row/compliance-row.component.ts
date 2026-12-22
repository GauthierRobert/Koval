import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ScheduledWorkout } from '../../../../../services/coach.service';
import { AthleteCompliance } from '../../../../../services/coach-planning.service';
import { DayPipe } from '../../../../shared/format/when.pipes';
import { IconComponent } from '../../../../shared/icon/icon.component';
import { workoutTitle } from '../../athlete-overview-tab/week-board.utils';
import { CoachAvatarComponent } from '../../coach-avatar/coach-avatar.component';
import { weekProgress } from '../compliance.utils';

/** One athlete in the week overview, with the workouts that did not happen under the name. */
@Component({
  selector: 'app-compliance-row',
  standalone: true,
  imports: [CoachAvatarComponent, DayPipe, IconComponent, TranslatePipe],
  templateUrl: './compliance-row.component.html',
  styleUrl: './compliance-row.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComplianceRowComponent {
  readonly row = input.required<AthleteCompliance>();
  /** The week can still be planned, and has nothing in it. */
  readonly canAssign = input(false);
  /** What did not happen; undefined while it is looked up. */
  readonly behind = input<ScheduledWorkout[]>();
  /** One line per workout still being looked up. */
  readonly placeholders = input<number[]>([]);

  readonly openAthlete = output<void>();
  readonly assign = output<void>();
  readonly writeTo = output<void>();
  readonly openWorkout = output<ScheduledWorkout>();

  readonly progress = weekProgress;
  readonly title = workoutTitle;

  /** Share of the planned workouts in a state, for the stacked progress bar. */
  share(count: number, planned: number): number {
    return planned > 0 ? (count * 100) / planned : 0;
  }
}
