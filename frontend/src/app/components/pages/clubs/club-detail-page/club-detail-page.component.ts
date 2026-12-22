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
  canManageClub,
  ClubDetail,
  ClubGroup,
  ClubInviteCode,
  ClubService,
  ClubTrainingSession,
  GroupLinkedTraining,
  getEffectiveLinkedTrainings,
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
import { TrainingActionModalComponent } from '../../../shared/training-action-modal/training-action-modal.component';
import { ChartPanelSkeletonComponent } from '../../../shared/skeleton/chart-panel-skeleton/chart-panel-skeleton.component';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';
import { ActionContext } from '../../../../services/ai-action.service';
import {
  BehaviorSubject,
  distinctUntilChanged,
  map,
  Observable,
  shareReplay,
  skip,
  take,
} from 'rxjs';
import { uiLocale } from '../../../../utils/locale.util';

import { ConfirmDialogService } from '../../../shared/confirm-dialog/confirm-dialog.service';
import { ClubHeaderComponent } from './club-header/club-header.component';

type TabId =
  'feed' | 'sessions' | 'members' | 'stats' | 'leaderboard' | 'race-goals' | 'chat' | 'tests';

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
    TrainingActionModalComponent,
    ChartPanelSkeletonComponent,
    EmptyStateComponent,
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

  selectedClub$ = this.clubService.selectedClub$;

  private readonly routeState$ = this.route.paramMap.pipe(
    map((params) => ({
      id: params.get('id') ?? '',
      tab: this.parseTab(params.get('tab') ?? undefined),
    })),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  /** Tab selected by the `/clubs/:id/:tab` route. */
  readonly activeTab$: Observable<TabId> = this.routeState$.pipe(
    map((state) => state.tab),
    distinctUntilChanged(),
  );
  readonly chatView = signal<'list' | 'chat'>('list');
  loadedTabs = new Set<TabId>();

  readonly clubId = signal('');
  /** The club does not exist, is not visible to this user, or the request failed. */
  readonly loadFailed = signal(false);
  readonly showAiModal = signal(false);
  readonly aiContext = signal<ActionContext>({});
  readonly aiSessionInfo = signal<{
    scheduledAt?: string;
    sport?: string;
    clubGroupName?: string;
  } | null>(null);
  private aiSessionDate: string | undefined;
  readonly aiExistingLinkedTrainings = signal<GroupLinkedTraining[]>([]);
  readonly aiSessionGroupId = signal<string | undefined>(undefined);
  private destroyRef = inject(DestroyRef);

  readonly isJoiningClub$ = new BehaviorSubject(false);
  readonly isLeavingClub$ = new BehaviorSubject(false);
  clubInviteCode$: Observable<ClubInviteCode | null> = this.clubService.inviteCodes$.pipe(
    map((codes) => codes.find((c) => c.active && !c.clubGroupId) ?? null),
  );

  /** Join requests waiting for an admin, shown on the Members tab. */
  readonly pendingCount$ = this.clubService.pending$.pipe(map((pending) => pending.length));

  /** Ordered by how often members reach for them: plan, follow, talk, then club admin. */
  readonly tabs: Array<{ id: TabId; label: string }> = [
    { id: 'sessions', label: 'CLUB_DETAIL.TAB_SESSIONS' },
    { id: 'chat', label: 'CLUB_DETAIL.TAB_CHAT' },
    { id: 'members', label: 'CLUB_DETAIL.TAB_MEMBERS' },
    { id: 'race-goals', label: 'CLUB_DETAIL.TAB_RACE_GOALS' },
    { id: 'tests', label: 'CLUB_DETAIL.TAB_TESTS' },
    { id: 'stats', label: 'CLUB_DETAIL.TAB_STATS' },
    // Feed and gazette are hidden until further notice: /clubs/:id/feed and /clubs/:id/gazette
    // fall back to sessions.
  ];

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
      this.applyTab(tab);
    });

    // Invite code (header) and join requests (badge on Members), for those allowed to use them.
    this.selectedClub$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((club) => {
      if (club && this.canManageInvites(club)) {
        this.clubService.loadInviteCodes(club.id);
      }
      if (club && this.canReviewRequests(club)) {
        this.clubService.loadPendingRequests(club.id);
      }
    });
  }

  loadClub(id: string): void {
    this.loadFailed.set(false);
    this.clubService.loadClubDetail(id);
    // selectedClub$ replays the null set while loading; the next value is the answer.
    this.selectedClub$
      .pipe(skip(1), take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((club) => this.loadFailed.set(!club && id === this.clubId()));
  }

  ngOnDestroy(): void {
    this.clubService.resetDetail();
    this.clubSessionService.resetDetail();
    this.clubFeedService.resetDetail();
    this.clubTestService.resetDetail();
  }

  selectTab(tab: TabId, activeTab: TabId | null): void {
    if (tab === activeTab) return;
    this.router.navigate(['/clubs', this.clubId(), tab]);
  }

  private parseTab(raw: string | undefined): TabId {
    const valid = this.tabs.map((t) => t.id) as readonly string[];
    return raw && valid.includes(raw) ? (raw as TabId) : 'sessions';
  }

  private applyTab(tab: TabId): void {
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
        complete: () => this.isJoiningClub$.next(false),
      });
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
        complete: () => this.isLeavingClub$.next(false),
      });
  }

  /** Roving focus for the tablist: arrows move between tabs, Home/End jump to the ends. */
  onTabKeydown(event: KeyboardEvent, activeTab: TabId | null): void {
    const ids = this.tabs.map((t) => t.id);
    const current = ids.indexOf(activeTab ?? 'sessions');
    let next = -1;
    if (event.key === 'ArrowRight') next = (current + 1) % ids.length;
    else if (event.key === 'ArrowLeft') next = (current - 1 + ids.length) % ids.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = ids.length - 1;
    if (next < 0) return;
    event.preventDefault();
    this.selectTab(ids[next], activeTab);
    document.getElementById('tab-btn-' + ids[next])?.focus();
  }

  onChatViewChange(view: 'list' | 'chat'): void {
    this.chatView.set(view);
  }

  openAiModalForSession(session: ClubTrainingSession): void {
    // groups$ replays its latest value synchronously, so take(1) reads the current groups.
    this.clubService.groups$
      .pipe(take(1))
      .subscribe((groups) => this.showAiModalForSession(session, groups));
  }

  private showAiModalForSession(session: ClubTrainingSession, groups: ClubGroup[]): void {
    this.aiContext.set({ clubId: this.clubId(), sessionId: session.id });
    const groupName = session.clubGroupId
      ? groups.find((g) => g.id === session.clubGroupId)?.name
      : undefined;
    this.aiSessionInfo.set({
      scheduledAt: session.scheduledAt
        ? new Date(session.scheduledAt).toLocaleString(uiLocale(), {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })
        : undefined,
      sport: session.sport,
      clubGroupName: groupName,
    });
    this.aiSessionDate = session.scheduledAt;
    this.aiExistingLinkedTrainings.set(getEffectiveLinkedTrainings(session));
    this.aiSessionGroupId.set(session.clubGroupId || undefined);
    this.showAiModal.set(true);
  }

  onAiCreated(_result: { success: boolean; content?: string }): void {
    this.closeAiModal();
    // Reload sessions for the week containing the session so the card reflects the new training
    const refDate = this.aiSessionDate ? new Date(this.aiSessionDate) : new Date();
    const monday = this.getMonday(refDate);
    const from = monday.toISOString();
    const to = new Date(monday.getTime() + 7 * 86400000).toISOString();
    this.clubSessionService.loadSessionsForRange(this.clubId(), from, to);
    this.aiSessionDate = undefined;
  }

  closeAiModal(): void {
    this.showAiModal.set(false);
    this.aiSessionInfo.set(null);
  }

  private getMonday(d: Date): Date {
    const date = new Date(d);
    const day = date.getDay();
    const diff = date.getDate() - day + (day === 0 ? -6 : 1);
    date.setDate(diff);
    date.setHours(0, 0, 0, 0);
    return date;
  }

  canReviewRequests(club: ClubDetail): boolean {
    return isClubAdmin(club.currentMemberRole);
  }

  canManageInvites(club: ClubDetail): boolean {
    return canManageClub(club?.currentMemberRole);
  }
}
