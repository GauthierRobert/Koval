import { ChangeDetectionStrategy, Component, inject, Input, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, map } from 'rxjs';
import { ClubFeedService } from '../../../../../../../services/club-feed.service';
import { MemberEngagement } from '../../../../../../../models/club.model';
import { uiLocale } from '../../../../../../../utils/locale.util';

import { LoadErrorComponent } from '../../../../../../shared/load-error/load-error.component';
import { IconComponent } from '../../../../../../shared/icon/icon.component';
import { SegmentedComponent } from '../../../../../../shared/segmented/segmented.component';

type SortColumn = 'name' | 'comments' | 'reactions' | 'sessions' | 'lastActive';
interface SortState {
  col: SortColumn;
  dir: 'asc' | 'desc';
}

/** Per-member feed activity for club managers, with a period switcher and sortable columns. */
@Component({
  selector: 'app-engagement-insights-panel',
  standalone: true,
  imports: [SegmentedComponent, IconComponent, CommonModule, LoadErrorComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './engagement-insights-panel.component.html',
  styleUrl: './engagement-insights-panel.component.css',
})
export class EngagementInsightsPanelComponent implements OnInit {
  @Input({ required: true }) clubId!: string;

  private feedService = inject(ClubFeedService);

  readonly periods = [7, 30, 90].map((days) => ({
    value: days,
    label: `CLUB_MEMBERS.PERIOD_${days}`,
  }));
  days = 30;
  readonly sort$ = new BehaviorSubject<SortState>({ col: 'comments', dir: 'desc' });

  readonly columns: Array<{ col: SortColumn; label: string; numeric: boolean }> = [
    { col: 'name', label: 'CLUB_MEMBERS.MEMBER', numeric: false },
    { col: 'sessions', label: 'CLUB_MEMBERS.SESSIONS', numeric: true },
    { col: 'comments', label: 'CLUB_MEMBERS.COMMENTS', numeric: true },
    { col: 'reactions', label: 'CLUB_MEMBERS.REACTIONS', numeric: true },
    { col: 'lastActive', label: 'CLUB_MEMBERS.LAST_ACTIVE', numeric: false },
  ];

  readonly vm$ = combineLatest([
    this.feedService.engagementInsights$,
    this.feedService.engagementInsightsPhase$,
    this.sort$,
  ]).pipe(
    map(([insights, phase, sort]) => {
      // The API always sends `members`, but guard against partial payloads.
      const members = insights?.members ?? [];
      return {
        phase,
        sort,
        rows: this.sortRows(members, sort).map((m) => ({
          ...m,
          dormant: m.commentsPosted === 0 && m.reactionsGiven === 0 && m.sessionsCompleted === 0,
          lastActive: this.relativeTime(m.lastActiveAt),
        })),
      };
    }),
  );

  ngOnInit(): void {
    this.reload();
  }

  setPeriod(days: number): void {
    if (days === this.days) return;
    this.days = days;
    this.reload();
  }

  reload(): void {
    this.feedService.loadEngagementInsights(this.clubId, this.days);
  }

  setSort(col: SortColumn): void {
    const cur = this.sort$.value;
    this.sort$.next(
      cur.col === col
        ? { col, dir: cur.dir === 'asc' ? 'desc' : 'asc' }
        : { col, dir: col === 'name' ? 'asc' : 'desc' },
    );
  }

  ariaSort(sort: SortState, col: SortColumn): 'ascending' | 'descending' | 'none' {
    if (sort.col !== col) return 'none';
    return sort.dir === 'asc' ? 'ascending' : 'descending';
  }

  private sortRows(rows: MemberEngagement[], sort: SortState): MemberEngagement[] {
    const dir = sort.dir === 'asc' ? 1 : -1;
    const value = (m: MemberEngagement): number => {
      switch (sort.col) {
        case 'comments':
          return m.commentsPosted;
        case 'reactions':
          return m.reactionsGiven;
        case 'sessions':
          return m.sessionsCompleted;
        case 'lastActive':
          return m.lastActiveAt ? new Date(m.lastActiveAt).getTime() : 0;
        default:
          return 0;
      }
    };
    return [...rows].sort((a, b) =>
      sort.col === 'name'
        ? dir * (a.displayName ?? '').localeCompare(b.displayName ?? '')
        : dir * (value(a) - value(b)),
    );
  }

  private relativeTime(dateStr: string | undefined): string {
    if (!dateStr) return '—';
    const days = Math.floor((Date.now() - new Date(dateStr).getTime()) / 86400000);
    const rtf = new Intl.RelativeTimeFormat(uiLocale(), { numeric: 'auto' });
    if (days < 30) return rtf.format(-Math.max(days, 0), 'day');
    return rtf.format(-Math.floor(days / 30), 'month');
  }
}
