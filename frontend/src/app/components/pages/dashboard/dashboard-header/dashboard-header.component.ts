import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { goalDate, RaceGoal } from '../../../../services/race-goal.service';
import { daysUntil } from '../../../shared/format/format.utils';
import { isoWeekNumber } from '../../../../utils/date.utils';

import { IconComponent } from '../../../shared/icon/icon.component';
import { DayPipe } from '../../../shared/format/when.pipes';

/** Dashboard greeting: date, week, the countdown to the next goal, and a way to create a workout. */
@Component({
  selector: 'app-dashboard-header',
  standalone: true,
  imports: [IconComponent, DayPipe, RouterLink, TranslatePipe],
  templateUrl: './dashboard-header.component.html',
  styleUrl: './dashboard-header.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardHeaderComponent {
  @Input() userName = '';
  @Input() today = new Date();
  @Input() goal: RaceGoal | null = null;
  /** Holds the countdown's place while the goals load. */
  @Input() goalLoading = false;

  get greetingKey(): string {
    const h = this.today.getHours();
    if (h < 12) return 'DASHBOARD.GREETING_MORNING';
    if (h < 18) return 'DASHBOARD.GREETING_AFTERNOON';
    return 'DASHBOARD.GREETING_EVENING';
  }

  get week(): number {
    return isoWeekNumber(this.today);
  }

  get goalDays(): number | null {
    const date = goalDate(this.goal);
    const days = date ? daysUntil(date) : null;
    return days != null && days >= 0 ? days : null;
  }

  get goalStatusKey(): string {
    if (this.goalDays === 0) return 'DASHBOARD.HEADER_GOAL_TODAY';
    return this.goalDays === 1 ? 'DASHBOARD.HEADER_GOAL_TOMORROW' : 'DASHBOARD.HEADER_DAYS_TO_GOAL';
  }

  /** Short enough for the greeting and its button to share one line on a phone. */
  get firstName(): string {
    return this.userName.trim().split(/\s+/)[0];
  }
}
