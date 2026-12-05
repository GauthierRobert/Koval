import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { RecurringTemplateAttendance } from '../../../../../../../models/club.model';
import { SportIconComponent } from '../../../../../../shared/sport-icon/sport-icon.component';

import { IconComponent } from '../../../../../../shared/icon/icon.component';

type SportId = 'CYCLING' | 'RUNNING' | 'SWIMMING' | 'BRICK' | 'GYM';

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

  get day(): string {
    const d = this.template.dayOfWeek;
    return d ? d.charAt(0) + d.slice(1, 3).toLowerCase() : '';
  }

  get time(): string {
    return this.template.timeOfDay ? this.template.timeOfDay.substring(0, 5) : '';
  }
}
