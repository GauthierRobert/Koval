import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SavedPacingPlan } from '../../../../services/pacing-plans.service';
import { DayPipe } from '../../../shared/format/when.pipes';
import { formatPacingClock } from '../pacing-results/pacing-results.format';

/** Estimated finish time of a saved plan: sum of the leg summaries (seconds), or null. */
export function savedPlanTotalTime(plan: SavedPacingPlan): number | null {
  const legs = [plan.plan?.swimSummary, plan.plan?.bikeSummary, plan.plan?.runSummary];
  const total = legs.reduce((sum, s) => sum + (s?.estimatedTotalTime ?? 0), 0);
  return total > 0 ? total : null;
}

/** The athlete's saved pacing plans, to reopen or delete. */
@Component({
  selector: 'app-saved-pacing-plans',
  standalone: true,
  imports: [DayPipe, TranslatePipe],
  templateUrl: './saved-pacing-plans.component.html',
  styleUrl: './saved-pacing-plans.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SavedPacingPlansComponent {
  readonly plans = input<SavedPacingPlan[]>([]);
  readonly busyId = input<string | null>(null);

  readonly open = output<string>();
  readonly remove = output<SavedPacingPlan>();

  readonly totalTime = savedPlanTotalTime;
  readonly formatClock = formatPacingClock;
}
