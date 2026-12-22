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
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  combineLatest,
  debounceTime,
  distinctUntilChanged,
  filter,
  map,
  Observable,
  take,
} from 'rxjs';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService, User } from '../../../services/auth.service';
import { TrainingService } from '../../../services/training.service';
import { AthleteCompliance } from '../../../services/coach-planning.service';
import { Training } from '../../../models/training.model';
import { ErrorToastService } from '../../../services/error-toast.service';
import { ConfirmDialogService } from '../../shared/confirm-dialog/confirm-dialog.service';
import { ChartPanelSkeletonComponent } from '../../shared/skeleton/chart-panel-skeleton/chart-panel-skeleton.component';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { IconComponent } from '../../shared/icon/icon.component';
import { InviteCodeModalComponent } from '../../shared/invite-code-modal/invite-code-modal.component';
import { ShareTrainingModalComponent } from '../../shared/share-training-modal/share-training-modal.component';
import { AthleteFocusDirective } from './athlete-focus.directive';
import { KeepFocusDirective } from '../../shared/keep-focus/keep-focus.directive';
import { DirectMessageModalComponent } from '../../shared/direct-message-modal/direct-message-modal.component';
import { EmptyStateComponent } from '../../shared/empty-state/empty-state.component';
import { SegmentedComponent, SegmentedOption } from '../../shared/segmented/segmented.component';
import { RosterPaneComponent } from './roster-pane/roster-pane.component';
import { AthleteHeaderComponent } from './athlete-header/athlete-header.component';
import { AthleteTabsComponent } from './athlete-tabs/athlete-tabs.component';
import { CoachComplianceOverviewComponent } from './coach-compliance-overview/coach-compliance-overview.component';
import { CopyWeekModalComponent } from './copy-week-modal/copy-week-modal.component';
import { AssignGroupModalComponent } from './assign-group-modal/assign-group-modal.component';
import { WorkoutDialogsComponent } from './workout-dialogs/workout-dialogs.component';
import { CoachWorkoutActionsService } from './coach-workout-actions.service';
import { CoachRosterStore } from './coach-roster.store';
import { CoachAthleteDetailStore } from './coach-athlete-detail.store';
import { CoachTab, toCoachTab } from './coach-dashboard-tabs';

