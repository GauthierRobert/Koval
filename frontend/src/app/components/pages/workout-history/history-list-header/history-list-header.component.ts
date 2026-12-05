import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { HistoryAddMenuComponent } from '../history-add-menu/history-add-menu.component';
import { HistoryFiltersStore, HistorySport } from '../history-filters.store';

import { IconComponent } from '../../../shared/icon/icon.component';

const SPORTS: { value: HistorySport; labelKey: string }[] = [
  { value: null, labelKey: 'WORKOUT_HISTORY.SPORT_FILTER_ALL' },
  { value: 'CYCLING', labelKey: 'WORKOUT_HISTORY.SPORT_FILTER_BIKE' },
  { value: 'RUNNING', labelKey: 'WORKOUT_HISTORY.SPORT_FILTER_RUN' },
  { value: 'SWIMMING', labelKey: 'WORKOUT_HISTORY.SPORT_FILTER_SWIM' },
];

/** Top of the activity list: title, Filters, Add, and the sport filter. */
@Component({
  selector: 'app-history-list-header',
  standalone: true,
  imports: [IconComponent, AsyncPipe, TranslatePipe, SportIconComponent, HistoryAddMenuComponent],
  templateUrl: './history-list-header.component.html',
  styleUrl: './history-list-header.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HistoryListHeaderComponent {
  readonly filters = inject(HistoryFiltersStore);

  /** Collapsed icon rail: only the Add button is shown. */
  readonly compact = input(false);
  readonly importing = input(false);

  readonly openFilters = output<void>();
  readonly uploadFit = output<void>();
  readonly addManual = output<void>();

  readonly sports = SPORTS;
}
