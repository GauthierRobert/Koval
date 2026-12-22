import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { EmptyStateComponent } from '../../shared/empty-state/empty-state.component';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, Observable, combineLatest, of } from 'rxjs';
import {
  catchError,
  distinctUntilChanged,
  map,
  shareReplay,
  startWith,
  switchMap,
} from 'rxjs/operators';
import {
  ComparisonReport,
  SessionComparisonService,
} from '../../../services/session-comparison.service';
import {
  ComparePickerAnchor,
  SessionPickerModalComponent,
} from '../../shared/session-picker-modal/session-picker-modal.component';
import { SportIconComponent } from '../../shared/sport-icon/sport-icon.component';
import { HistoryService } from '../../../services/history.service';
import { isServerDown } from '../../../utils/failure-message.util';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { MAX_COMPARED_SESSIONS, withMovingTime } from './comparison.utils';
import { hasPowerCurves } from './comparison-blocks.utils';
import { ComparisonLineupComponent } from './comparison-lineup/comparison-lineup.component';
import { ComparisonOverviewComponent } from './comparison-overview/comparison-overview.component';
import { ComparisonTimelineComponent } from './comparison-timeline/comparison-timeline.component';
import { ComparisonIntervalsComponent } from './comparison-intervals/comparison-intervals.component';
import { ComparisonBestEffortsComponent } from './comparison-best-efforts/comparison-best-efforts.component';

import { IconComponent } from '../../shared/icon/icon.component';
import { formatDayHeader } from '../../../utils/date.utils';

export type CompareTab = 'overview' | 'timeline' | 'intervals' | 'power';

interface TabDef {
  id: CompareTab;
  labelKey: string;
  count?: number;
}

type PageState =
  | { status: 'loading' }
  | { status: 'invalid' }
  /** Deleted, not readable, or of different sports: trying again changes nothing. */
  | { status: 'missing' }
  | { status: 'failed' }
  | { status: 'ready'; report: ComparisonReport; ids: string[]; dateRange: string };

interface PageVm {
  state: PageState;
  tabs: TabDef[];
  tab: CompareTab;
}

const TAB_IDS: CompareTab[] = ['overview', 'timeline', 'intervals', 'power'];

/**
 * Compares 2-4 sessions of one sport. The URL holds everything: `ids` (reference first) and
 * `view` (the open tab), so a comparison can be shared, reloaded and navigated back to.
 */
