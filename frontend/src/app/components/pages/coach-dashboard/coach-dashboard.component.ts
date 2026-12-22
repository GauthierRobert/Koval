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
import { combineLatest, debounceTime, distinctUntilChanged, filter, map, take } from 'rxjs';
import { AuthService, User } from '../../../services/auth.service';
import { AthleteCompliance } from '../../../services/coach-planning.service';
import { ErrorToastService } from '../../../services/error-toast.service';
import { ConfirmDialogService } from '../../shared/confirm-dialog/confirm-dialog.service';
import { ChartPanelSkeletonComponent } from '../../shared/skeleton/chart-panel-skeleton/chart-panel-skeleton.component';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { IconComponent } from '../../shared/icon/icon.component';
import { AthleteFocusDirective } from './athlete-focus.directive';
import { KeepFocusDirective } from '../../shared/keep-focus/keep-focus.directive';
import { EmptyStateComponent } from '../../shared/empty-state/empty-state.component';
import { SegmentedComponent, SegmentedOption } from '../../shared/segmented/segmented.component';
import { RosterPaneComponent } from './roster-pane/roster-pane.component';
import { AthleteHeaderComponent } from './athlete-header/athlete-header.component';
import { AthleteTabsComponent } from './athlete-tabs/athlete-tabs.component';
import { CoachComplianceOverviewComponent } from './coach-compliance-overview/coach-compliance-overview.component';
import { WorkoutDialogsComponent } from './workout-dialogs/workout-dialogs.component';
import { CoachWorkoutActionsService } from './coach-workout-actions.service';
import { CoachRosterStore } from './coach-roster.store';
import { CoachAthleteDetailStore } from './coach-athlete-detail.store';
import { CoachNavigation } from './coach-navigation.service';
import { RosterDialogsComponent } from './roster-dialogs/roster-dialogs.component';

/**
 * Coach page. Desktop: the roster on the left, the open athlete (or the roster's
 * week when none is open) on the right. Phones: master/detail, the roster or the
 * week first, the athlete full screen. What is open is in the address (CoachNavigation), the data
 * in the two component-scoped stores; this class keeps them in step.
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
    AthleteFocusDirective,
    KeepFocusDirective,
    RosterPaneComponent,
    AthleteHeaderComponent,
    AthleteTabsComponent,
    CoachComplianceOverviewComponent,
    RosterDialogsComponent,
    WorkoutDialogsComponent,
  ],
  providers: [CoachNavigation, CoachRosterStore, CoachAthleteDetailStore],
  templateUrl: './coach-dashboard.component.html',
  styleUrl: './coach-dashboard.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachDashboardComponent implements OnInit {
  readonly roster = inject(CoachRosterStore);
  readonly detail = inject(CoachAthleteDetailStore);
  readonly nav = inject(CoachNavigation);
  private readonly authService = inject(AuthService);
  private readonly workoutActions = inject(CoachWorkoutActionsService);
  private readonly toasts = inject(ErrorToastService);
  private readonly translate = inject(TranslateService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly destroyRef = inject(DestroyRef);

  readonly emptyIds: ReadonlySet<string> = new Set();
  readonly emptyCompliance: ReadonlyMap<string, AthleteCompliance> = new Map();

  /** A link to one athlete, while the roster loads: their page is on its way, not the week's. */
  readonly openingAthlete$ = combineLatest([this.nav.athleteId$, this.roster.athletesPhase$]).pipe(
    map(([id, phase]) => (phase === 'loading' ? id : null)),
  );

  /** Phones without an open athlete: the roster's week (who needs attention) or the full list. */
  readonly mobileView = signal<'roster' | 'week'>('week');
  readonly mobileViews = [
    { value: 'week', label: 'COACH_COMPLIANCE.THIS_WEEK' },
    { value: 'roster', label: 'COACH_ROSTER.TITLE' },
  ] as const satisfies readonly SegmentedOption<'roster' | 'week'>[];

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
    this.syncSelectionWithUrl();
    this.syncSessionWithUrl();
  }

  /** The roster and what is shown next to it; also "Try again". */
  reloadRoster(): void {
    this.roster.loadAthletes();
    this.roster.loadGroups();
    this.roster.loadWeekCompliance();
  }

  /** `?athleteId=` drives the open athlete, once the roster is loaded. */
  private syncSelectionWithUrl(): void {
    const loaded$ = this.roster.athletesPhase$.pipe(filter((phase) => phase === 'ready'));
    combineLatest([this.nav.athleteId$, this.roster.athletes$, loaded$])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([athleteId, athletes]) => this.openFromUrl(athleteId, athletes));
  }

  /** `?session=` drives the open session of the open athlete. */
  private syncSessionWithUrl(): void {
    const athleteId$ = this.detail.selectedAthlete$.pipe(map((athlete) => athlete?.id));
    combineLatest([athleteId$, this.nav.sessionId$])
      .pipe(
        // One navigation changes both: the old session is not the new athlete's.
        debounceTime(0),
        distinctUntilChanged((a, b) => a[0] === b[0] && a[1] === b[1]),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(([athleteId, id]) => {
        if (athleteId && id) this.detail.openSession({ id }, () => this.nav.openSession(null));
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
    this.nav.closeAthlete();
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

  private athleteName(athleteId: string): string {
    const athlete = this.roster.findAthlete(athleteId);
    return athlete?.displayName || athlete?.alias || '';
  }
}
