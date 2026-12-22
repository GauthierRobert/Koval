import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { TrainingPlan } from '../../../../models/plan.model';
import { PlanTotals } from '../plan-view';

/** What the plan holds: its description, the planned volume, and the load of every week. A bar opens its week. */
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
  /** Week marked on the chart: the one in progress, or the one a paused plan stopped in. */
  readonly markedWeek = input<number | null>(null);
  readonly weekSelected = output<number>();
}
