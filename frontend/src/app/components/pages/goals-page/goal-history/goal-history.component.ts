import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { RaceGoal } from '../../../../services/race-goal.service';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { GoalView, sportIcon } from '../goal-utils';

import { IconComponent } from '../../../shared/icon/icon.component';
import { DayPipe } from '../../../shared/format/when.pipes';
import { TargetTimePipe } from '../../../shared/format/target-time.pipe';

const COLLAPSED_COUNT = 4;

/** Past goals, most recent first, with a link to the session recorded on race day. */
@Component({
  selector: 'app-goal-history',
  standalone: true,
  imports: [TargetTimePipe, IconComponent, DayPipe, RouterLink, TranslatePipe, SportIconComponent],
  templateUrl: './goal-history.component.html',
  styleUrl: './goal-history.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GoalHistoryComponent {
  readonly views = input.required<GoalView[]>();
  readonly open = output<RaceGoal>();

  readonly sportIcon = sportIcon;
  readonly expanded = signal(false);
  readonly collapsedCount = COLLAPSED_COUNT;
  readonly shown = computed(() =>
    this.expanded() ? this.views() : this.views().slice(0, COLLAPSED_COUNT),
  );
}
