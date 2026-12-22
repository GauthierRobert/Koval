import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { combineLatest, distinctUntilChanged, filter, map, Observable, take } from 'rxjs';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService, User } from '../../../services/auth.service';
import { TrainingService } from '../../../services/training.service';
import { AthleteCompliance } from '../../../services/coach-planning.service';
import { Training } from '../../../models/training.model';
import { IconComponent } from '../../shared/icon/icon.component';
import { TrainingActionModalComponent } from '../../shared/training-action-modal/training-action-modal.component';
import { InviteCodeModalComponent } from '../../shared/invite-code-modal/invite-code-modal.component';
import { ShareTrainingModalComponent } from '../../shared/share-training-modal/share-training-modal.component';
import { DirectMessageModalComponent } from '../../shared/direct-message-modal/direct-message-modal.component';
import { EmptyStateComponent } from '../../shared/empty-state/empty-state.component';
import { SegmentedComponent, SegmentedOption } from '../../shared/segmented/segmented.component';
import { RosterPaneComponent } from './roster-pane/roster-pane.component';
import { AthleteHeaderComponent } from './athlete-header/athlete-header.component';
import { AthleteTabsComponent } from './athlete-tabs/athlete-tabs.component';
import { CoachComplianceOverviewComponent } from './coach-compliance-overview/coach-compliance-overview.component';
import { CopyWeekModalComponent } from './copy-week-modal/copy-week-modal.component';
import { AssignGroupModalComponent } from './assign-group-modal/assign-group-modal.component';
import { CoachRosterStore } from './coach-roster.store';
import { CoachAthleteDetailStore } from './coach-athlete-detail.store';
import { CoachTab, toCoachTab } from './coach-dashboard-tabs';

/**
 * Coach page. Desktop: the roster on the left, the open athlete (or the roster's
 * week when none is open) on the right. Phones: master/detail, the roster or the
 * week first, the athlete full screen. The open athlete and tab live in the URL
 * (`?athleteId=&tab=`), so links, notifications and the back button all work.
 * Data lives in the two component-scoped stores; this class keeps routing and dialogs.
 */
