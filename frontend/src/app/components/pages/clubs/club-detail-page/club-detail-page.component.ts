import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  OnDestroy,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  ClubDetail,
  ClubService,
  ClubTrainingSession,
  isClubAdmin,
} from '../../../../services/club.service';
import { ClubSessionService } from '../../../../services/club-session.service';
import { ClubFeedService } from '../../../../services/club-feed.service';
import { ClubFeedTabComponent } from './tabs/club-feed-tab/club-feed-tab.component';
import { ClubSessionsTabComponent } from './tabs/club-sessions-tab/club-sessions-tab.component';
import { ClubMembersTabComponent } from './tabs/club-members-tab/club-members-tab.component';
import { ClubStatsTabComponent } from './tabs/club-stats-tab/club-stats-tab.component';
import { ClubLeaderboardTabComponent } from './tabs/club-leaderboard-tab/club-leaderboard-tab.component';
import { ClubRaceGoalsTabComponent } from './tabs/club-race-goals-tab/club-race-goals-tab.component';
import { ClubChatTabComponent } from './tabs/club-chat-tab/club-chat-tab.component';
import { ClubTestsTabComponent } from './tabs/club-tests-tab/club-tests-tab.component';
import { ClubTestService } from '../../../../services/club-test.service';
import { ChartPanelSkeletonComponent } from '../../../shared/skeleton/chart-panel-skeleton/chart-panel-skeleton.component';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import {
  BehaviorSubject,
  combineLatest,
  distinctUntilChanged,
  map,
  Observable,
  merge,
  shareReplay,
  skip,
  take,
  timer,
} from 'rxjs';
import { ErrorToastService } from '../../../../services/error-toast.service';
import { ConfirmDialogService } from '../../../shared/confirm-dialog/confirm-dialog.service';
import { ClubHeaderComponent } from './club-header/club-header.component';
import { ClubSessionTrainingComponent } from './club-session-training/club-session-training.component';
import { ClubTabBarComponent } from './club-tab-bar/club-tab-bar.component';
import { ClubTabId, parseClubTab } from './club-tab-bar/club-tabs';

const isMember = (club: ClubDetail) => club.currentMembershipStatus === 'ACTIVE';

