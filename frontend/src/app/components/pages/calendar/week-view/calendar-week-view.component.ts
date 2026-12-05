import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { CalendarEntryCardComponent } from '../entry-card/calendar-entry-card.component';
import { CalendarRaceChipComponent } from '../race-chip/calendar-race-chip.component';
import { CalendarAction, CalendarDragState } from '../calendar-actions';
import { DayVm, entryTrackKey } from '../calendar.utils';

import { IconComponent } from '../../../shared/icon/icon.component';

/** Seven day columns on desktop; a day-by-day agenda on phones. */
@Component({
  selector: 'app-calendar-week-view',
  standalone: true,
  imports: [
    IconComponent,
    DatePipe,
    TranslatePipe,
    CalendarEntryCardComponent,
    CalendarRaceChipComponent,
  ],
  templateUrl: './calendar-week-view.component.html',
  styleUrl: './calendar-week-view.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalendarWeekViewComponent {
  readonly days = input.required<DayVm[]>();
  /** The window's entries are still loading: placeholders instead of "rest day". */
  readonly loading = input(false);
  readonly action = output<CalendarAction>();

  readonly drag = inject(CalendarDragState);
  readonly trackEntry = entryTrackKey;

  onDrop(dateKey: string, event: DragEvent): void {
    const move = this.drag.drop(dateKey, event);
    if (move) this.action.emit(move);
  }
}
