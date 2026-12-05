import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { RaceGoal } from '../../../../services/race-goal.service';
import { daysUntil } from '../../../shared/format/format.utils';
import { isoWeekNumber } from '../../../../utils/date.utils';

import { IconComponent } from '../../../shared/icon/icon.component';

/** Dashboard greeting: date, week, a one-line status (form, next goal) and the primary action. */
@Component({
  selector: 'app-dashboard-header',
  standalone: true,
  imports: [IconComponent, DatePipe, RouterLink, TranslatePipe],
  templateUrl: './dashboard-header.component.html',
  styleUrl: './dashboard-header.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardHeaderComponent {
  @Input() userName = '';
  @Input() today = new Date();
  /** i18n key of the athlete's form label (Fresh, Productive…), or null without PMC data. */
  @Input() formLabelKey: string | null = null;
  @Input() goal: RaceGoal | null = null;
  /** Form and goal are still loading: hold the status line's place with a placeholder. */
  @Input() statusLoading = false;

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
    const date = this.goal?.race?.scheduledDate;
    const days = date ? daysUntil(date) : null;
    return days != null && days >= 0 ? days : null;
  }
}
