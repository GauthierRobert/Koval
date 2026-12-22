import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { RaceGoal } from '../../../../services/race-goal.service';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { uiLocale } from '../../../../utils/locale.util';
import { GoalMonthGroup, sportIcon } from '../goal-utils';

import { IconComponent } from '../../../shared/icon/icon.component';
import { TargetTimePipe } from '../../../shared/format/target-time.pipe';

/** Upcoming goals grouped by month; each row opens the goal. */
@Component({
  selector: 'app-goal-list',
  standalone: true,
  imports: [TargetTimePipe, IconComponent, DatePipe, TranslatePipe, SportIconComponent],
  templateUrl: './goal-list.component.html',
  styleUrl: './goal-list.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GoalListComponent {
  readonly groups = input.required<GoalMonthGroup[]>();
  readonly open = output<RaceGoal>();

  readonly locale = uiLocale();
  readonly sportIcon = sportIcon;
}
