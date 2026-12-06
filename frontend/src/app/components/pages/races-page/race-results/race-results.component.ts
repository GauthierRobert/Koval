import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Race } from '../../../../services/race.service';
import { RaceListItemComponent } from '../race-list-item/race-list-item.component';

/** The filtered race list: count, loading skeleton, empty state, rows and "load more". */
@Component({
  selector: 'app-race-results',
  standalone: true,
  imports: [TranslatePipe, RaceListItemComponent],
  templateUrl: './race-results.component.html',
  styleUrl: './race-results.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RaceResultsComponent {
  readonly races = input.required<Race[]>();
  readonly loading = input(false);
  /** Race highlighted as open in the side panel; null when none (or on phones). */
  readonly selectedId = input<string | null>(null);
  readonly goalRaceIds = input<ReadonlySet<string>>(new Set());
  /** Whether filters or a search are set, so the empty state offers to clear them. */
  readonly canReset = input(false);
  readonly hasMore = input(false);

  readonly pick = output<Race>();
  readonly resetFilters = output<void>();
  readonly loadMore = output<void>();
}
