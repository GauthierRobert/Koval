import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  untracked,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { CalendarEntryCardComponent } from '../entry-card/calendar-entry-card.component';
import { CalendarRaceChipComponent } from '../race-chip/calendar-race-chip.component';
import { CalendarDayStripComponent } from '../day-strip/calendar-day-strip.component';
import { CalendarAction, CalendarDragState } from '../calendar-actions';
import { DayVm, entryTrackKey } from '../calendar.utils';

import { IconComponent } from '../../../shared/icon/icon.component';

const PHONE = '(max-width: 768px)';

/** Seven day columns on desktop; on phones a day-by-day agenda under a strip of the week. */
@Component({
  selector: 'app-calendar-week-view',
  standalone: true,
  imports: [
    IconComponent,
    DatePipe,
    TranslatePipe,
    CalendarEntryCardComponent,
    CalendarRaceChipComponent,
    CalendarDayStripComponent,
  ],
  templateUrl: './calendar-week-view.component.html',
  styleUrl: './calendar-week-view.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalendarWeekViewComponent {
  readonly days = input.required<DayVm[]>();
  /** The window's entries are still loading: placeholders instead of "rest day". */
  readonly loading = input(false);
  /** Part of the week could not be loaded: a day without entries is not called a rest day. */
  readonly incomplete = input(false);
  readonly action = output<CalendarAction>();
  readonly step = output<-1 | 1>();

  readonly drag = inject(CalendarDragState);
  readonly trackEntry = entryTrackKey;

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector = inject(Injector);

  /** The week on screen once its entries are there; null while they load. */
  private readonly loadedWeek = computed(() => (this.loading() ? null : this.days()[0]?.day.key));

  constructor() {
    // Phones: each time a week opens, start the agenda on today rather than on Monday.
    effect(() => {
      if (!this.loadedWeek()) return;
      // The notice above the week says what is missing: do not scroll past it.
      if (untracked(this.incomplete)) return;
      const days = untracked(this.days);
      const today = days.findIndex((d) => d.day.isToday);
      // Nothing earlier in the week to skip over: stay at the top of the page.
      if (!days.slice(0, Math.max(today, 0)).some((d) => d.entries.length || d.goals.length))
        return;
      this.scrollToDay(days[today].day.key, 'auto');
    });
  }

  /** From the strip while it is stuck to the top: the new week starts under it, not mid-way. */
  onStep(direction: -1 | 1): void {
    const host = this.host.nativeElement;
    const scroller = host.closest('.page');
    const stuck =
      !!scroller && host.getBoundingClientRect().top < scroller.getBoundingClientRect().top;
    this.step.emit(direction);
    if (stuck) this.scrollTo('.day-column', 'auto');
  }

  onDrop(dateKey: string, event: DragEvent): void {
    const move = this.drag.drop(dateKey, event);
    if (move) this.action.emit(move);
  }

  /** Phones only: on larger screens the whole week is already in view. */
  scrollToDay(dateKey: string, behavior: ScrollBehavior = 'smooth'): void {
    this.scrollTo(`[data-day="${dateKey}"]`, behavior);
  }

  private scrollTo(selector: string, behavior: ScrollBehavior): void {
    if (typeof window.matchMedia !== 'function' || !window.matchMedia(PHONE).matches) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    afterNextRender(
      () =>
        this.host.nativeElement
          .querySelector(selector)
          ?.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : behavior }),
      { injector: this.injector },
    );
  }
}
