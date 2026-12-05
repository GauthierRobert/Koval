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
  formatWeekRange,
  groupTitleFor,
  HistoryRow,
  SessionGroup,
  weekKeyOf,
} from '../workout-history-grouping';
import { formatShortDate, formatShortDuration, pendingActionFor } from '../history-list.utils';
import {
  HistorySessionRowComponent,
  SessionRowAction,
} from '../history-session-row/history-session-row.component';
import { HistoryGroupRowComponent } from '../history-group-row/history-group-row.component';
import { HistoryEmptyComponent } from '../history-empty/history-empty.component';

import { IconComponent } from '../../../shared/icon/icon.component';

/**
 * Body of the activity list: activities folded by week (the latest week open), with each
 * week's volume, gaps between active weeks, and "load older" / CSV export at the end.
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
  host: { '[class.is-rail]': 'rail()' },
})
export class HistoryActivityListComponent {
  private readonly translate = inject(TranslateService);

  readonly state = input.required<HistoryState>();
  readonly selectedId = input<string | null>(null);
  /** Collapsed icon rail (desktop). */
  readonly rail = input(false);
  readonly ftp = input<number | null>(null);
  /** Dates (YYYY-MM-DD) with a race goal: sessions on them ask to be classified. */
  readonly raceDates = input<ReadonlySet<string>>(new Set());
  readonly importing = input(false);

  readonly open = output<string>();
  readonly rowAction = output<{ kind: SessionRowAction; session: SavedSession }>();
  readonly loadOlder = output<void>();
  readonly exportCsv = output<void>();
  readonly uploadFit = output<void>();
  readonly addManual = output<void>();

  /** Weeks the user opened or closed; the others follow the default (latest week open). */
  private readonly folded = signal(new Map<string, boolean>());

  private readonly latestWeek = computed(() => {
    const first = this.state().sessions[0];
    return first ? weekKeyOf(new Date(first.date)) : null;
  });

  readonly rows = computed(() => {
    const sessions = this.state().sessions;
    const overrides = this.folded();
    const latest = this.latestWeek();
    const open = new Set<string>();
    for (const s of sessions) {
      const key = weekKeyOf(new Date(s.date));
      if (overrides.get(key) ?? key === latest) open.add(key);
    }
    return buildHistoryRows(sessions, open, new Set());
  });

  readonly formatWeekRange = formatWeekRange;
  readonly formatShortDate = formatShortDate;
  readonly formatShortDuration = formatShortDuration;

  isOpen(weekKey: string): boolean {
    return this.folded().get(weekKey) ?? weekKey === this.latestWeek();
  }

  toggleWeek(weekKey: string): void {
    const next = new Map(this.folded());
    next.set(weekKey, !this.isOpen(weekKey));
    this.folded.set(next);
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
