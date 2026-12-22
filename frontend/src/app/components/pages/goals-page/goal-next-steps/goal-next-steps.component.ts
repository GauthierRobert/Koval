import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { RaceGoal } from '../../../../services/race-goal.service';
import { GoalView } from '../goal-utils';

/** Closer to the race, a new plan no longer helps. */
const MIN_PLAN_DAYS = 14;

/** What to do next for a goal, the most useful step first: date, plan, then race day. */
@Component({
  selector: 'app-goal-next-steps',
  standalone: true,
  imports: [RouterLink, TranslatePipe],
  templateUrl: './goal-next-steps.component.html',
  styleUrl: './goal-next-steps.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GoalNextStepsComponent {
  readonly view = input.required<GoalView>();
  /** The plan preparing this goal, null when there is none, undefined when that is not known. */
  readonly planId = input<string | null | undefined>(null);
  readonly edit = output<RaceGoal>();

  readonly step = computed<'date' | 'plan' | 'open-plan' | 'race'>(() => {
    if (this.planId()) return 'open-plan';
    const days = this.view().days;
    if (days === null) return 'date';
    return days >= MIN_PLAN_DAYS && this.planId() === null ? 'plan' : 'race';
  });
}
