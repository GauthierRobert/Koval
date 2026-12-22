import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { RaceGoal } from '../../../../services/race-goal.service';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { GoalNextStepsComponent } from '../goal-next-steps/goal-next-steps.component';
import { GoalView, sportIcon } from '../goal-utils';

import { IconComponent } from '../../../shared/icon/icon.component';
import { DayPipe } from '../../../shared/format/when.pipes';
import { TargetTimePipe } from '../../../shared/format/target-time.pipe';

/** Hero card for the athlete's main goal: key facts, days left and the next step. */
@Component({
  selector: 'app-goal-focus-card',
  standalone: true,
  imports: [
    TargetTimePipe,
    IconComponent,
    DayPipe,
    TranslatePipe,
    SportIconComponent,
    GoalNextStepsComponent,
  ],
  templateUrl: './goal-focus-card.component.html',
  styleUrl: './goal-focus-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GoalFocusCardComponent {
  readonly view = input<GoalView | null>(null);
  /** The plan preparing this goal, when there is one. */
  readonly planId = input<string | null | undefined>(null);
  readonly edit = output<RaceGoal>();
  readonly create = output<void>();

  readonly icon = computed(() => sportIcon(this.view()?.goal.sport));
  /** Whole weeks left, once days alone are hard to picture. */
  readonly weeks = computed(() => {
    const days = this.view()?.days;
    return days != null && days >= 14 ? Math.floor(days / 7) : null;
  });
}
