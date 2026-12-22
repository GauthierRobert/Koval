import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  OnInit,
  signal,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { combineLatest, map, Observable, of, shareReplay, Subject } from 'rxjs';
import { TrainingPlan } from '../../../../models/plan.model';
import { Training } from '../../../../models/training.model';
import { User } from '../../../../models/user.model';
import { AuthService } from '../../../../services/auth.service';
import { CoachService, ScheduledWorkout } from '../../../../services/coach.service';
import { ErrorToastService } from '../../../../services/error-toast.service';
import { PlanService } from '../../../../services/plan.service';
import { ScheduledWorkoutActionsService } from '../../../../services/scheduled-workout-actions.service';
import { TrainingService } from '../../../../services/training.service';
import { LoadState, loadState } from '../../../../utils/load-state.util';
import { toDateKey } from '../../../../utils/date.utils';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';
import { IconComponent } from '../../../shared/icon/icon.component';
import { KeepFocusDirective } from '../../../shared/keep-focus/keep-focus.directive';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { WorkoutDetailModalComponent } from '../../../shared/workout-detail-modal/workout-detail-modal.component';
import { PlanAnalyticsPanelComponent } from '../plan-analytics-panel/plan-analytics-panel.component';
import { PlanHeaderAction, PlanHeaderComponent } from '../plan-header/plan-header.component';
import { PlanMetaFormComponent } from '../plan-meta-form/plan-meta-form.component';
import { PlanOverviewComponent } from '../plan-overview/plan-overview.component';
import { PlanProgressComponent } from '../plan-progress/plan-progress.component';
import { PlanStartDialogComponent } from '../plan-start-dialog/plan-start-dialog.component';
import { nextWorkout, pausedWeek, PlanTiming, planTiming, shownProgress } from '../plan-status';
import { PlanThisWeekComponent } from '../plan-this-week/plan-this-week.component';
import { nextStep, planTotals } from '../plan-view';
import { OpenedWorkout } from '../plan-week-row/plan-week-row.component';
import { PlanWeeksComponent } from '../plan-weeks/plan-weeks.component';
import { PlanLifecycleStore } from './plan-lifecycle.store';
import { PlanScheduleStore } from './plan-schedule.store';

/**
 * A training plan: where the athlete stands and what comes next, then its content. The weeks are
 * edited in `<app-plan-weeks>`; an edit shows at once and a failed save restores the previous plan.
 */
