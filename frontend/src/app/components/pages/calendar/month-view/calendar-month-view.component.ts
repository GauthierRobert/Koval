import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  viewChild,
} from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { CalendarEntryCardComponent } from '../entry-card/calendar-entry-card.component';
import { CalendarRaceChipComponent } from '../race-chip/calendar-race-chip.component';
import { CalendarAction, CalendarDragState } from '../calendar-actions';
import { DayVm, entryDone, entrySport, entryTrackKey } from '../calendar.utils';
import { MonthRowVm } from '../calendar-vm';
import { sportColor } from '../../../../utils/sport-color.util';
import { CalendarSportTotalsComponent } from '../sport-totals/calendar-sport-totals.component';

import { IconComponent } from '../../../shared/icon/icon.component';
import { DurationPipe } from '../../../shared/format/duration.pipe';
import { DayPipe } from '../../../shared/format/when.pipes';

/** Entries shown in a desktop month cell before "+n more". */
const VISIBLE_PER_CELL = 3;

/**
 * Month grid with a weekly total column. On phones the cells shrink to dots and the selected day's
 * entries are listed under the grid.
 */
@Component({
  selector: 'app-calendar-month-view',
  standalone: true,
  imports: [
    DurationPipe,
    IconComponent,
    DatePipe,
    DayPipe,
    DecimalPipe,
    RouterLink,
    TranslatePipe,
    CalendarEntryCardComponent,
    CalendarRaceChipComponent,
    CalendarSportTotalsComponent,
  ],
  templateUrl: './calendar-month-view.component.html',
  styleUrl: './calendar-month-view.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalendarMonthViewComponent {
  readonly rows = input.required<MonthRowVm[]>();
  /** The window's entries are still loading: placeholders instead of empty days. */
  readonly loading = input(false);
  /** Part of the month could not be loaded: an empty day is not called free. */
  readonly incomplete = input(false);
  readonly selected = input<DayVm | null>(null);
  readonly action = output<CalendarAction>();
  readonly daySelected = output<string>();

  private readonly agenda = viewChild<ElementRef<HTMLElement>>('agenda');
  private readonly injector = inject(Injector);

  readonly drag = inject(CalendarDragState);
  readonly trackEntry = entryTrackKey;
  readonly sportColor = sportColor;
  readonly sportOf = entrySport;
  readonly doneOf = entryDone;
  readonly visible = VISIBLE_PER_CELL;

  /** Weekday labels taken from the first row, so they follow the UI locale. */
  readonly weekdays = computed(() => this.rows()[0]?.days.map((d) => d.day.date) ?? []);

  /** Brings the day's entries into view: on small phones they start below the grid's fold. */
  selectDay(dateKey: string): void {
    this.daySelected.emit(dateKey);
    afterNextRender(() => this.agenda()?.nativeElement.scrollIntoView?.({ block: 'nearest' }), {
      injector: this.injector,
    });
  }

  onDrop(dateKey: string, event: DragEvent): void {
    const move = this.drag.drop(dateKey, event);
    if (move) this.action.emit(move);
  }

  focusDay(dateKey: string, event: Event): void {
    event.stopPropagation();
    this.action.emit({ type: 'focus-day', dateKey });
  }
}
