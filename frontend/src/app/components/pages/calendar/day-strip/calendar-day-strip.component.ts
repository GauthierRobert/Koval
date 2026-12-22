import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../shared/icon/icon.component';
import { sportColor } from '../../../../utils/sport-color.util';
import { DayVm, entryDone, entrySport } from '../calendar.utils';

/** Marks shown under a day number before the rest is left to the agenda. */
const MAX_MARKS = 3;

interface StripDay {
  key: string;
  date: Date;
  isToday: boolean;
  isPast: boolean;
  count: number;
  marks: { color: string; done: boolean; race?: true }[];
}

/**
 * Phones: the whole week in one sticky row (what is planned, what is done). A tap jumps to the
 * day in the agenda below; the arrows change week without scrolling back to the toolbar.
 */
@Component({
  selector: 'app-calendar-day-strip',
  standalone: true,
  imports: [DatePipe, TranslatePipe, IconComponent],
  template: `
    <nav class="strip" [attr.aria-label]="'CALENDAR.STRIP_LABEL' | translate">
      <button
        type="button"
        class="strip-step"
        (click)="step.emit(-1)"
        [attr.aria-label]="'CALENDAR.NAV_PREV_WEEK' | translate"
      >
        <svg appIcon="chevron-left" width="16" height="16" aria-hidden="true"></svg>
      </button>
      @for (d of cells(); track d.key) {
        <button
          type="button"
          class="strip-day"
          [class.is-today]="d.isToday"
          [class.is-past]="d.isPast"
          [attr.aria-current]="d.isToday ? 'date' : null"
          [attr.aria-label]="
            'CALENDAR.STRIP_DAY' | translate: { date: (d.date | date: 'EEEE d'), count: d.count }
          "
          (click)="pick.emit(d.key)"
        >
          <span class="strip-dow">{{ d.date | date: 'EEEEE' }}</span>
          <span class="strip-num">{{ d.date | date: 'd' }}</span>
          <span class="strip-marks">
            @for (m of d.marks; track $index) {
              <span
                class="mark"
                [class.is-race]="m.race"
                [class.is-done]="m.done"
                [style.--mark]="m.color"
              ></span>
            }
          </span>
        </button>
      }
      <button
        type="button"
        class="strip-step"
        (click)="step.emit(1)"
        [attr.aria-label]="'CALENDAR.NAV_NEXT_WEEK' | translate"
      >
        <svg appIcon="chevron-right" width="16" height="16" aria-hidden="true"></svg>
      </button>
    </nav>
  `,
  styleUrl: './calendar-day-strip.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalendarDayStripComponent {
  readonly days = input.required<DayVm[]>();
  readonly pick = output<string>();
  readonly step = output<-1 | 1>();

  readonly cells = computed<StripDay[]>(() =>
    this.days().map(({ day, entries, goals }) => ({
      ...day,
      count: entries.length + goals.length,
      marks: [
        ...goals.map(() => ({ color: 'var(--accent-color)', done: true, race: true as const })),
        ...entries.map((e) => ({ color: sportColor(entrySport(e)), done: entryDone(e) })),
      ].slice(0, MAX_MARKS),
    })),
  );
}
