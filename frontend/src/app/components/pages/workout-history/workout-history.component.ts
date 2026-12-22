import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  OnInit,
  signal,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ActivatedRoute, Router } from '@angular/router';
import { combineLatest, forkJoin, of } from 'rxjs';
import {
  debounceTime,
  delay,
  distinctUntilChanged,
  filter,
  map,
  skip,
  switchMap,
  take,
} from 'rxjs/operators';
import { ConfirmDialogService } from '../../shared/confirm-dialog/confirm-dialog.service';
import { ResponsiveService } from '../../../services/responsive.service';
import { HistoryService, SavedSession } from '../../../services/history.service';
import { FitExportService } from '../../../services/fit-export.service';
import { CsvExportService } from '../../../services/csv-export.service';
import { AuthService } from '../../../services/auth.service';
import { StravaSyncService } from '../../../services/strava-sync.service';
import { goalDate, RaceGoalService } from '../../../services/race-goal.service';
import { EmptyStateComponent } from '../../shared/empty-state/empty-state.component';
import { SessionAnalysisComponent } from '../session-analysis/session-analysis.component';
import { SessionActionKind } from '../session-analysis/session-action-panel/session-action-panel.component';
import { SessionPickerModalComponent } from '../../shared/session-picker-modal/session-picker-modal.component';
import { HistoryFitImportService } from './history-fit-import.service';
import { linkPatches, pendingActionFor } from './history-list.utils';
import { hasAnyFilter, HistoryFiltersStore, toSessionFilters } from './history-filters.store';
import { HistoryListHeaderComponent } from './history-list-header/history-list-header.component';
import { SessionRowAction } from './history-session-row/history-session-row.component';
import { HistoryActivityListComponent } from './history-activity-list/history-activity-list.component';
import { HistoryDetailBarComponent } from './history-detail-bar/history-detail-bar.component';
import { HistoryFiltersDialogComponent } from './history-filters-dialog/history-filters-dialog.component';
import {
  ManualSessionInput,
  ManualSessionModalComponent,
} from './manual-session-modal/manual-session-modal.component';
import {
  LinkChange,
  LinkSessionsModalComponent,
} from './link-sessions-modal/link-sessions-modal.component';
import { LinkToScheduleModalComponent } from './link-to-schedule-modal/link-to-schedule-modal.component';

const LIST_HIDDEN_KEY = 'koval.history.listHidden';

/** The activity list is shown unless the user hid it last time. */
function readListHidden(): boolean {
  try {
    return localStorage.getItem(LIST_HIDDEN_KEY) === '1';
  } catch {
    return false;
  }
}

/** Sessions on the same calendar day as the anchor, excluding the anchor itself. */
function sameDayCandidates(anchor: SavedSession, all: SavedSession[]): SavedSession[] {
  const day = new Date(anchor.date).toDateString();
  return all.filter((s) => s.id !== anchor.id && new Date(s.date).toDateString() === day);
}

/**
 * Activity history: the list of recorded sessions (grouped by week) next to the analysis of
 * the selected one. The URL drives the selection: /history (list) and /history/:sessionId.
 */