@Component({
  selector: 'app-session-comparison-page',
  standalone: true,
  imports: [
    EmptyStateComponent,
    IconComponent,
    LoadErrorComponent,
    AsyncPipe,
    RouterLink,
    TranslatePipe,
    SessionPickerModalComponent,
    SportIconComponent,
    ComparisonLineupComponent,
    ComparisonOverviewComponent,
    ComparisonTimelineComponent,
    ComparisonIntervalsComponent,
    ComparisonBestEffortsComponent,
  ],
  templateUrl: './session-comparison.page.html',
  styleUrl: './session-comparison.page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionComparisonPageComponent {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private service = inject(SessionComparisonService);
  private history = inject(HistoryService);

  readonly maxSessions = MAX_COMPARED_SESSIONS;

  private retry$ = new BehaviorSubject<void>(undefined);
  readonly pickerAnchor$ = new BehaviorSubject<ComparePickerAnchor | null>(null);

  private ids$: Observable<string[]> = this.route.queryParamMap.pipe(
    map((p) => (p.get('ids') ?? '').split(',').filter(Boolean)),
    map((ids) => Array.from(new Set(ids)).slice(0, MAX_COMPARED_SESSIONS)),
    distinctUntilChanged((a, b) => a.join(',') === b.join(',')),
  );

  private requestedTab$: Observable<CompareTab> = this.route.queryParamMap.pipe(
    map((p) => p.get('view') as CompareTab),
    map((v) => (TAB_IDS.includes(v) ? v : 'overview')),
    distinctUntilChanged(),
  );

  private state$: Observable<PageState> = combineLatest([this.ids$, this.retry$]).pipe(
    switchMap(([ids]) => {
      if (ids.length < 2) return of<PageState>({ status: 'invalid' });
      return combineLatest([this.service.compare(ids), this.history.historySessions$]).pipe(
        map(([report, loaded]) => ({
          ...report,
          sessions: withMovingTime(report.sessions, loaded),
        })),
        map((report): PageState => ({
          status: 'ready',
          report,
          ids: report.sessions.map((s) => s.id),
          dateRange: this.dateRange(report),
        })),
        catchError((err) => of<PageState>({ status: isServerDown(err) ? 'failed' : 'missing' })),
        startWith<PageState>({ status: 'loading' }),
      );
    }),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  readonly vm$: Observable<PageVm> = combineLatest([this.state$, this.requestedTab$]).pipe(
    map(([state, requested]) => {
      const tabs = state.status === 'ready' ? this.tabsFor(state.report) : [];
      const tab = tabs.some((t) => t.id === requested) ? requested : 'overview';
      return { state, tabs, tab };
    }),
  );

  private readonly tablist = viewChild<ElementRef<HTMLElement>>('tablist');
  private readonly requestedTab = toSignal(this.requestedTab$);

  constructor() {
    // Phones scroll the tabs sideways: the open one must be in view, also from a link.
    afterRenderEffect(() => {
      this.requestedTab();
      const list = this.tablist()?.nativeElement;
      const active = list?.querySelector<HTMLElement>('[aria-selected="true"]');
      if (!list || !active) return;
      const a = active.getBoundingClientRect();
      const l = list.getBoundingClientRect();
      if (a.left < l.left || a.right > l.right)
        list.scrollLeft += a.left - l.left - (l.width - a.width) / 2;
    });
  }

  setTab(tab: CompareTab): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { view: tab === 'overview' ? null : tab },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Arrow keys move between tabs, as in any tablist. */
  onTabKey(event: KeyboardEvent, tabs: TabDef[], current: CompareTab): void {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const idx = tabs.findIndex((t) => t.id === current);
    const next = tabs[(idx + step + tabs.length) % tabs.length];
    this.setTab(next.id);
    const host = (event.currentTarget as HTMLElement | null)?.parentElement;
    queueMicrotask(() => host?.querySelector<HTMLElement>(`[data-tab="${next.id}"]`)?.focus());
  }

  retry(): void {
    this.retry$.next();
  }

  makeReference(report: ComparisonReport, id: string): void {
    const ids = report.sessions.map((s) => s.id);
    this.navigateIds([id, ...ids.filter((x) => x !== id)]);
  }

  removeSession(report: ComparisonReport, id: string): void {
    const ids = report.sessions.map((s) => s.id).filter((x) => x !== id);
    if (ids.length >= 2) this.navigateIds(ids);
  }

  openPicker(report: ComparisonReport): void {
    const ref = report.sessions[0];
    this.pickerAnchor$.next({
      id: ref.id,
      title: ref.title,
      sportType: report.sportType,
      date: ref.completedAt,
      totalDuration: ref.totalDurationSeconds,
    });
  }

  onPickerApply(ids: string[]): void {
    this.pickerAnchor$.next(null);
    this.navigateIds(ids);
  }

  closePicker(): void {
    this.pickerAnchor$.next(null);
  }

  private navigateIds(ids: string[]): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { ids: ids.slice(0, MAX_COMPARED_SESSIONS).join(',') },
      queryParamsHandling: 'merge',
    });
  }

  private tabsFor(report: ComparisonReport): TabDef[] {
    const tabs: TabDef[] = [
      { id: 'overview', labelKey: 'SESSION_COMPARE.TAB_OVERVIEW' },
      { id: 'timeline', labelKey: 'SESSION_COMPARE.TAB_TIMELINE' },
    ];
    if (report.alignedBlocks.length) {
      tabs.push({
        id: 'intervals',
        labelKey: 'SESSION_COMPARE.TAB_INTERVALS',
        count: report.alignedBlocks.length,
      });
    }
    if (report.sportType === 'CYCLING' && hasPowerCurves(report.sessions)) {
      tabs.push({ id: 'power', labelKey: 'SESSION_COMPARE.TAB_POWER' });
    }
    return tabs;
  }

  private dateRange(report: ComparisonReport): string {
    const times = report.sessions.map((s) => new Date(s.completedAt).getTime());
    const fmt = (t: number) => formatDayHeader(new Date(t), 'dateYear');
    const lo = Math.min(...times);
    const hi = Math.max(...times);
    return lo === hi ? fmt(lo) : `${fmt(lo)} – ${fmt(hi)}`;
  }
}
