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
  combineLatest,
  distinctUntilChanged,
  map,
  Observable,
  of,
  shareReplay,
  startWith,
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
import { toDateKey } from '../../../../utils/date.utils';
import { ConfirmDialogService } from '../../../shared/confirm-dialog/confirm-dialog.service';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';
import { IconComponent } from '../../../shared/icon/icon.component';
import { WorkoutDetailModalComponent } from '../../../shared/workout-detail-modal/workout-detail-modal.component';
import { PlanAnalyticsPanelComponent } from '../plan-analytics-panel/plan-analytics-panel.component';
import { PlanHeaderAction, PlanHeaderComponent } from '../plan-header/plan-header.component';
import { PlanMeta, PlanMetaFormComponent } from '../plan-meta-form/plan-meta-form.component';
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
  /** Only this plan's figures: the service still holds the previous plan's while they load. */
  readonly progress$ = combineLatest([this.plan$, this.planService.progress$]).pipe(
    map(([plan, progress]) => (progress?.planId === plan?.id ? progress : null)),
  );
  readonly analytics$ = combineLatest([this.plan$, this.planService.analytics$]).pipe(
    map(([plan, analytics]) => (analytics?.planId === plan?.id ? analytics : null)),
  );
  readonly trainings$ = this.trainingService.trainings$;
  readonly trainingMap$ = this.trainings$.pipe(
    map((trainings) => new Map<string, Training>(trainings.map((t) => [t.id, t]))),
  );

  /** The athlete's own calendar entries of this plan, in date order; again after every change. */
  readonly schedule$: Observable<ScheduledWorkout[]> = combineLatest([
    this.plan$.pipe(distinctUntilChanged()),
    this.workoutActions.changed$.pipe(startWith(undefined)),
  ]).pipe(
    switchMap(([plan]) => (plan ? this.loadSchedule(plan) : of([]))),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  athletes$: Observable<User[]> = of([]);
  readonly openedWorkout = signal<ScheduledWorkout | null>(null);
  readonly startDialogOpen = signal(false);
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
      this.loadFigures(id);
      this.workoutActions.changed$
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => this.loadFigures(id));
    }
    this.trainingService.loadAllTrainings({ refresh: true });
    if (this.authService.isCoach()) {
      // Cached so reopening the activation dialog doesn't refetch the roster.
      this.athletes$ = this.coachService.getAthletes().pipe(shareReplay(1));
    }
  }

  private loadFigures(planId: string): void {
    this.planService.loadProgress(planId);
    this.planService.loadAnalytics(planId);
  }

  private loadSchedule(plan: TrainingPlan): Observable<ScheduledWorkout[]> {
    if (plan.status === 'DRAFT' || !plan.startDate) return of([]);
    // A resumed plan has a later start date: what was done before it is still part of the plan.
    const created = plan.createdAt?.slice(0, 10);
    const from = created && created < plan.startDate ? created : plan.startDate;
    return this.calendar
      .getMySchedule(from, planEnd(plan.startDate, plan.weeks.length))
      .pipe(
        map((all) =>
          all
            .filter((w) => w.planId === plan.id)
            .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate)),
        ),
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
   * the user is told the change was reverted (the HTTP error itself is toasted by the interceptor).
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

  saveMeta(plan: TrainingPlan, meta: PlanMeta): void {
    this.editingMeta = false;
    this.save(plan, { ...plan, ...meta });
  }

  // ── Status changes ──────────────────────────────────────

  onHeaderAction(plan: TrainingPlan, action: PlanHeaderAction, schedule: ScheduledWorkout[]): void {
    if (action === 'edit') this.editingMeta = true;
    else if (action === 'activate') this.startDialogOpen.set(true);
    else if (action === 'next') {
      this.openedWorkout.set(nextWorkout(schedule, toDateKey(new Date())));
    } else void this.confirmStatus(plan, action);
  }

  activate(plan: TrainingPlan, start: PlanStart): void {
    this.startDialogOpen.set(false);
    this.run(this.planService.activatePlan(plan.id, start.startDate, start.athleteIds), () =>
      this.loadFigures(plan.id),
    );
  }

  async confirmStatus(plan: TrainingPlan, action: 'pause' | 'complete' | 'delete'): Promise<void> {
    const text = (part: string): string =>
      this.translate.instant(`PLANS.CONFIRM_${action.toUpperCase()}_${part}`);
    const confirmed = await this.confirmDialog.ask({
      title: text('TITLE'),
      message: text('BODY'),
      confirmLabel: text('BTN'),
      danger: action === 'delete',
    });
    if (!confirmed) return;
    switch (action) {
      case 'pause':
        return this.run(this.planService.pausePlan(plan.id), () => this.loadFigures(plan.id));
      case 'complete':
        return this.run(this.planService.completePlan(plan.id), () => this.loadFigures(plan.id));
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
