import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { RaceGoal, goalDate } from '../../../../services/race-goal.service';
import { daysUntil } from '../../../shared/format/format.utils';

import { IconComponent } from '../../../shared/icon/icon.component';
import { DayPipe } from '../../../shared/format/when.pipes';
import { TargetTimePipe } from '../../../shared/format/target-time.pipe';

/** Countdown to the next race goal, or an invitation to set one. */
@Component({
  selector: 'app-dashboard-goal-card',
  standalone: true,
  imports: [TargetTimePipe, IconComponent, DayPipe, RouterLink, TranslatePipe],
  templateUrl: './dashboard-goal-card.component.html',
  styleUrl: './dashboard-goal-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardGoalCardComponent {
  @Input() goal: RaceGoal | null = null;

  get date(): string | undefined {
    return goalDate(this.goal);
  }

  get days(): number | null {
    const d = this.date;
    return d ? Math.max(daysUntil(d), 0) : null;
  }

  get weeks(): number | null {
    return this.days === null ? null : Math.floor(this.days / 7);
  }
}
