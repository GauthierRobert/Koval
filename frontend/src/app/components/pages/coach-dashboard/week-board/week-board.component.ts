import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { IconComponent } from '../../../shared/icon/icon.component';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { LoadPhase } from '../../../../utils/loadable.util';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import {
  buildWeekBoard,
  plannedDuration,
  weekTotals,
  workoutTitle,
} from '../athlete-overview-tab/week-board.utils';
import { weekProgress } from '../coach-compliance-overview/compliance.utils';
import { DayPipe } from '../../../shared/format/when.pipes';

/**
 * The athlete's week as seven day columns (a day list on phones): each planned
 * workout with its status and the athlete's feedback, plus week navigation and
 * the week's totals. Assigning lives one click away on every day.
 */
@Component({
  selector: 'app-week-board',
  standalone: true,
  imports: [
    DatePipe,
    DecimalPipe,
    TranslatePipe,
    IconComponent,
    SportIconComponent,
    LoadErrorComponent,
    DayPipe,
  ],
  templateUrl: './week-board.component.html',
  styleUrl: './week-board.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WeekBoardComponent {
  readonly weekStart = input.required<Date>();
  readonly weekLabel = input('');
  readonly schedule = input<ScheduledWorkout[] | null>(null);
  readonly phase = input<LoadPhase>('ready');

  readonly retry = output<void>();
  readonly navigate = output<-1 | 1>();
  /** Emits the day (YYYY-MM-DD) to plan on, or undefined for no particular day. */
  readonly assign = output<string | undefined>();

  /** A workout was chosen: its details, and what the coach can change. */
  readonly openWorkout = output<ScheduledWorkout>();

  readonly days = computed(() => buildWeekBoard(this.weekStart(), this.schedule() ?? []));
  readonly totals = computed(() => weekTotals(this.schedule() ?? []));
  readonly loading = computed(() => this.phase() === 'loading');

  /** "6h 25m, 372 TSS"; empty when nothing says how long the workouts are. */
  readonly plannedLoad = computed(() => {
    const { plannedSeconds, plannedTss } = this.totals();
    return [plannedDuration(plannedSeconds), plannedTss > 0 ? `${plannedTss} TSS` : '']
      .filter(Boolean)
      .join(', ');
  });

  readonly weekProgress = weekProgress;
  readonly title = workoutTitle;
  readonly duration = plannedDuration;

  /** CSS status hook; club sessions get their own look whatever their status. */
  statusOf(w: ScheduledWorkout): string {
    return w.isClubSession ? 'club' : w.status.toLowerCase();
  }
}