@Component({
  selector: 'app-workout-history',
  standalone: true,
  imports: [
    AsyncPipe,
    TranslatePipe,
    SessionAnalysisComponent,
    EmptyStateComponent,
    SessionPickerModalComponent,
    HistoryListHeaderComponent,
    HistoryActivityListComponent,
    HistoryDetailBarComponent,
    HistoryFiltersDialogComponent,
    ManualSessionModalComponent,
    LinkSessionsModalComponent,
    LinkToScheduleModalComponent,
  ],
  providers: [HistoryFiltersStore, HistoryFitImportService],
  templateUrl: './workout-history.component.html',
  styleUrl: './workout-history.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutHistoryComponent implements OnInit {
  @ViewChild('fitInput') fitInputRef!: ElementRef<HTMLInputElement>;
  @ViewChild(ManualSessionModalComponent) manualModal?: ManualSessionModalComponent;
  @ViewChild(LinkSessionsModalComponent) linkModal?: LinkSessionsModalComponent;

  readonly historyService = inject(HistoryService);
  private readonly filters = inject(HistoryFiltersStore);
  private readonly fitImport = inject(HistoryFitImportService);
  private readonly fitExport = inject(FitExportService);
  private readonly csvExport = inject(CsvExportService);
  private readonly translate = inject(TranslateService);
  private readonly authService = inject(AuthService);
  private readonly stravaSync = inject(StravaSyncService);
  private readonly raceGoalService = inject(RaceGoalService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly responsive = inject(ResponsiveService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  readonly sessions$ = this.historyService.historySessions$;
  readonly historyState$ = this.historyService.historyState$;
  readonly selected$ = this.historyService.selectedSession$;
  readonly stravaSyncing$ = this.stravaSync.syncing$;
  readonly isMobile$ = this.responsive.isMobile$;
  readonly ftp$ = this.authService.user$.pipe(map((u) => u?.ftp ?? null));

  /** Dates (YYYY-MM-DD) with a race goal — a session on one of them asks to be classified. */
  readonly raceDates$ = this.raceGoalService.goals$.pipe(
    map((goals) => new Set(goals.map(goalDate).filter((d): d is string => !!d))),
  );

  readonly emptyDates: ReadonlySet<string> = new Set();

  /** Desktop: the list is hidden so the analysis gets the whole width. */
  listHidden = readListHidden();

  /** Selection driven by the URL; mobile shows either the list or the analysis. */
  private readonly sessionIdParam$ = this.route.paramMap.pipe(map((p) => p.get('sessionId')));
  readonly isListView$ = this.sessionIdParam$.pipe(map((id) => !id));

  /** The activity in the URL could not be opened (deleted, or a wrong link). */
  readonly missing$ = this.sessionIdParam$.pipe(
    switchMap((id) =>
      // The first value is what was selected before; a later null is the failed request.
      id ? this.selected$.pipe(map((selected, i) => i > 0 && !selected)) : of(false),
    ),
  );

  /** Sessions sharing a groupId with the selected one (chronological), for the analysis switcher. */
  readonly linkedSessions$ = combineLatest([this.selected$, this.sessions$]).pipe(
    map(([sel, all]) => {
      if (!sel?.groupId) return [];
      const members = all.filter((s) => s.groupId === sel.groupId);
      if (members.length < 2) return [];
      return [...members].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    }),
  );

  // ── Dialog state ───────────────────────────────────────────────
  filtersOpen = false;
  readonly manualModalOpen = signal(false);
  readonly linkModalOpen = signal(false);
  readonly linkAnchor = signal<SavedSession | null>(null);
  readonly linkCandidates = signal<SavedSession[]>([]);
  linkScheduleSession: SavedSession | null = null;
  /** Anchor session for the comparison picker. null = picker closed. */
  compareAnchor: SavedSession | null = null;

  readonly importing$ = this.fitImport.importing$;
  readonly importErrorKey$ = this.fitImport.errorKey$;

  ngOnInit(): void {
    // Keep the service selection in step with the route.
    combineLatest([this.sessionIdParam$, this.sessions$])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([id, sessions]) => {
        if (!id) {
          this.historyService.selectSession(null);
          return;
        }
        const match = sessions.find((s) => s.id === id);
        if (match) this.historyService.selectSession(match);
        else this.historyService.selectSessionById(id);
      });

    // Desktop landing on bare /history opens the latest activity so the analysis isn't empty.
    combineLatest([this.sessions$, this.responsive.isMobile$, this.sessionIdParam$])
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe(([sessions, mobile, id]) => {
        if (!mobile && !id && sessions.length > 0) {
          this.router.navigate(['/history', sessions[0].id], { replaceUrl: true });
        }
      });

    // Activities come eight weeks at a time: when the filters match none of them but older ones
    // exist, keep looking back instead of showing an empty list. A failed request leaves the
    // window where it was, which ends the search.
    this.historyState$
      .pipe(
        filter(
          (s) => !s.loading && s.hasMore && s.sessions.length === 0 && hasAnyFilter(s.filters),
        ),
        distinctUntilChanged(
          (a, b) => a.oldestWindowStart === b.oldestWindowStart && a.filters === b.filters,
        ),
        delay(0),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.historyService.loadOlderHistory());

    // Push filter changes server-side, debounced so typing a number is one request.
    // The first (empty) value is skipped: the service already loaded the unfiltered window.
    let hadFilters = false;
    this.filters.query$
      .pipe(skip(1), debounceTime(300), takeUntilDestroyed(this.destroyRef))
      .subscribe((query) => {
        const active = hasAnyFilter(query);
        if (active || hadFilters) this.historyService.setHistoryFilters(active ? query : {});
        hadFilters = active;
      });
  }

  // ── List ───────────────────────────────────────────────────────
  setListHidden(hidden: boolean): void {
    this.listHidden = hidden;
    try {
      localStorage.setItem(LIST_HIDDEN_KEY, hidden ? '1' : '0');
    } catch {
      /* storage unavailable — keep in-memory state only */
    }
  }

  pendingAction(
    session: SavedSession,
    raceDates: ReadonlySet<string> | null,
  ): SessionActionKind | null {
    return pendingActionFor(session, raceDates ?? new Set());
  }

  loadOlder(): void {
    this.historyService.loadOlderHistory();
  }

  exportCsv(): void {
    combineLatest([this.sessions$, this.ftp$])
      .pipe(take(1))
      .subscribe(([sessions]) => this.csvExport.exportSessions(sessions));
  }

  backToList(): void {
    this.router.navigate(['/history']);
  }

  clearFilters(): void {
    this.filters.resetAll();
  }

  /** Loading failed: asks again, with the filters the athlete had set. */
  retryLoad(): void {
    const query = toSessionFilters(this.filters.snapshot);
    if (hasAnyFilter(query)) this.historyService.setHistoryFilters(query);
    else this.historyService.reload();
  }

  open(sessionId: string): void {
    this.router.navigate(['/history', sessionId]);
  }

  onRowAction({ kind, session }: { kind: SessionRowAction; session: SavedSession }): void {
    switch (kind) {
      case 'compare':
        this.compareAnchor = session;
        break;
      case 'linkPlan':
        this.linkScheduleSession = session;
        break;
      case 'linkSessions':
        this.openLinkModal(session);
        break;
      case 'download':
        this.download(session);
        break;
      case 'delete':
        this.deleteSession(session);
        break;
    }
  }

  // ── Delete ─────────────────────────────────────────────────────
  /** Asks first; when the open activity is deleted, moves to the latest one (or the list on mobile). */
  async deleteSession(session: SavedSession): Promise<void> {
    const confirmed = await this.confirmDialog.ask({
      title: this.translate.instant('WORKOUT_HISTORY.DELETE_TITLE'),
      message: this.translate.instant('WORKOUT_HISTORY.DELETE_CONFIRM', { title: session.title }),
      confirmLabel: this.translate.instant('WORKOUT_HISTORY.BTN_DELETE'),
      danger: true,
    });
    if (!confirmed) return;
    const wasOpen = this.route.snapshot.paramMap.get('sessionId') === session.id;
    this.historyService
      .deleteSession(session.id)
      .pipe(
        switchMap(() => combineLatest([this.sessions$, this.responsive.isMobile$]).pipe(take(1))),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ([remaining, mobile]) => {
          if (!wasOpen) return;
          const next =
            !mobile && remaining.length > 0 ? ['/history', remaining[0].id] : ['/history'];
          this.router.navigate(next, { replaceUrl: true });
        },
        error: () => undefined, // surfaced by the error interceptor
      });
  }

  // ── Compare / link / download ──────────────────────────────────
  onCompareApply(sessionIds: string[]): void {
    this.compareAnchor = null;
    this.router.navigate(['/sessions/compare'], { queryParams: { ids: sessionIds.join(',') } });
  }

  openLinkModal(session: SavedSession): void {
    this.sessions$.pipe(take(1)).subscribe((all) => {
      this.linkAnchor.set(session);
      this.linkCandidates.set(sameDayCandidates(session, all));
      this.linkModalOpen.set(true);
    });
  }

  closeLinkModal(): void {
    this.linkModalOpen.set(false);
    this.linkAnchor.set(null);
    this.linkCandidates.set([]);
  }

  onLinkApply(change: LinkChange): void {
    const anchor = this.linkAnchor();
    if (!anchor) return;
    const patches = linkPatches(anchor.id, change);
    if (patches.length === 0) {
      this.linkModal?.finish();
      this.closeLinkModal();
      return;
    }
    const updates$ = patches.map((p) => this.historyService.setSessionGroup(p.id, p.groupId));
    forkJoin(updates$.length ? updates$ : [of(null)]).subscribe({
      next: () => {
        this.linkModal?.finish();
        this.closeLinkModal();
      },
      error: () => this.linkModal?.finish(),
    });
  }

  /** Strava activities without a FIT get one built from their streams first. */
  download(session: SavedSession): void {
    if (session.stravaActivityId && !session.fitFileId) {
      this.stravaSync.buildFit(session.id).subscribe({
        next: () => this.fitExport.exportSession(session, session.date),
      });
    } else {
      this.fitExport.exportSession(session, session.date);
    }
  }

  // ── Adding activities ──────────────────────────────────────────
  onManualCreate(payload: ManualSessionInput): void {
    this.historyService.createManualSession(payload).subscribe({
      next: () => {
        this.manualModal?.clearAndClose();
        this.manualModalOpen.set(false);
      },
      error: () =>
        this.manualModal?.setError(this.translate.instant('WORKOUT_HISTORY.MANUAL_SAVE_ERROR')),
    });
  }

  triggerUpload(): void {
    this.fitInputRef.nativeElement.click();
  }

  /** Opens the imported activity once saved, even when it is older than the loaded weeks. */
  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.fitImport
      .import(file)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => this.router.navigate(['/history', saved.id]),
        error: () => undefined, // shown inline (fitImport.errorKey$) or by the error interceptor
      });
  }
}
