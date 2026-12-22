import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Race } from '../../../../services/race.service';
import { uiLocale } from '../../../../utils/locale.util';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';
import { RaceListItemComponent } from '../race-list-item/race-list-item.component';
import { groupByMonth } from '../races-page.utils';

/** Rows drawn at once: the whole catalog is hundreds of races. */
const PAGE = 40;

/** The filtered races as a season calendar: count, months, rows, empty state and "show more". */
@Component({
  selector: 'app-race-results',
  standalone: true,
  imports: [DatePipe, TranslatePipe, EmptyStateComponent, RaceListItemComponent],
  templateUrl: './race-results.component.html',
  styleUrl: './race-results.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RaceResultsComponent {
  /** Chronological. */
  readonly races = input.required<Race[]>();
  readonly loading = input(false);
  /** Period the list covers ("Next 12 months"), said next to the count. */
  readonly period = input('');
  /** Race open next to the list; null when none (or on phones). */
  readonly selectedId = input<string | null>(null);
  readonly goalRaceIds = input<ReadonlySet<string>>(new Set());
  /** Whether filters or a search are set, so the list offers to clear them. */
  readonly canReset = input(false);

  readonly pick = output<Race>();
  readonly resetFilters = output<void>();
  readonly addRace = output<void>();

  readonly locale = uiLocale();

  /** Back to the first rows when the filters give another list, not when a race is updated. */
  private readonly limit = linkedSignal<number, number>({
    source: () => this.races().length,
    computation: () => PAGE,
  });
  readonly months = computed(() => groupByMonth(this.races().slice(0, this.limit())));
  readonly hasMore = computed(() => this.races().length > this.limit());

  showMore(): void {
    this.limit.update((n) => n + PAGE);
  }
}
