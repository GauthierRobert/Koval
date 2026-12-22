import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit } from '@angular/core';
import { DragDropModule } from '@angular/cdk/drag-drop';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { combineLatest, map, Observable, of, shareReplay } from 'rxjs';
import { PlanService } from '../../../../services/plan.service';
import { TrainingService } from '../../../../services/training.service';
import { AuthService } from '../../../../services/auth.service';
import { CoachService } from '../../../../services/coach.service';
import { ErrorToastService } from '../../../../services/error-toast.service';
import { User } from '../../../../models/user.model';
import { DayOfWeek, PlanWeek, TrainingPlan } from '../../../../models/plan.model';
import { Training } from '../../../../models/training.model';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { ConfirmDialogService } from '../../../shared/confirm-dialog/confirm-dialog.service';
import { WorkoutPickerModalComponent } from '../workout-picker-modal/workout-picker-modal.component';
import { PlanHeaderAction, PlanHeaderComponent } from '../plan-header/plan-header.component';
import { PlanOverviewComponent, PlanTotals } from '../plan-overview/plan-overview.component';
import { dateOfKey, PlanTiming, planTiming } from '../plan-status';
import { uiLocale } from '../../../../utils/locale.util';
import { PlanAnalyticsPanelComponent } from '../plan-analytics-panel/plan-analytics-panel.component';
import {
  PlanWeekRowComponent,
  WeekAction,
  WorkoutDrop,
} from '../plan-week-row/plan-week-row.component';
import {
  addWeek,
  addWorkout,
  clearWeek,
  copyWeekToFollowing,
  duplicateWeek,
  moveWorkout,
  removeWeek,
  removeWorkout,
  replaceWorkout,
  setDayNotes,
  updateWeekMeta,
  weekTotals,
  WorkoutSlot,
} from '../plan-editing';
import { toDateKey } from '../../../../utils/date.utils';

import { IconComponent } from '../../../shared/icon/icon.component';

type ConfirmAction = 'delete' | 'activate' | 'pause' | 'complete';

/**
 * Plan editor. Every structural edit (workouts, weeks, labels) is a pure function from
 * `plan-editing.ts`, applied optimistically and saved; a failed save restores the previous plan.
 */
