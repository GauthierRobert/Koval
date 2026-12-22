import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  inject,
  Input,
  Output,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { sportMeta } from '../../../../models/sport.registry';
import { formatDurationShort } from '../../calendar/calendar.utils';
import { WeekItem, WeekView } from './week-strip.utils';

import { IconComponent } from '../../../shared/icon/icon.component';

/** Monday–Sunday strip of the current week: what's done, what's today, what's next. */
@Component({
  selector: 'app-dashboard-week-strip',
  standalone: true,
  imports: [IconComponent, DatePipe, RouterLink, TranslatePipe],
  templateUrl: './dashboard-week-strip.component.html',
  styleUrl: './dashboard-week-strip.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardWeekStripComponent {
  private readonly router = inject(Router);

  @Input({ required: true }) view!: WeekView;
  @Output() openWorkout = new EventEmitter<ScheduledWorkout>();

  readonly statusKeys: Record<WeekItem['kind'], string> = {
    done: 'DASHBOARD.WEEK_STATUS_DONE',
    planned: 'DASHBOARD.WEEK_STATUS_PLANNED',
    missed: 'DASHBOARD.WEEK_STATUS_MISSED',
    skipped: 'DASHBOARD.WEEK_STATUS_SKIPPED',
    unplanned: 'DASHBOARD.WEEK_STATUS_UNPLANNED',
  };

  /** Nothing planned and nothing done: no "0m" and no empty bar. */
  get hasTime(): boolean {
    return this.view.progress.plannedSeconds + this.view.progress.doneSeconds > 0;
  }

  sportColor(sport: string): string {
    return sportMeta(sport).color;
  }

  duration(seconds: number): string {
    return formatDurationShort(seconds) || '0m';
  }

  open(item: WeekItem): void {
    if (item.sessionId) this.router.navigate(['/history', item.sessionId]);
    else if (item.workout) this.openWorkout.emit(item.workout);
  }
}
