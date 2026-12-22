import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { RecurringTemplateAttendance } from '../../../../../../../models/club.model';
import { SportIconComponent } from '../../../../../../shared/sport-icon/sport-icon.component';

import { IconComponent } from '../../../../../../shared/icon/icon.component';
import { parseServerDay } from '../../../../../../../utils/server-text/server-date.util';
import { formatDayHeader, formatTimeOfDay } from '../../../../../../../utils/date.utils';
import { uiLocale } from '../../../../../../../utils/locale.util';

type SportId = 'CYCLING' | 'RUNNING' | 'SWIMMING' | 'BRICK' | 'GYM';

const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

/**
 * Attendance of one recurring club session over the last weeks: a fill bar per week,
 * and an expandable athlete × week presence grid.
 */
@Component({
  selector: 'app-recurring-attendance',
  standalone: true,
  imports: [IconComponent, CommonModule, TranslatePipe, SportIconComponent],
  templateUrl: './recurring-attendance.component.html',
  styleUrl: './recurring-attendance.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecurringAttendanceComponent {
  @Input({ required: true }) template!: RecurringTemplateAttendance;

  expanded = false;

  get sport(): SportId | null {
    return (this.template.sport as SportId) || null;
  }

  /** "Tue 7:00 PM" / "mar. 19:00". */
  get when(): string {
    const { dayOfWeek, timeOfDay } = this.template;
    const day = DAYS.indexOf(dayOfWeek ?? '');
    const time = timeOfDay ? formatTimeOfDay(`2024-01-01T${timeOfDay}`) : '';
    // 1 January 2024 was a Monday.
    const name = day < 0 ? '' : new Date(2024, 0, 1 + day);
    const weekday = name && name.toLocaleDateString(uiLocale(), { weekday: 'short' });
    return [weekday, time].filter(Boolean).join(' ');
  }

  weekOf(label: string): string {
    return formatDayHeader(parseServerDay(label), 'date') || label;
  }
}