@Component({
  selector: 'app-club-detail-page',
  standalone: true,
  imports: [
    ClubHeaderComponent,
    CommonModule,
    RouterModule,
    TranslatePipe,
    ClubFeedTabComponent,
    ClubSessionsTabComponent,
    ClubMembersTabComponent,
    ClubStatsTabComponent,
    ClubLeaderboardTabComponent,
    ClubRaceGoalsTabComponent,
    ClubChatTabComponent,
    ClubTestsTabComponent,
    ClubSessionTrainingComponent,
    ClubTabBarComponent,
    ChartPanelSkeletonComponent,
    EmptyStateComponent,
    LoadErrorComponent,
  ],
  templateUrl: './club-detail-page.component.html',
  styleUrl: './club-detail-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClubDetailPageComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private clubService = inject(ClubService);
  private clubSessionService = inject(ClubSessionService);
  private clubFeedService = inject(ClubFeedService);
  private clubTestService = inject(ClubTestService);
  private confirmDialog = inject(ConfirmDialogService);
  private translate = inject(TranslateService);
  private toasts = inject(ErrorToastService);

  selectedClub$ = this.clubService.selectedClub$;

  private readonly routeState$ = this.route.paramMap.pipe(
    map((params) => ({
      id: params.get('id') ?? '',
      tab: parseClubTab(params.get('tab')),
    })),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  /** Tab selected by the `/clubs/:id/:tab` route. */
  readonly activeTab$: Observable<ClubTabId> = this.routeState$.pipe(
    map((state) => state.tab),
    distinctUntilChanged(),
  );
  /** Visitors of a public club only get its agenda, whatever the link says. */
  readonly shownTab$: Observable<ClubTabId> = combineLatest([
    this.activeTab$,
    this.clubService.selectedClub$,
  ]).pipe(
    map(([tab, club]) => (club && !isMember(club) ? 'sessions' : tab)),
    distinctUntilChanged(),
  );
  readonly chatView = signal<'list' | 'chat'>('list');
  loadedTabs = new Set<ClubTabId>();

  readonly clubId = signal('');
  /** The club does not exist (or not for this user), or the server could not be reached. */
  readonly loadFailure$ = this.clubService.selectedClubFailure$;
  /** The session a workout is being attached to. */
  readonly trainingSession = signal<ClubTrainingSession | null>(null);
  private destroyRef = inject(DestroyRef);

  readonly isJoiningClub$ = new BehaviorSubject(false);
  readonly isLeavingClub$ = new BehaviorSubject(false);
  /** Join requests waiting for an admin, shown on the Members tab. */
  readonly pendingCount$ = this.clubService.pending$.pipe(map((pending) => pending.length));

  ngOnInit(): void {
    // Side effects of route changes: reset + load club data and lazily load the active tab's data.
    let prevId: string | null = null;
    this.routeState$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ id, tab }) => {
      // Unknown or hidden tabs (e.g. an old /gazette link) land on a real URL.
      if (this.route.snapshot.paramMap.get('tab') !== tab) {
        this.router.navigate(['/clubs', id, tab], { replaceUrl: true });
      }
      if (id !== prevId) {
        prevId = id;
        this.clubId.set(id);
        this.loadedTabs.clear();
        this.chatView.set('list');
        this.clubService.resetDetail();
        this.clubSessionService.resetDetail();
        this.clubFeedService.resetDetail();
        this.loadClub(id);
      }
    });

    // Only members may read the club: wait for the club itself, and start over after joining.
    combineLatest([
      this.activeTab$,
      this.selectedClub$.pipe(
        map((club) => (club && isMember(club) ? club.id : null)),
        distinctUntilChanged(),
      ),
    ])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([tab, memberOf]) => {
        if (memberOf && memberOf === this.clubId()) this.applyTab(tab);
        else this.loadedTabs.clear();
      });

    // Join requests (badge on Members), for those allowed to review them.
    this.selectedClub$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((club) => {
      if (club && this.canReviewRequests(club)) {
        this.clubService.loadPendingRequests(club.id);
      }
    });
  }

  loadClub(id: string): void {
    this.clubService.loadClubDetail(id);
  }

  ngOnDestroy(): void {
    this.clubService.resetDetail();
    this.clubSessionService.resetDetail();
    this.clubFeedService.resetDetail();
    this.clubTestService.resetDetail();
  }

  selectTab(tab: ClubTabId, activeTab: ClubTabId | null): void {
    if (tab === activeTab) return;
    this.router.navigate(['/clubs', this.clubId(), tab]);
  }

  private applyTab(tab: ClubTabId): void {
    if (tab !== 'chat') this.chatView.set('list');
    if (this.loadedTabs.has(tab)) return;
    this.loadedTabs.add(tab);
    const clubId = this.clubId();

    switch (tab) {
      case 'feed':
        break;
      case 'sessions':
        // The sessions tab loads its recurring templates and groups itself.
        this.clubService.loadAllMembers(clubId);
        break;
      case 'members':
        this.clubService.loadMembers(clubId);
        this.clubService.loadGroups(clubId);
        break;
      case 'stats':
        this.clubFeedService.loadExtendedStats(clubId);
        break;
      case 'leaderboard':
        this.clubFeedService.loadLeaderboard(clubId);
        break;
      case 'race-goals':
        // The race-goals tab owns its own season-scoped load (see its ngOnInit).
        break;
      case 'chat':
        break;
      case 'tests':
        this.clubTestService.loadTests(clubId);
        this.clubTestService.loadPresets(clubId);
        break;
    }
  }

  join(club: ClubDetail): void {
    this.isJoiningClub$.next(true);
    this.clubService
      .joinClub(club.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        error: () => this.isJoiningClub$.next(false),
        complete: () => {
          // The button waits for the club as a member sees it, which replaces it.
          merge(this.clubService.selectedClub$.pipe(skip(1)), timer(8000))
            .pipe(take(1), takeUntilDestroyed(this.destroyRef))
            .subscribe(() => this.isJoiningClub$.next(false));
          const key = club.visibility === 'PRIVATE' ? 'REQUESTED_TOAST' : 'JOINED_TOAST';
          this.say(`CLUB_DETAIL.${key}`, club.name);
        },
      });
  }

  private say(key: string, name: string): void {
    this.toasts.show(this.translate.instant(key, { name }), 'success');
  }

  async leave(club: ClubDetail): Promise<void> {
    if (club.currentMemberRole === 'OWNER') return;
    if (club.currentMembershipStatus === 'ACTIVE') {
      const confirmed = await this.confirmDialog.ask({
        title: this.translate.instant('CLUB_DETAIL.LEAVE_CONFIRM_TITLE', { name: club.name }),
        message: this.translate.instant(
          club.visibility === 'PRIVATE'
            ? 'CLUB_DETAIL.LEAVE_CONFIRM_PRIVATE'
            : 'CLUB_DETAIL.LEAVE_CONFIRM',
        ),
        confirmLabel: this.translate.instant('CLUB_DETAIL.BTN_LEAVE'),
        danger: true,
      });
      if (!confirmed) return;
    }
    this.isLeavingClub$.next(true);
    this.clubService
      .leaveClub(club.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        error: () => this.isLeavingClub$.next(false),
        complete: () => {
          this.isLeavingClub$.next(false);
          const wasMember = isMember(club);
          this.say(
            `CLUB_DETAIL.${wasMember ? 'LEFT_TOAST' : 'REQUEST_CANCELLED_TOAST'}`,
            club.name,
          );
        },
      });
  }

  onChatViewChange(view: 'list' | 'chat'): void {
    this.chatView.set(view);
  }

  canReviewRequests(club: ClubDetail): boolean {
    return isClubAdmin(club.currentMemberRole);
  }
}
