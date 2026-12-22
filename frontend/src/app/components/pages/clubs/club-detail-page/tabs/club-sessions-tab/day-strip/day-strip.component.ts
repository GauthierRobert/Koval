import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { SPORT_BANNER_COLORS } from '../../../../../../../models/plan.model';
import { ClubTrainingSession } from '../../../../../../../services/club.service';
import { getSessionsForDay, isSameDay, isToday } from '../club-session-calendar.utils';
import { isPastDay } from '../session-agenda.util';

/**
 * The seven days of the week with a dot per session. Choosing a day narrows the agenda to it;
 * choosing it again (null) shows the whole week.
 */
@Component({
  selector: 'app-day-strip',
  standalone: true,
  imports: [DatePipe, TranslatePipe],
  templateUrl: './day-strip.component.html',
  styleUrl: './day-strip.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DayStripComponent {
  readonly days = input.required<Date[]>();
  readonly sessions = input<ClubTrainingSession[]>([]);
  /** False while the week is loading or could not be loaded: a day without a dot is unknown. */
  readonly countKnown = input(true);
  readonly selected = input<Date | null>(null);

  readonly selectedChange = output<Date | null>();

  readonly sessionsOf = getSessionsForDay;
  readonly isToday = isToday;
  readonly isPast = isPastDay;

  isSelected(day: Date): boolean {
    const selected = this.selected();
    return !!selected && isSameDay(selected, day);
  }

  toggle(day: Date): void {
    this.selectedChange.emit(this.isSelected(day) ? null : day);
  }

  dotColor(session: ClubTrainingSession): string {
    return SPORT_BANNER_COLORS[session.sport ?? '']?.border ?? 'var(--accent-color)';
  }
}