@Component({
  selector: 'app-coach-dashboard',
  standalone: true,
  imports: [
    AsyncPipe,
    TranslatePipe,
    IconComponent,
    EmptyStateComponent,
    SegmentedComponent,
    TrainingActionModalComponent,
    InviteCodeModalComponent,
    ShareTrainingModalComponent,
    DirectMessageModalComponent,
    RosterPaneComponent,
    AthleteHeaderComponent,
    AthleteTabsComponent,
    CoachComplianceOverviewComponent,
    CopyWeekModalComponent,
    AssignGroupModalComponent,
  ],
  providers: [CoachRosterStore, CoachAthleteDetailStore],
  templateUrl: './coach-dashboard.component.html',
  styleUrl: './coach-dashboard.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachDashboardComponent implements OnInit {
  readonly roster = inject(CoachRosterStore);
  readonly detail = inject(CoachAthleteDetailStore);
  private readonly authService = inject(AuthService);
  private readonly trainingService = inject(TrainingService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly emptyIds: ReadonlySet<string> = new Set();
  readonly emptyCompliance: ReadonlyMap<string, AthleteCompliance> = new Map();

  readonly activeTab$: Observable<CoachTab> = this.route.queryParamMap.pipe(
    map((params) => toCoachTab(params.get('tab'))),
    distinctUntilChanged(),
  );

  /** Phones without an open athlete: the roster's week (who needs attention) or the full list. */
  readonly mobileView = signal<'roster' | 'week'>('week');
  readonly mobileViews = [
    { value: 'week', label: 'COACH_COMPLIANCE.THIS_WEEK' },
    { value: 'roster', label: 'COACH_ROSTER.TITLE' },
  ] as const satisfies readonly SegmentedOption<'roster' | 'week'>[];

  /** The athlete the message dialog writes to, or null when it is closed. */
  readonly messageTarget = signal<User | null>(null);

  bulkAssignAthletes: User[] = [];
  assignDate: string | undefined;
  isScheduleModalOpen = false;
  isInviteCodeModalOpen = false;
  isShareModalOpen = false;
  isCopyWeekOpen = false;
  isAssignGroupOpen = false;
  trainingToShare: Training | null = null;

  coachTrainings$: Observable<Training[]> = this.trainingService.trainings$;

  ngOnInit(): void {
    this.authService.user$
      .pipe(filter(Boolean), take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.roster.loadAthletes();
        this.roster.loadGroups();
        this.roster.loadClubRoles();
        this.roster.loadWeekCompliance();
      });
    this.trainingService.loadTrainings();
    this.syncSelectionWithUrl();
  }

  /** `?athleteId=` drives the open athlete, once the roster is loaded. */
  private syncSelectionWithUrl(): void {
    const athleteId$ = this.route.queryParamMap.pipe(
      map((params) => params.get('athleteId')),
      distinctUntilChanged(),
    );
    const loaded$ = this.roster.athletesLoading$.pipe(filter((loading) => !loading));
    combineLatest([athleteId$, loaded$, this.roster.athletes$])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([athleteId, , athletes]) => {
        if (!athleteId) {
          if (this.detail.selectedAthlete) this.detail.clear();
          return;
        }
        if (this.detail.selectedAthlete?.id === athleteId) return;
        const athlete = athletes.find((a) => a.id === athleteId);
        if (athlete) this.detail.select(athlete);
      });
  }

  selectAthlete(athlete: User): void {
    if (this.detail.selectedAthlete?.id === athlete.id) return;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { athleteId: athlete.id, tab: null },
      queryParamsHandling: 'merge',
    });
  }

  /** From the weekly overview: open the athlete the coach clicked. */
  selectAthleteById(athleteId: string): void {
    const athlete = this.roster.findAthlete(athleteId);
    if (athlete) this.selectAthlete(athlete);
  }

  messageAthleteById(athleteId: string): void {
    this.messageTarget.set(this.roster.findAthlete(athleteId) ?? null);
  }

  backToRoster(): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { athleteId: null, tab: null },
      queryParamsHandling: 'merge',
    });
  }

  setTab(tab: CoachTab): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: tab === 'performance' ? null : tab },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  removeGroup(athlete: User | null, tag: string): void {
    if (athlete) this.roster.removeGroup(athlete, tag);
  }

  viewAthletePmc(athleteId: string): void {
    this.router.navigate(['/pmc'], { queryParams: { athleteId } });
  }

  addAthlete(): void {
    this.isInviteCodeModalOpen = true;
  }

  onCodeGenerated(): void {
    this.roster.loadGroups();
  }

  openShareModal(): void {
    this.coachTrainings$.pipe(take(1)).subscribe((trainings) => {
      if (trainings.length > 0) {
        this.trainingToShare = trainings[0];
        this.isShareModalOpen = true;
      }
    });
  }

  assignWorkout(date?: string): void {
    if (!this.detail.selectedAthlete) return;
    this.bulkAssignAthletes = [];
    this.assignDate = date;
    this.isScheduleModalOpen = true;
  }

  bulkAssign(): void {
    const athletes = this.roster.multiSelectedAthletes();
    if (athletes.length === 0) return;
    this.bulkAssignAthletes = athletes;
    this.assignDate = undefined;
    this.isScheduleModalOpen = true;
  }

  onScheduled(): void {
    this.isScheduleModalOpen = false;
    if (this.bulkAssignAthletes.length > 0) {
      this.bulkAssignAthletes = [];
      this.roster.exitMultiSelect();
    }
    this.detail.reloadSchedule();
    this.roster.loadWeekCompliance();
  }

  /** Copies and group assignments may land in the displayed week: refresh it. */
  onBulkScheduled(): void {
    this.isAssignGroupOpen = false;
    this.detail.reloadSchedule();
    this.roster.loadWeekCompliance();
  }
}