@Component({
  selector: 'app-plan-detail-page',
  standalone: true,
  imports: [
    IconComponent,
    CommonModule,
    DragDropModule,
    FormsModule,
    RouterLink,
    TranslatePipe,
    EmptyStateComponent,
    PlanHeaderComponent,
    PlanOverviewComponent,
    WorkoutPickerModalComponent,
    PlanWeekRowComponent,
    PlanAnalyticsPanelComponent,
    ModalShellComponent,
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
  private toast = inject(ErrorToastService);
  private translate = inject(TranslateService);
  private confirmDialog = inject(ConfirmDialogService);
  private destroyRef = inject(DestroyRef);

  plan$ = this.planService.selectedPlan$;
  planLoading$ = this.planService.selectedPlanLoading$;
  /** Only this plan's figures: the service still holds the previous plan's while they load. */
  progress$ = combineLatest([this.plan$, this.planService.progress$]).pipe(
    map(([plan, progress]) => (progress?.planId === plan?.id ? progress : null)),
  );
  analytics$ = combineLatest([this.plan$, this.planService.analytics$]).pipe(
    map(([plan, analytics]) => (analytics?.planId === plan?.id ? analytics : null)),
  );
  trainings$ = this.trainingService.trainings$;

  trainingMap$ = this.trainings$.pipe(
    map((trainings) => new Map<string, Training>(trainings.map((t) => [t.id, t]))),
  );

  // Workout picker state
  pickerOpen = false;
  pickerWeekNumber = 1;
  pickerDayOfWeek: DayOfWeek = 'MONDAY';
  pickerCurrentTrainingId?: string;
  pickerCurrentNotes?: string;
  /** Index of the workout being replaced; null = adding a workout to the day. */
  pickerEditIndex: number | null = null;

  // Metadata editing
  editingMeta = false;
  editTitle = '';
  editDescription = '';

  // Confirmation / activation dialogs
  confirmAction: ConfirmAction | null = null;
  activationStartDate = '';
  isCoach = false;
  athletes$: Observable<User[]> = of([]);
  selectedAthleteIds: string[] = [];

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.planService.loadPlan(id);
      this.planService.loadProgress(id);
      this.planService.loadAnalytics(id);
    }
    this.trainingService.loadAllTrainings({ refresh: true });
    this.isCoach = this.authService.isCoach();
    if (this.isCoach) {
      // Cached so reopening the activation dialog doesn't refetch the roster.
      this.athletes$ = this.coachService.getAthletes().pipe(shareReplay(1));
    }
  }

  isEditable(plan: TrainingPlan): boolean {
    return plan.status === 'DRAFT' || plan.status === 'PAUSED' || plan.status === 'ACTIVE';
  }

  // ── Saving ──────────────────────────────────────────────

  /**
   * Show the edited plan right away and save it. On failure the previous plan is restored and
   * the user is told the change was reverted (the HTTP error itself is toasted by the interceptor).
   */
  private apply(previous: TrainingPlan, next: TrainingPlan): void {
    if (next === previous) return;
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

  // ── Week & workout edits ────────────────────────────────

  onWeekAction(plan: TrainingPlan, week: PlanWeek, action: WeekAction): void {
    switch (action) {
      case 'duplicate':
        this.apply(plan, duplicateWeek(plan, week.weekNumber));
        break;
      case 'copyToFollowing':
        this.apply(plan, copyWeekToFollowing(plan, week.weekNumber));
        break;
      case 'clear':
        this.apply(plan, clearWeek(plan, week.weekNumber));
        break;
      case 'remove':
        void this.confirmRemoveWeek(plan, week);
        break;
    }
  }

  /** Removing a week that still holds workouts asks first. */
  private async confirmRemoveWeek(plan: TrainingPlan, week: PlanWeek): Promise<void> {
    if (weekTotals(week, new Map()).workouts > 0) {
      const confirmed = await this.confirmDialog.ask({
        message: this.translate.instant('PLANS.CONFIRM_REMOVE_WEEK', { n: week.weekNumber }),
        danger: true,
      });
      if (!confirmed) return;
    }
    this.apply(plan, removeWeek(plan, week.weekNumber));
  }

  onWeekMeta(
    plan: TrainingPlan,
    week: PlanWeek,
    meta: { label?: string; targetTss?: number },
  ): void {
    this.apply(plan, updateWeekMeta(plan, week.weekNumber, meta.label, meta.targetTss));
  }

  addWeek(plan: TrainingPlan): void {
    this.apply(plan, addWeek(plan));
  }

  onWorkoutMoved(plan: TrainingPlan, drop: WorkoutDrop): void {
    this.apply(plan, moveWorkout(plan, drop.from, drop.to));
  }

  onWorkoutRemoved(plan: TrainingPlan, slot: WorkoutSlot): void {
    this.apply(plan, removeWorkout(plan, slot));
  }

  // ── Workout picker ──────────────────────────────────────

  /** Open the picker to add a workout to a day (triathletes often have 2+ per day). */
  openWorkoutPickerForAdd(plan: TrainingPlan, week: PlanWeek, day: DayOfWeek): void {
    if (!this.isEditable(plan)) return;
    this.pickerWeekNumber = week.weekNumber;
    this.pickerDayOfWeek = day;
    this.pickerCurrentTrainingId = undefined;
    this.pickerCurrentNotes = week.days.find((d) => d.dayOfWeek === day)?.notes;
    this.pickerEditIndex = null;
    this.pickerOpen = true;
  }

  /** Open the picker to replace (or remove) one specific workout of a day. */
  openWorkoutPickerForEdit(plan: TrainingPlan, week: PlanWeek, slot: WorkoutSlot): void {
    if (!this.isEditable(plan)) return;
    const planDay = week.days.find((d) => d.dayOfWeek === slot.day);
    if (!planDay) return;
    this.pickerWeekNumber = week.weekNumber;
    this.pickerDayOfWeek = slot.day;
    this.pickerCurrentTrainingId = planDay.trainingIds[slot.index];
    this.pickerCurrentNotes = planDay.notes;
    this.pickerEditIndex = slot.index;
    this.pickerOpen = true;
  }

  onPickerConfirmed(
    plan: TrainingPlan,
    result: { trainingId: string; notes: string } | null,
  ): void {
    this.pickerOpen = false;
    const slot: WorkoutSlot = {
      weekNumber: this.pickerWeekNumber,
      day: this.pickerDayOfWeek,
      index: this.pickerEditIndex ?? -1,
    };
    const editing = this.pickerEditIndex !== null;
    let next: TrainingPlan;
    if (result === null) {
      if (!editing) return;
      next = removeWorkout(plan, slot);
    } else {
      next = editing
        ? replaceWorkout(plan, slot, result.trainingId)
        : addWorkout(plan, slot.weekNumber, slot.day, result.trainingId);
      next = setDayNotes(next, slot.weekNumber, slot.day, result.notes ?? '');
    }
    this.apply(plan, next);
  }

  // ── Metadata ────────────────────────────────────────────

  startEditMeta(plan: TrainingPlan): void {
    this.editingMeta = true;
    this.editTitle = plan.title;
    this.editDescription = plan.description ?? '';
  }

  saveMetaEdit(plan: TrainingPlan): void {
    this.editingMeta = false;
    this.apply(plan, {
      ...plan,
      title: this.editTitle.trim(),
      description: this.editDescription.trim() || undefined,
    });
  }

  onHeaderAction(plan: TrainingPlan, action: PlanHeaderAction): void {
    if (action === 'edit') this.startEditMeta(plan);
    else this.showConfirm(action);
  }

  // ── Status changes ──────────────────────────────────────

  showConfirm(action: ConfirmAction): void {
    if (action === 'activate') {
      this.activationStartDate = this.nextMonday();
      this.selectedAthleteIds = [];
    }
    this.confirmAction = action;
  }

  toggleAthlete(athleteId: string): void {
    const idx = this.selectedAthleteIds.indexOf(athleteId);
    if (idx >= 0) this.selectedAthleteIds.splice(idx, 1);
    else this.selectedAthleteIds.push(athleteId);
  }

  isAthleteSelected(athleteId: string): boolean {
    return this.selectedAthleteIds.includes(athleteId);
  }

  private nextMonday(): string {
    const today = new Date();
    const dow = today.getDay();
    const daysUntilMonday = dow === 0 ? 1 : dow === 1 ? 7 : 8 - dow;
    today.setDate(today.getDate() + daysUntilMonday);
    return toDateKey(today);
  }

  closeConfirm(): void {
    this.confirmAction = null;
  }

  executeConfirmedAction(plan: TrainingPlan): void {
    // HTTP failures are toasted by the error interceptor; no optimistic state to roll back here.
    const onError = () => undefined;
    const reloadProgress = () => this.planService.loadProgress(plan.id);
    switch (this.confirmAction) {
      case 'delete':
        this.planService
          .deletePlan(plan.id)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({ next: () => this.router.navigate(['/plans']), error: onError });
        break;
      case 'activate':
        this.planService
          .activatePlan(
            plan.id,
            this.activationStartDate,
            this.selectedAthleteIds.length ? this.selectedAthleteIds : undefined,
          )
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({ next: reloadProgress, error: onError });
        break;
      case 'pause':
        this.planService
          .pausePlan(plan.id)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({ next: reloadProgress, error: onError });
        break;
      case 'complete':
        this.planService
          .completePlan(plan.id)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({ error: onError });
        break;
    }
    this.confirmAction = null;
  }

  // ── View helpers ────────────────────────────────────────

  planTotals(plan: TrainingPlan, trainings: Map<string, Training>): PlanTotals {
    const perWeek = plan.weeks.map((w) => weekTotals(w, trainings));
    return {
      perWeek,
      workouts: perWeek.reduce((n, w) => n + w.workouts, 0),
      hours: Math.round(perWeek.reduce((n, w) => n + w.durationSeconds, 0) / 360) / 10,
      tss: perWeek.reduce((n, w) => n + w.tss, 0),
      maxTss: Math.max(1, ...perWeek.map((w) => w.tss), ...plan.weeks.map((w) => w.targetTss ?? 0)),
    };
  }

  timingOf(plan: TrainingPlan): PlanTiming | null {
    return planTiming(plan, toDateKey(new Date()));
  }

  /** What to do now, or null when the week in progress already says it. */
  nextStep(
    plan: TrainingPlan,
    workouts: number,
    timing: PlanTiming | null,
  ): { title: string; text: string; params: Record<string, unknown> } | null {
    const step = (key: string, params = {}) => ({
      title: `PLANS.${key}_TITLE`,
      text: `PLANS.${key}_HINT`,
      params,
    });
    switch (plan.status) {
      case 'DRAFT':
        return workouts ? step('DRAFT', { count: workouts }) : step('EMPTY_PLAN');
      case 'PAUSED':
        return step('PAUSED');
      case 'ACTIVE':
        if (timing?.state === 'over') return step('OVER');
        return timing?.state === 'upcoming'
          ? step('UPCOMING', {
              date: dateOfKey(plan.startDate).toLocaleDateString(uiLocale(), {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              }),
            })
          : null;
      default:
        return null;
    }
  }

  scrollToWeek(weekNumber: number): void {
    document
      .querySelector(`[data-week="${weekNumber}"]`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
