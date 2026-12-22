import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { TrainingPlan } from '../../../../models/plan.model';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { formatDayHeader, toDateKey } from '../../../../utils/date.utils';
import { formatDuration } from '../../../shared/format/format.utils';
import { IconComponent } from '../../../shared/icon/icon.component';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { mondayOf, nextWorkout, PlanTiming, shiftKey, workoutStatus } from '../plan-status';

/**
 * The plan today: which week it is, how much is done, and this week's workouts with what became of
 * each, then the next one when nothing is left this week. A workout opens from here.
 */
@Component({
  selector: 'app-plan-this-week',
  standalone: true,
  imports: [RouterLink, TranslatePipe, IconComponent, SportIconComponent],
  templateUrl: './plan-this-week.component.html',
  styleUrl: './plan-this-week.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanThisWeekComponent {
  readonly plan = input.required<TrainingPlan>();
  readonly timing = input<PlanTiming | null>(null);
  /** The athlete's own calendar entries of this plan (none for a coach's plan). */
  readonly schedule = input<ScheduledWorkout[]>([]);
  readonly opened = output<ScheduledWorkout>();

  readonly duration = formatDuration;
  private readonly today = toDateKey(new Date());

  readonly view = computed(() => {
    const monday = mondayOf(this.today);
    const sunday = shiftKey(monday, 6);
    const next = nextWorkout(this.schedule(), this.today);
    const thisWeek = this.schedule().filter(
      (w) => w.scheduledDate >= monday && w.scheduledDate <= sunday,
    );
    // Nothing left this week: the next workout is still one tap away.
    const shown = next && !thisWeek.includes(next) ? [...thisWeek, next] : thisWeek;
    return {
      rows: shown.map((w) => ({
        workout: w,
        day: formatDayHeader(w.scheduledDate),
        today: w.scheduledDate === this.today,
        status: workoutStatus(w, this.today),
        next: w === next,
      })),
      label: this.plan().weeks[(this.timing()?.week ?? 1) - 1]?.label,
    };
  });
}
