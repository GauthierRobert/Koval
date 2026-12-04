import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { RaceGoal } from '../../../../services/race-goal.service';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { uiLocale } from '../../../../utils/locale.util';
import { Season, sportIcon } from '../goal-utils';

/**
 * Season at a glance: a 12-month strip with one dot per race (sized by priority), then one
 * cell per month listing its races. Nothing overlaps, so it reads the same on a phone.
 */
@Component({
  selector: 'app-goal-season',
  standalone: true,
  imports: [DatePipe, TranslatePipe, SportIconComponent],
  templateUrl: './goal-season.component.html',
  styleUrl: './goal-season.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GoalSeasonComponent {
  readonly season = input.required<Season>();
  readonly open = output<RaceGoal>();

  readonly locale = uiLocale();
  readonly sportIcon = sportIcon;
}
