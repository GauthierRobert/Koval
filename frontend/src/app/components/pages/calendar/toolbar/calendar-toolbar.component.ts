import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  LOCALE_ID,
  output,
  signal,
} from '@angular/core';
import { DatePipe, formatDate } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import {
  CalendarFilterPanelComponent,
  FilterOptions,
} from '../filter-panel/calendar-filter-panel.component';
import {
  CalendarMode,
  CalendarRange,
  ClubCalendarPreferences,
  periodTitle,
} from '../calendar.utils';
import { IconComponent } from '../../../shared/icon/icon.component';
import { RovingRadiosDirective } from '../../../shared/roving-radios/roving-radios.directive';

/** The period as the page title, then prev / today / next, week / month and the club filter. */
@Component({
  selector: 'app-calendar-toolbar',
  standalone: true,
  imports: [
    IconComponent,
    DatePipe,
    TranslatePipe,
    CalendarFilterPanelComponent,
    RovingRadiosDirective,
  ],
  templateUrl: './calendar-toolbar.component.html',
  styleUrl: './calendar-toolbar.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalendarToolbarComponent {
  readonly range = input.required<CalendarRange>();
  readonly isoWeek = input.required<number>();
  readonly hiddenFilters = input(0);
  readonly filterOptions = input<FilterOptions | null>(null);
  readonly prefs = input.required<ClubCalendarPreferences>();

  readonly step = output<-1 | 1>();
  readonly today = output<void>();
  readonly mode = output<CalendarMode>();
  readonly prefsChange = output<ClubCalendarPreferences>();
  readonly exportIcs = output<void>();

  private readonly locale = inject(LOCALE_ID);

  readonly title = computed(() =>
    periodTitle(this.range(), (date, format) => formatDate(date, format, this.locale)),
  );
  readonly filterOpen = signal(false);
}
