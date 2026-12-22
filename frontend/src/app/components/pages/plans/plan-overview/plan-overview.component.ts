import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PlanProgress, TrainingPlan } from '../../../../models/plan.model';
import { PlanTiming } from '../plan-status';
import { WeekTotals } from '../plan-editing';

export interface PlanTotals {
  perWeek: WeekTotals[];
  workouts: number;
  hours: number;
  tss: number;
  maxTss: number;
}

/**
 * The plan at a glance: which week it is and how much is done (once started), the planned volume,
 * and the load of every week. A bar opens its week.
 */
@Component({
  selector: 'app-plan-overview',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './plan-overview.component.html',
  styleUrl: './plan-overview.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanOverviewComponent {
  readonly plan = input.required<TrainingPlan>();
  readonly totals = input.required<PlanTotals>();
  /** Null for a draft, or without a start date. */
  readonly timing = input<PlanTiming | null>(null);
  readonly progress = input<PlanProgress | null>(null);
  readonly weekSelected = output<number>();
}
