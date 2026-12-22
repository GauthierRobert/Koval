import { ChangeDetectionStrategy, Component, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { RaceGoal } from '../../../../../services/race-goal.service';
import { SportIconComponent } from '../../../../shared/sport-icon/sport-icon.component';
import { GOAL_SPORTS, sportIcon } from '../../goal-utils';

/** Sport, distance and place of the race behind a goal: typed by hand, or corrected. */
@Component({
  selector: 'app-goal-race-fields',
  standalone: true,
  imports: [FormsModule, SportIconComponent, TranslatePipe],
  templateUrl: './goal-race-fields.component.html',
  styleUrl: './goal-race-fields.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GoalRaceFieldsComponent {
  readonly sport = model<RaceGoal['sport']>();
  readonly distance = model<string>();
  readonly location = model<string>();

  readonly sports = GOAL_SPORTS;
  readonly sportIcon = sportIcon;
}