@Component({
  selector: 'app-plan-detail-page',
  standalone: true,
  imports: [
    AsyncPipe,
    RouterLink,
    TranslatePipe,
    EmptyStateComponent,
    IconComponent,
    KeepFocusDirective,
    LoadErrorComponent,
    PlanAnalyticsPanelComponent,
    PlanHeaderComponent,
    PlanMetaFormComponent,
    PlanOverviewComponent,
    PlanProgressComponent,
    PlanStartDialogComponent,
    PlanThisWeekComponent,
    PlanWeeksComponent,
    WorkoutDetailModalComponent,
  ],
  providers: [PlanLifecycleStore, PlanScheduleStore],
  templateUrl: './plan-detail-page.component.html',
  styleUrl: './plan-detail-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanDetailPageComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private planService = inject(PlanService);
  private trainingService = inject(TrainingService);
  private authService = inject(AuthService);
  private coachService = inject(CoachService);
  private workoutActions = inject(ScheduledWorkoutActionsService);
  private toast = inject(ErrorToastService);
  private translate = inject(TranslateService);
  private destroyRef = inject(DestroyRef);
  private scheduleStore = inject(PlanScheduleStore);
  readonly lifecycle = inject(PlanLifecycleStore);

  @ViewChild(PlanWeeksComponent) weeks?: PlanWeeksComponent;

  readonly plan$ = this.planService.selectedPlan$;
  readonly planLoading$ = this.planService.selectedPlanLoading$;
  readonly planError$ = this.planService.selectedPlanError$;
  /** Only this plan's figures: the service still holds the previous plan's while they load. */
  readonly progress$ = combineLatest([this.plan$, this.planService.progress$]).pipe(
    map(([plan, progress]) => (progress?.planId === plan?.id ? progress : null)),
  );
  readonly analytics$ = combineLatest([this.plan$, this.planService.analytics$]).pipe(
    map(([plan, analytics]) => (analytics?.planId === plan?.id ? analytics : null)),
  );
  readonly figuresFailed$ = this.planService.figuresFailed$;
  readonly trainings$ = this.trainingService.trainings$;
  /** Without the library a plan has no workout names, times or load to show. */
  readonly library$ = this.trainingService.trainingsPhase$;
  readonly trainingMap$ = this.trainings$.pipe(
    map((trainings) => new Map<string, Training>(trainings.map((t) => [t.id, t]))),
  );

  readonly schedule$ = this.scheduleStore.schedule$;

  /** A coach picks who gets the plan; kept so reopening the dialog does not fetch them again. */
  readonly retryAthletes$ = new Subject<void>();
  readonly athletes$: Observable<LoadState<User[]> | null> = this.authService.isCoach()
    ? loadState(() => this.coachService.getAthletes(), this.retryAthletes$).pipe(shareReplay(1))
    : of(null);
  readonly openedWorkout = signal<ScheduledWorkout | null>(null);
  editingMeta = false;

  // Pure helpers used by the template.
  readonly planTotals = planTotals;
  readonly nextStep = nextStep;
  readonly pausedWeek = pausedWeek;
  readonly shownProgress = shownProgress;

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.planService.loadPlan(id);
      this.planService.loadFigures(id);
      this.workoutActions.changed$
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => this.planService.loadFigures(id));
    }
    this.trainingService.loadAllTrainings({ refresh: true, silent: true });
  }

  /** "Try again" after the plan itself did not load. */
  retryPlan(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) return;
    this.planService.loadPlan(id);
    this.planService.loadFigures(id);
    this.trainingService.loadAllTrainings({ refresh: true, silent: true });
  }

  /** "Try again" on a plan shown without some of its parts: asks for all of them. */
  retryParts(plan: TrainingPlan): void {
    this.planService.loadFigures(plan.id);
    this.scheduleStore.retry();
    this.trainingService.loadAllTrainings({ refresh: true, silent: true });
  }

  /** A plan followed by an athlete is changed, paused and deleted by the person who wrote it. */
  isOwner(plan: TrainingPlan): boolean {
    return plan.createdBy === this.authService.currentUser?.id;
  }

  isEditable(plan: TrainingPlan): boolean {
    return (
      this.isOwner(plan) &&
      (plan.status === 'DRAFT' || plan.status === 'PAUSED' || plan.status === 'ACTIVE')
    );
  }

  timingOf(plan: TrainingPlan): PlanTiming | null {
    return planTiming(plan, toDateKey(new Date()));
  }

  nextKind(schedule: ScheduledWorkout[]): 'today' | 'later' | null {
    const today = toDateKey(new Date());
    const next = nextWorkout(schedule, today);
    if (!next) return null;
    return next.scheduledDate === today ? 'today' : 'later';
  }

  /** A workout on the calendar opens with its actions (start, done, move); others in the library. */
  openWorkout(opened: OpenedWorkout): void {
    if (opened.scheduled) this.openedWorkout.set(opened.scheduled);
    else void this.router.navigate(['/trainings', opened.trainingId]);
  }

  // ── Saving ──────────────────────────────────────────────

  /**
   * Show the edited plan right away and save it. On failure the previous plan is restored and
   * the user is told so.
   */
  save(previous: TrainingPlan, next: TrainingPlan): void {
    this.planService.restoreSelectedPlan(next);
    this.planService
      .updatePlan(next.id, next)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        error: () => {
          this.planService.restoreSelectedPlan(previous);
          this.toast.show(this.translate.instant('PLANS.SAVE_FAILED_REVERTED'), 'warning');
        },
      });
  }

  onHeaderAction(plan: TrainingPlan, action: PlanHeaderAction, schedule: ScheduledWorkout[]): void {
    if (action === 'edit') this.editingMeta = true;
    else if (action === 'activate') this.lifecycle.openStartDialog();
    else if (action === 'next') {
      this.openedWorkout.set(nextWorkout(schedule, toDateKey(new Date())));
    } else void this.lifecycle.confirm(plan, action);
  }
}
