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
import { ScheduledWorkout } from '../../../services/coach.service';
import { TrainingService } from '../../../services/training.service';
import { AthleteCompliance } from '../../../services/coach-planning.service';
import { Training } from '../../../models/training.model';
import { toDateKey } from '../../../utils/date.utils';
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
import { CoachWorkoutModalComponent } from './coach-workout-modal/coach-workout-modal.component';
import { CoachWorkoutActionsService } from './coach-workout-actions.service';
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
    CoachWorkoutModalComponent,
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
  private readonly workoutActions = inject(CoachWorkoutActionsService);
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

  /** The workout whose details are open, or null. */
  readonly openedWorkout = signal<ScheduledWorkout | null>(null);

  bulkAssignAthletes: User[] = [];
  assignDate: string | undefined;
  assignTrainingId: string | undefined;
  /** The workout the one being assigned stands in for. */
  private replacing: ScheduledWorkout | null = null;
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
    this.workoutActions.changed$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.detail.reloadSchedule();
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
    if (this.detail.selectedAthlete) this.openAssign([], date);
  }

  bulkAssign(): void {
    const athletes = this.roster.multiSelectedAthletes();
    if (athletes.length > 0) this.openAssign(athletes);
  }

  /** From the weekly overview: an athlete without a plan. */
  assignToAthlete(athleteId: string): void {
    const athlete = this.roster.findAthlete(athleteId);
    if (athlete) this.openAssign([athlete]);
  }

  /** Picks another workout for the same day; the old one goes once the new one is planned. */
  replaceWorkout(workout: ScheduledWorkout): void {
    this.assignInPlaceOf(workout);
    this.replacing = workout;
    // A missed workout is replaced by one that can still be done.
    const today = toDateKey(new Date());
    this.assignDate = workout.scheduledDate < today ? today : workout.scheduledDate;
  }

  /** Plans a skipped workout again; what the athlete said about the first one stays. */
  planAgain(workout: ScheduledWorkout): void {
    this.assignInPlaceOf(workout);
    this.assignTrainingId = workout.trainingId;
  }

  private assignInPlaceOf(workout: ScheduledWorkout): void {
    const athlete = this.roster.findAthlete(workout.athleteId);
    this.openedWorkout.set(null);
    if (athlete) this.openAssign([athlete]);
  }

  private openAssign(athletes: User[], date?: string): void {
    this.bulkAssignAthletes = athletes;
    this.assignDate = date;
    this.assignTrainingId = undefined;
    this.replacing = null;
    this.isScheduleModalOpen = true;
  }

  /** Dismissed without assigning anything: nothing is replaced. */
  closeSchedule(): void {
    this.isScheduleModalOpen = false;
    this.replacing = null;
  }

  onScheduled(): void {
    const replaced = this.replacing;
    this.closeSchedule();
    this.bulkAssignAthletes = [];
    this.roster.exitMultiSelect();
    if (replaced) {
      // Removing the old one failed: both are planned, which the reloaded week shows.
      this.workoutActions
        .finishReplace(replaced)
        .subscribe({ error: () => this.workoutActions.notifyChanged() });
    } else {
      this.workoutActions.notifyChanged();
    }
  }

  athleteName(athleteId: string): string {
    const athlete = this.roster.findAthlete(athleteId);
    return athlete?.displayName || athlete?.alias || '';
  }

  messageFromWorkout(workout: ScheduledWorkout): void {
    this.openedWorkout.set(null);
    this.messageAthleteById(workout.athleteId);
  }

  /** The recorded session of a completed workout, in the sessions tab of the open athlete. */
  openWorkoutSession(workout: ScheduledWorkout, sessionId: string): void {
    this.openedWorkout.set(null);
    this.detail.openSession({ id: sessionId });
    this.setTab('history');
  }

  /** Copies and group assignments may land in the displayed week: refresh it. */
  onBulkScheduled(): void {
    this.isAssignGroupOpen = false;
    this.workoutActions.notifyChanged();
  }
}
