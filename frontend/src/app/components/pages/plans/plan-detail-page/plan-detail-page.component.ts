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
import {
  catchError,
  combineLatest,
  distinctUntilChanged,
  finalize,
  map,
  merge,
  Observable,
  of,
  shareReplay,
  startWith,
  Subject,
  switchMap,
} from 'rxjs';
import { TrainingPlan } from '../../../../models/plan.model';
import { Training } from '../../../../models/training.model';
import { User } from '../../../../models/user.model';
import { AuthService } from '../../../../services/auth.service';
import { CalendarService } from '../../../../services/calendar.service';
import { CoachService, ScheduledWorkout } from '../../../../services/coach.service';
import { ErrorToastService } from '../../../../services/error-toast.service';
import { PlanService } from '../../../../services/plan.service';
import { ScheduledWorkoutActionsService } from '../../../../services/scheduled-workout-actions.service';
import { TrainingService } from '../../../../services/training.service';
import { LoadState, loadState } from '../../../../utils/load-state.util';
import { toDateKey } from '../../../../utils/date.utils';
import { ConfirmDialogService } from '../../../shared/confirm-dialog/confirm-dialog.service';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';
import { IconComponent } from '../../../shared/icon/icon.component';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { WorkoutDetailModalComponent } from '../../../shared/workout-detail-modal/workout-detail-modal.component';
import { PlanAnalyticsPanelComponent } from '../plan-analytics-panel/plan-analytics-panel.component';
import { PlanHeaderAction, PlanHeaderComponent } from '../plan-header/plan-header.component';
import { PlanMetaFormComponent } from '../plan-meta-form/plan-meta-form.component';
import { PlanOverviewComponent } from '../plan-overview/plan-overview.component';
import { PlanProgressComponent } from '../plan-progress/plan-progress.component';
import {
  PlanStart,
  PlanStartDialogComponent,
} from '../plan-start-dialog/plan-start-dialog.component';
import {
  nextWorkout,
  pausedWeek,
  planEnd,
  PlanTiming,
  planTiming,
  shownProgress,
} from '../plan-status';
import { PlanThisWeekComponent } from '../plan-this-week/plan-this-week.component';
import { nextStep, planTotals } from '../plan-view';
import { OpenedWorkout } from '../plan-week-row/plan-week-row.component';
import { PlanWeeksComponent } from '../plan-weeks/plan-weeks.component';

/** Only an active plan takes its workouts off the calendar when it is deleted (backend). */
const deleteBody = ({ status }: TrainingPlan): string =>
  status === 'ACTIVE' || status === 'DRAFT' ? `BODY_${status}` : 'BODY_STOPPED';

/** The athlete's calendar entries of a plan; `failed`: they are the last known ones, if any. */
interface PlanSchedule {
  planId: string;
  entries: ScheduledWorkout[];
  failed: boolean;
}

const NO_SCHEDULE: PlanSchedule = { planId: '', entries: [], failed: false };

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
  private calendar = inject(CalendarService);
  private workoutActions = inject(ScheduledWorkoutActionsService);
  private toast = inject(ErrorToastService);
  private translate = inject(TranslateService);
  private confirmDialog = inject(ConfirmDialogService);
  private destroyRef = inject(DestroyRef);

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

  /** The athlete's own calendar entries of this plan, in date order; again after every change. */
  private lastSchedule = NO_SCHEDULE;
  private readonly retrySchedule$ = new Subject<void>();
  readonly schedule$: Observable<PlanSchedule> = combineLatest([
    this.plan$.pipe(distinctUntilChanged()),
    merge(this.workoutActions.changed$, this.retrySchedule$).pipe(startWith(undefined)),
  ]).pipe(
    switchMap(([plan]) => (plan ? this.loadSchedule(plan) : of(NO_SCHEDULE))),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  /** A coach picks who gets the plan; kept so reopening the dialog does not fetch them again. */
  readonly retryAthletes$ = new Subject<void>();
  readonly athletes$: Observable<LoadState<User[]> | null> = this.authService.isCoach()
    ? loadState(() => this.coachService.getAthletes(), this.retryAthletes$).pipe(shareReplay(1))
    : of(null);
  readonly openedWorkout = signal<ScheduledWorkout | null>(null);
  readonly startDialogOpen = signal(false);
  readonly starting = signal(false);
  readonly startError = signal<unknown>(null);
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
    this.retrySchedule$.next();
    this.trainingService.loadAllTrainings({ refresh: true, silent: true });
  }

  private loadSchedule(plan: TrainingPlan): Observable<PlanSchedule> {
    if (plan.status === 'DRAFT' || !plan.startDate) return of(NO_SCHEDULE);
    // A resumed plan has a later start date: what was done before it is still part of the plan.
    const created = plan.createdAt?.slice(0, 10);
    const from = created && created < plan.startDate ? created : plan.startDate;
    return this.calendar.getMySchedule(from, planEnd(plan.startDate, plan.weeks.length)).pipe(
      map((all) => {
        const entries = all
          .filter((w) => w.planId === plan.id)
          .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));
        return (this.lastSchedule = { planId: plan.id, entries, failed: false });
      }),
      catchError(() => {
        const known = this.lastSchedule.planId === plan.id ? this.lastSchedule : NO_SCHEDULE;
        return of({ ...known, failed: true });
      }),
    );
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

  // ── Status changes ──────────────────────────────────────

  onHeaderAction(plan: TrainingPlan, action: PlanHeaderAction, schedule: ScheduledWorkout[]): void {
    if (action === 'edit') this.editingMeta = true;
    else if (action === 'activate') this.openStartDialog();
    else if (action === 'next') {
      this.openedWorkout.set(nextWorkout(schedule, toDateKey(new Date())));
    } else void this.confirmStatus(plan, action);
  }

  private openStartDialog(): void {
    this.startError.set(null);
    this.startDialogOpen.set(true);
  }

  /** The dialog keeps its choices until the plan is on the calendar. */
  activate(plan: TrainingPlan, start: PlanStart): void {
    if (this.starting()) return;
    this.starting.set(true);
    this.startError.set(null);
    this.planService
      .activatePlan(plan.id, start.startDate, start.athleteIds)
      .pipe(
        finalize(() => this.starting.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.startDialogOpen.set(false);
          this.planService.loadFigures(plan.id);
        },
        error: (error) => this.startError.set(error),
      });
  }

  async confirmStatus(plan: TrainingPlan, action: 'pause' | 'complete' | 'delete'): Promise<void> {
    const text = (part: string): string =>
      this.translate.instant(`PLANS.CONFIRM_${action.toUpperCase()}_${part}`, {
        title: plan.title,
      });
    const confirmed = await this.confirmDialog.ask({
      title: text('TITLE'),
      message: text(action === 'delete' ? deleteBody(plan) : 'BODY'),
      confirmLabel: text('BTN'),
      danger: action === 'delete',
    });
    if (!confirmed) return;
    switch (action) {
      case 'pause':
        return this.run(this.planService.pausePlan(plan.id), () =>
          this.planService.loadFigures(plan.id),
        );
      case 'complete':
        return this.run(this.planService.completePlan(plan.id), () =>
          this.planService.loadFigures(plan.id),
        );
      case 'delete':
        return this.run(this.planService.deletePlan(plan.id), () =>
          this.router.navigate(['/plans']),
        );
    }
  }

  /** HTTP failures are toasted by the error interceptor; there is nothing to roll back here. */
  private run(request: Observable<unknown>, done: () => void): void {
    request
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: done, error: () => undefined });
  }
}
