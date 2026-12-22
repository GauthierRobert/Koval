import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { HistoryState, SavedSession } from '../../../../services/history.service';
import { SkeletonComponent } from '../../../shared/skeleton/skeleton.component';
import {
  buildHistoryRows,
  groupTitleFor,
  HistoryRow,
  SessionGroup,
  weekKeyOf,
} from '../workout-history-grouping';
import { formatWeekRange } from '../../../../utils/date.utils';
import { formatShortDuration, pendingActionFor } from '../history-list.utils';
import { hasAnyFilter } from '../history-filters.store';
import {
  HistorySessionRowComponent,
  SessionRowAction,
} from '../history-session-row/history-session-row.component';
import { HistoryGroupRowComponent } from '../history-group-row/history-group-row.component';
import { HistoryEmptyComponent } from '../history-empty/history-empty.component';

import { IconComponent } from '../../../shared/icon/icon.component';

/**
 * Body of the activity list: activities by week (every week open, each one foldable), with the
 * week's volume, gaps between active weeks, and "load older" at the end.
 */
@Component({
  selector: 'app-history-activity-list',
  standalone: true,
  imports: [
    IconComponent,
    TranslatePipe,
    SkeletonComponent,
    HistorySessionRowComponent,
    HistoryGroupRowComponent,
    HistoryEmptyComponent,
  ],
  templateUrl: './history-activity-list.component.html',
  styleUrl: './history-activity-list.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HistoryActivityListComponent {
  private readonly translate = inject(TranslateService);

  readonly state = input.required<HistoryState>();
  readonly selectedId = input<string | null>(null);
  readonly ftp = input<number | null>(null);
  /** Dates (YYYY-MM-DD) with a race goal: sessions on them ask to be classified. */
  readonly raceDates = input<ReadonlySet<string>>(new Set());
  readonly importing = input(false);

  readonly open = output<string>();
  readonly rowAction = output<{ kind: SessionRowAction; session: SavedSession }>();
  readonly loadOlder = output<void>();
  readonly clearFilters = output<void>();
  readonly retry = output<void>();
  readonly uploadFit = output<void>();
  readonly addManual = output<void>();

  /** Weeks the user folded. */
  private readonly folded = signal<ReadonlySet<string>>(new Set());

  /** Why the list is empty. A loaded window always has a start: without one, loading failed. */
  readonly emptyKind = computed(() => {
    const s = this.state();
    if (s.oldestWindowStart === null) return 'failed';
    if (s.hasMore) return 'quiet';
    return hasAnyFilter(s.filters) ? 'filtered' : 'new';
  });

  readonly rows = computed(() => {
    const sessions = this.state().sessions;
    const folded = this.folded();
    const open = new Set(sessions.map((s) => weekKeyOf(new Date(s.date))));
    for (const key of folded) open.delete(key);
    return buildHistoryRows(sessions, open, new Set());
  });

  readonly formatWeekRange = formatWeekRange;
  readonly formatShortDuration = formatShortDuration;

  isOpen(weekKey: string): boolean {
    return !this.folded().has(weekKey);
  }

  toggleWeek(weekKey: string): void {
    const next = new Set(this.folded());
    if (!next.delete(weekKey)) next.add(weekKey);
    this.folded.set(next);
  }

  /** "This week" / "Last week" for the two weeks people think of that way. */
  relativeWeek(start: Date): string | null {
    const key = weekKeyOf(start);
    const now = new Date();
    if (key === weekKeyOf(now)) return 'WORKOUT_HISTORY.THIS_WEEK';
    const lastWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7);
    return key === weekKeyOf(lastWeek) ? 'WORKOUT_HISTORY.LAST_WEEK' : null;
  }

  trackRow(row: HistoryRow): string {
    if (row.kind === 'session') return `s-${row.session.id}`;
    if (row.kind === 'week') return `w-${row.weekKey}`;
    if (row.kind === 'group') return `g-${row.groupKey}`;
    return row.rowKey;
  }

  pendingAction(session: SavedSession) {
    return pendingActionFor(session, this.raceDates());
  }

  groupSelected(group: SessionGroup): boolean {
    const id = this.selectedId();
    return !!id && group.sessions.some((s) => s.id === id);
  }

  groupTitle(group: SessionGroup): string {
    if (group.kind === 'race') {
      const triathlon = groupTitleFor(group, {}) === 'Triathlon';
      return this.translate.instant(
        triathlon ? 'WORKOUT_HISTORY.GROUP_TRIATHLON' : 'WORKOUT_HISTORY.GROUP_MULTISPORT',
      );
    }
    return groupTitleFor(group, {
      CYCLING: this.translate.instant('WORKOUT_HISTORY.SPORT_FILTER_BIKE'),
      RUNNING: this.translate.instant('WORKOUT_HISTORY.SPORT_FILTER_RUN'),
      SWIMMING: this.translate.instant('WORKOUT_HISTORY.SPORT_FILTER_SWIM'),
    });
  }

  openGroup(group: SessionGroup): void {
    if (group.sessions.length > 0) this.open.emit(group.sessions[0].id);
  }
}
