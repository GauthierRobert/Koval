import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  inject,
  OnDestroy,
  OnInit,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import {
  canManageClub,
  ClubDetail,
  ClubGroup,
  ClubInviteCode,
  ClubService,
  ClubTrainingSession,
  GroupLinkedTraining,
  getEffectiveLinkedTrainings,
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
import { BehaviorSubject, distinctUntilChanged, map, Observable, shareReplay, take } from 'rxjs';
import { uiLocale } from '../../../../utils/locale.util';

import { IconComponent } from '../../../shared/icon/icon.component';

type TabId =
  'feed' | 'sessions' | 'members' | 'stats' | 'leaderboard' | 'race-goals' | 'chat' | 'tests';

@Component({
  selector: 'app-club-detail-page',
  standalone: true,
  imports: [
    IconComponent,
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
  private cdr = inject(ChangeDetectorRef);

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
  chatView: 'list' | 'chat' = 'list';
  loadedTabs = new Set<TabId>();

  clubId = '';
  showAiModal = false;
  aiContext: ActionContext = {};
  aiSessionInfo: { scheduledAt?: string; sport?: string; clubGroupName?: string } | null = null;
  private aiSessionDate: string | undefined;
  aiExistingLinkedTrainings: GroupLinkedTraining[] = [];
  aiSessionGroupId?: string;
  private destroyRef = inject(DestroyRef);

  copiedClubCodeId: string | null = null;
  readonly isJoiningClub$ = new BehaviorSubject(false);
  readonly isLeavingClub$ = new BehaviorSubject(false);
  clubInviteCode$: Observable<ClubInviteCode | null> = this.clubService.inviteCodes$.pipe(
    map((codes) => codes.find((c) => c.active && !c.clubGroupId) ?? null),
  );

  /** Ordered by how often members reach for them: plan, follow, talk, then club admin. */
  readonly tabs: Array<{ id: TabId; label: string }> = [
    { id: 'sessions', label: 'CLUB_DETAIL.TAB_SESSIONS' },
    { id: 'feed', label: 'CLUB_DETAIL.TAB_FEED' },
    { id: 'chat', label: 'CLUB_DETAIL.TAB_CHAT' },
    { id: 'members', label: 'CLUB_DETAIL.TAB_MEMBERS' },
    { id: 'race-goals', label: 'CLUB_DETAIL.TAB_RACE_GOALS' },
    { id: 'tests', label: 'CLUB_DETAIL.TAB_TESTS' },
    { id: 'stats', label: 'CLUB_DETAIL.TAB_STATS' },
    // Gazette is hidden until further notice: /clubs/:id/gazette falls back to sessions.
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
        this.clubId = id;
        this.loadedTabs.clear();
        this.chatView = 'list';
        this.clubService.resetDetail();
        this.clubSessionService.resetDetail();
        this.clubFeedService.resetDetail();
        this.clubService.loadClubDetail(this.clubId);
      }
      this.applyTab(tab);
    });

    // Load invite codes early for header display (gated by role in template)
    this.selectedClub$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((club) => {
      if (club && this.canManageInvites(club)) {
        this.clubService.loadInviteCodes(club.id);
      }
    });
  }

  ngOnDestroy(): void {
    this.clubService.resetDetail();
    this.clubSessionService.resetDetail();
    this.clubFeedService.resetDetail();
    this.clubTestService.resetDetail();
  }

  selectTab(tab: TabId, activeTab: TabId | null): void {
    if (tab === activeTab) return;
    this.router.navigate(['/clubs', this.clubId, tab]);
  }

  private parseTab(raw: string | undefined): TabId {
    const valid = this.tabs.map((t) => t.id) as readonly string[];
    return raw && valid.includes(raw) ? (raw as TabId) : 'sessions';
  }

  private applyTab(tab: TabId): void {
    if (tab !== 'chat') this.chatView = 'list';
    if (this.loadedTabs.has(tab)) {
      this.cdr.markForCheck();
      return;
    }
    this.loadedTabs.add(tab);

    switch (tab) {
      case 'feed':
        break;
      case 'sessions':
        this.clubSessionService.loadRecurringTemplates(this.clubId);
        this.clubService.loadAllMembers(this.clubId);
        this.clubService.loadGroups(this.clubId);
        break;
      case 'members':
        this.clubService.loadMembers(this.clubId);
        this.clubService.loadGroups(this.clubId);
        break;
      case 'stats':
        this.clubFeedService.loadExtendedStats(this.clubId);
        break;
      case 'leaderboard':
        this.clubFeedService.loadLeaderboard(this.clubId);
        break;
      case 'race-goals':
        // The race-goals tab owns its own season-scoped load (see its ngOnInit).
        break;
      case 'chat':
        break;
      case 'tests':
        this.clubTestService.loadTests(this.clubId);
        this.clubTestService.loadPresets(this.clubId);
        break;
    }
    this.cdr.markForCheck();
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

  leave(club: ClubDetail): void {
    if (club.currentMemberRole === 'OWNER') return;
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
    this.chatView = view;
    this.cdr.markForCheck();
  }

  openAiModalForSession(session: ClubTrainingSession): void {
    // groups$ replays its latest value synchronously, so take(1) reads the current groups.
    this.clubService.groups$
      .pipe(take(1))
      .subscribe((groups) => this.showAiModalForSession(session, groups));
  }

  private showAiModalForSession(session: ClubTrainingSession, groups: ClubGroup[]): void {
    this.aiContext = { clubId: this.clubId, sessionId: session.id };
    const groupName = session.clubGroupId
      ? groups.find((g) => g.id === session.clubGroupId)?.name
      : undefined;
    this.aiSessionInfo = {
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
    };
    this.aiSessionDate = session.scheduledAt;
    this.aiExistingLinkedTrainings = getEffectiveLinkedTrainings(session);
    this.aiSessionGroupId = session.clubGroupId || undefined;
    this.showAiModal = true;
    this.cdr.markForCheck();
  }

  onAiCreated(_result: { success: boolean; content?: string }): void {
    this.showAiModal = false;
    this.aiSessionInfo = null;
    // Reload sessions for the week containing the session so the card reflects the new training
    const refDate = this.aiSessionDate ? new Date(this.aiSessionDate) : new Date();
    const monday = this.getMonday(refDate);
    const from = monday.toISOString();
    const to = new Date(monday.getTime() + 7 * 86400000).toISOString();
    this.clubSessionService.loadSessionsForRange(this.clubId, from, to);
    this.aiSessionDate = undefined;
    this.cdr.markForCheck();
  }

  private getMonday(d: Date): Date {
    const date = new Date(d);
    const day = date.getDay();
    const diff = date.getDate() - day + (day === 0 ? -6 : 1);
    date.setDate(diff);
    date.setHours(0, 0, 0, 0);
    return date;
  }

  canManageInvites(club: ClubDetail): boolean {
    return canManageClub(club?.currentMemberRole);
  }

  copyClubInviteLink(code: string, codeId: string): void {
    const link = `${window.location.origin}/clubs/join/${code}`;
    navigator.clipboard.writeText(link).then(() => {
      this.copiedClubCodeId = codeId;
      this.cdr.markForCheck();
      setTimeout(() => {
        this.copiedClubCodeId = null;
        this.cdr.markForCheck();
      }, 2000);
    });
  }
}