/**
 * Coach page. Desktop: the roster on the left, the open athlete (or the roster's
 * week when none is open) on the right. Phones: master/detail, the roster or the
 * week first, the athlete full screen. The open athlete and tab live in the URL
 * (`?athleteId=&tab=&session=`), so links, notifications and the back button all work.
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
    LoadErrorComponent,
    ChartPanelSkeletonComponent,
    SegmentedComponent,
    InviteCodeModalComponent,
    ShareTrainingModalComponent,
    DirectMessageModalComponent,
    AthleteFocusDirective,
    KeepFocusDirective,
    RosterPaneComponent,
    AthleteHeaderComponent,
    AthleteTabsComponent,
    CoachComplianceOverviewComponent,
    CopyWeekModalComponent,
    WorkoutDialogsComponent,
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
  private readonly toasts = inject(ErrorToastService);
  private readonly translate = inject(TranslateService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly destroyRef = inject(DestroyRef);

  readonly emptyIds: ReadonlySet<string> = new Set();
  readonly emptyCompliance: ReadonlyMap<string, AthleteCompliance> = new Map();

  readonly activeTab$: Observable<CoachTab> = this.route.queryParamMap.pipe(
    map((params) => toCoachTab(params.get('tab'))),
    distinctUntilChanged(),
  );

  /** A link to one athlete, while the roster loads: their page is on its way, not the week's. */
  readonly openingAthlete$ = combineLatest([
    this.route.queryParamMap,
    this.roster.athletesPhase$,
  ]).pipe(map(([params, phase]) => phase === 'loading' && params.has('athleteId')));

  /** Phones without an open athlete: the roster's week (who needs attention) or the full list. */
  readonly mobileView = signal<'roster' | 'week'>('week');
  readonly mobileViews = [
    { value: 'week', label: 'COACH_COMPLIANCE.THIS_WEEK' },
    { value: 'roster', label: 'COACH_ROSTER.TITLE' },
  ] as const satisfies readonly SegmentedOption<'roster' | 'week'>[];

  /** The athlete the message dialog writes to, or null when it is closed. */
  readonly messageTarget = signal<User | null>(null);

  isInviteCodeModalOpen = false;
  isShareModalOpen = false;
  isCopyWeekOpen = false;
  isAssignGroupOpen = false;
  readonly coachTrainings$: Observable<Training[]> = this.trainingService.trainings$;
  readonly trainingsPhase$ = this.trainingService.trainingsPhase$;

  ngOnInit(): void {
    this.authService.user$
      .pipe(filter(Boolean), take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.reloadRoster();
        this.roster.loadClubRoles();
      });
    this.workoutActions.changed$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.detail.reloadSchedule();
      this.roster.loadWeekCompliance();
    });
    this.loadTrainings();
    this.syncSelectionWithUrl();
    this.syncSessionWithUrl();
  }

  /** The roster and what is shown next to it; also "Try again". */
  reloadRoster(): void {
    this.roster.loadAthletes();
    this.roster.loadGroups();
    this.roster.loadWeekCompliance();
  }

  loadTrainings(): void {
    this.trainingService.loadTrainings();
  }

  /** `?athleteId=` drives the open athlete, once the roster is loaded. */
  private syncSelectionWithUrl(): void {
    const athleteId$ = this.route.queryParamMap.pipe(
      map((params) => params.get('athleteId')),
      distinctUntilChanged(),
    );
    const loaded$ = this.roster.athletesPhase$.pipe(filter((phase) => phase === 'ready'));
    combineLatest([athleteId$, this.roster.athletes$, loaded$])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([athleteId, athletes]) => this.openFromUrl(athleteId, athletes));
  }

  /** `?session=` drives the open session of the open athlete. */
  private syncSessionWithUrl(): void {
    const athleteId$ = this.detail.selectedAthlete$.pipe(map((athlete) => athlete?.id));
    const sessionId$ = this.route.queryParamMap.pipe(map((params) => params.get('session')));
    combineLatest([athleteId$, sessionId$])
      .pipe(
        // One navigation changes both: the old session is not the new athlete's.
        debounceTime(0),
        distinctUntilChanged((a, b) => a[0] === b[0] && a[1] === b[1]),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(([athleteId, id]) => {
        if (athleteId && id) this.detail.openSession({ id }, () => this.showSession(null));
        else this.detail.closeSession();
      });
  }

  private openFromUrl(athleteId: string | null, athletes: User[]): void {
    const open = this.detail.selectedAthlete;
    if (!athleteId) {
      if (open) this.detail.clear();
      return;
    }
    const athlete = athletes.find((a) => a.id === athleteId);
    if (athlete) {
      if (open?.id === athleteId) this.detail.refresh(athlete);
      else this.detail.select(athlete);
      return;
    }
    // Just taken out of their last group, or a link to somebody who is not coached (any more).
    if (open?.id !== athleteId) {
      this.toasts.show(this.translate.instant('COACH_PAGE.ATHLETE_NOT_FOUND'));
    }
    this.backToRoster();
  }

  selectAthlete(athlete: User): void {
    if (this.detail.selectedAthlete?.id === athlete.id) return;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { athleteId: athlete.id, tab: null, session: null },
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
      queryParams: { athleteId: null, tab: null, session: null },
      queryParamsHandling: 'merge',
    });
  }

  setTab(tab: CoachTab): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: tab === 'performance' ? null : tab, session: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Asks first: leaving the last group can take the athlete off the roster. */
  async removeGroup(athlete: User, group: string): Promise<void> {
    const name = this.athleteName(athlete.id);
    const last = (athlete.groups?.length ?? 0) <= 1 && !athlete.clubs?.length;
    const confirmed = await this.confirmDialog.ask({
      title: this.translate.instant('COACH_PAGE.REMOVE_GROUP_TITLE', { name, group }),
      message: this.translate.instant(
        last ? 'COACH_PAGE.REMOVE_GROUP_LAST' : 'COACH_PAGE.REMOVE_GROUP_MESSAGE',
        { name },
      ),
      confirmLabel: this.translate.instant('COACH_PAGE.REMOVE_GROUP', { group }),
      danger: true,
    });
    if (!confirmed) return;
    this.roster.removeGroup(athlete, group).subscribe({
      next: () =>
        this.toasts.show(
          this.translate.instant('COACH_PAGE.REMOVE_GROUP_DONE', { name, group }),
          'success',
          3000,
        ),
      // Nothing changed; the error interceptor says why.
      error: () => undefined,
    });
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

  private athleteName(athleteId: string): string {
    const athlete = this.roster.findAthlete(athleteId);
    return athlete?.displayName || athlete?.alias || '';
  }

  /** A recorded session, in the sessions tab of the open athlete; null goes back to the list. */
  showSession(sessionId: string | null): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: 'history', session: sessionId },
      queryParamsHandling: 'merge',
      // Opening it is a step the back button undoes; closing it is not.
      replaceUrl: !sessionId,
    });
  }

  /** Copies may land in the displayed week: refresh it. The dialog stays open, with its result. */
  onWeekCopied(): void {
    this.workoutActions.notifyChanged();
  }

  onGroupAssigned(): void {
    this.isAssignGroupOpen = false;
    this.workoutActions.notifyChanged();
  }
}
