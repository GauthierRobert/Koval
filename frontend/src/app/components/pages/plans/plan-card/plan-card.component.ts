import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ActivePlanSummary, TrainingPlan } from '../../../../models/plan.model';
import { sportColor } from '../../../../utils/sport-color.util';
import { toDateKey } from '../../../../utils/date.utils';
import { IconComponent } from '../../../shared/icon/icon.component';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { PlanStatusTagComponent } from '../plan-status-tag/plan-status-tag.component';
import { pausedWeek, planTiming, planWorkouts, weekWorkouts } from '../plan-status';
import { CountKeyPipe } from '../../../shared/format/count-key.pipe';

/** One plan in the list: what it is, where the athlete stands in it, and what comes next. */
@Component({
  selector: 'app-plan-card',
  standalone: true,
  imports: [
    CountKeyPipe,
    DatePipe,
    RouterLink,
    TranslatePipe,
    IconComponent,
    PlanStatusTagComponent,
    SportIconComponent,
  ],
  templateUrl: './plan-card.component.html',
  styleUrl: './plan-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanCardComponent {
  readonly plan = input.required<TrainingPlan>();
  /** The backend's summary of the plan being followed (only used when it is this plan). */
  readonly active = input<ActivePlanSummary | null>(null);

  readonly sportColor = sportColor;

  readonly vm = computed(() => {
    const plan = this.plan();
    const timing = plan.status === 'ACTIVE' ? planTiming(plan, toDateKey(new Date())) : null;
    const running = timing?.state === 'running';
    const workouts = planWorkouts(plan);
    const perWeek = (plan.weeks ?? []).map(weekWorkouts);
    const max = Math.max(1, ...perWeek);
    const active = this.active();
    return {
      workouts,
      weeks: plan.weeks?.length || plan.durationWeeks,
      running,
      // Only when the plan itself tells: the list has no analytics to fall back on.
      stopped: plan.status === 'PAUSED' && hasCalendarEntries(plan) ? pausedWeek(plan, null) : null,
      week: timing?.week ?? 0,
      weekLabel: running ? plan.weeks?.[timing.week - 1]?.label : undefined,
      bars: workouts
        ? perWeek.map((n, i) => ({
            height: (n / max) * 100,
            past: plan.status === 'COMPLETED' || (!!timing && i + 1 < timing.week),
            current: running && i + 1 === timing.week,
          }))
        : [],
      next: nextStepKey(plan, workouts, timing?.state),
      left: active?.planId === plan.id ? active.weekWorkoutsRemaining : null,
    };
  });
}

function hasCalendarEntries(plan: TrainingPlan): boolean {
  return (plan.weeks ?? []).some((w) => w.days.some((d) => d.scheduledWorkoutIds?.length));
}

function nextStepKey(
  plan: TrainingPlan,
  workouts: number,
  state: 'upcoming' | 'running' | 'over' | undefined,
): string | null {
  switch (plan.status) {
    case 'DRAFT':
      return workouts ? 'PLANS.NEXT_ACTIVATE' : 'PLANS.NEXT_FILL';
    case 'PAUSED':
      return 'PLANS.NEXT_RESUME';
    case 'ACTIVE':
      return state === 'over' ? 'PLANS.NEXT_FINISH' : null;
    default:
      return null;
  }
}
