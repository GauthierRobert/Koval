import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  EventEmitter,
  inject,
  Input,
  Output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject, Observable, of } from 'rxjs';
import { catchError, distinctUntilChanged, map, startWith, switchMap } from 'rxjs/operators';
import { TrainingService } from '../../../services/training.service';
import { hasDurationEstimate, Training } from '../../../models/training.model';
import { isOpenStatus, ScheduledWorkout, ScheduleStatus } from '../../../services/coach.service';
import { WorkoutFeedbackComponent } from '../workout-feedback/workout-feedback.component';
import { ErrorToastService } from '../../../services/error-toast.service';
import { ScheduledWorkoutActionsService } from '../../../services/scheduled-workout-actions.service';
import { WorkoutExecutionService } from '../../../services/workout-execution.service';
import { ZoneService } from '../../../services/zone.service';
import { ZoneSystem } from '../../../services/zone';
import { AuthService } from '../../../services/auth.service';
import { toDateKey } from '../../../utils/date.utils';
import { uiLocale } from '../../../utils/locale.util';
import { ModalShellComponent } from '../modal-shell/modal-shell.component';
import { WorkoutSheet } from '../workout-sheet/workout-sheet.model';
import { WorkoutSheetService } from '../workout-sheet/workout-sheet.service';
import { WorkoutSheetSummaryComponent } from '../workout-sheet/workout-sheet-summary/workout-sheet-summary.component';
import { WorkoutSheetChartComponent } from '../workout-sheet/workout-sheet-chart/workout-sheet-chart.component';
import { WorkoutSheetSetsComponent } from '../workout-sheet/workout-sheet-sets/workout-sheet-sets.component';

import { IconComponent } from '../icon/icon.component';
import { WorkoutDetailToolsComponent } from './workout-detail-tools/workout-detail-tools.component';
import { displayStatus, scheduledDayLabel } from './workout-detail.utils';
import { WorkoutSyncActionsComponent } from './workout-sync-actions/workout-sync-actions.component';

interface TrainingState {
  training: Training | null;
  /** Sport-aware read model of the training; null while loading or on error. */
  sheet: WorkoutSheet | null;
  loading: boolean;
  error: string | null;
}

const IDLE_STATE: TrainingState = { training: null, sheet: null, loading: false, error: null };
const LOADING_STATE: TrainingState = { training: null, sheet: null, loading: true, error: null };

@Component({
  selector: 'app-workout-detail-modal',
  standalone: true,
  imports: [
    IconComponent,
    CommonModule,
    TranslatePipe,
    RouterModule,
    ModalShellComponent,
    WorkoutSheetSummaryComponent,
    WorkoutSheetChartComponent,
    WorkoutSheetSetsComponent,
    WorkoutFeedbackComponent,
    WorkoutSyncActionsComponent,
    WorkoutDetailToolsComponent,
  ],
  templateUrl: './workout-detail-modal.component.html',
  styleUrl: './workout-detail-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutDetailModalComponent {
  @Input() set workout(value: ScheduledWorkout | null) {
    this.workout$.next(value);
  }
  @Output() closed = new EventEmitter<void>();
  @Output() started = new EventEmitter<void>();

  private trainingService = inject(TrainingService);
  private actions = inject(ScheduledWorkoutActionsService);
  private executionService = inject(WorkoutExecutionService);
  private authService = inject(AuthService);
  private zoneService = inject(ZoneService);
  private sheetService = inject(WorkoutSheetService);
  private toast = inject(ErrorToastService);
  private translate = inject(TranslateService);
  private destroyRef = inject(DestroyRef);

  workout$ = new BehaviorSubject<ScheduledWorkout | null>(null);
  /** Status change in flight: locks the actions and the dialog until it answers. */
  readonly busy = signal<'complete' | 'skip' | null>(null);

  trainingState$ = this.workout$.pipe(
    // A status change keeps the training on screen: only another workout loads again.
    distinctUntilChanged((a, b) => a?.id === b?.id && a?.trainingId === b?.trainingId),
    switchMap((w) => {
      if (!w) return of(IDLE_STATE);
      return this.trainingService.getTrainingById(w.trainingId).pipe(
        switchMap((t) =>
          this.loadZoneSystem(t).pipe(
            map((zs): TrainingState => ({
              training: t,
              sheet: this.sheetService.build(t, zs, this.authService.currentUser),
              loading: false,
              error: null,
            })),
          ),
        ),
        catchError(() =>
          of<TrainingState>({
            training: null,
            sheet: null,
            loading: false,
            error: 'WORKOUT_DETAIL.ERROR_LOAD_FAILED',
          }),
        ),
        startWith(LOADING_STATE),
      );
    }),
  );

  /** Emits null first so the training renders immediately, then the loaded zone system. */
  private loadZoneSystem(training: Training | null): Observable<ZoneSystem | null> {
    if (!training?.zoneSystemId) return of(null);
    return this.zoneService.getZoneSystemById(training.zoneSystemId).pipe(
      // HTTP errors are surfaced by the error interceptor; fall back to default zones.
      catchError(() => of(null)),
      startWith<ZoneSystem | null>(null),
    );
  }

  close(): void {
    this.closed.emit();
  }

  /** Cycling workouts can be ridden on a smart trainer straight from here. */
  canStart(workout: ScheduledWorkout, training: Training): boolean {
    return isOpenStatus(workout.status) && training.sportType === 'CYCLING';
  }

  /** PENDING or MISSED: nothing decided yet. */
  isOpen(workout: ScheduledWorkout): boolean {
    return isOpenStatus(workout.status);
  }

  /** Done late, or skipped by mistake: everything but a done or a later workout. */
  canComplete(workout: ScheduledWorkout): boolean {
    return workout.status !== 'COMPLETED' && workout.scheduledDate <= toDateKey(new Date());
  }

  /** Only the athlete writes feedback, once the workout is done, skipped or missed. */
  canGiveFeedback(workout: ScheduledWorkout): boolean {
    const me = this.authService.currentUser?.id;
    return !!me && workout.athleteId === me && this.statusOf(workout) !== 'PENDING';
  }

  showsFeedback(workout: ScheduledWorkout): boolean {
    return !!workout.feedback || this.canGiveFeedback(workout);
  }

  onFeedbackSaved(updated: ScheduledWorkout): void {
    const workout = this.workout$.value;
    if (workout) this.workout$.next({ ...workout, feedback: updated.feedback });
    this.actions.notifyChanged();
    this.toast.show(this.translate.instant('WORKOUT_FEEDBACK.SAVED'), 'success', 3000);
    this.close();
  }

  startTraining(training: Training): void {
    const workout = this.workout$.value;
    this.executionService.startWorkout(training, workout ? workout.id : null);
    this.started.emit();
  }

  /** Marks the workout done and stays open on "How did it go?" when the athlete can answer. */
  markComplete(): void {
    this.changeStatus('complete', (w) => this.actions.complete(w));
  }

  markSkipped(): void {
    this.changeStatus('skip', (w) => this.actions.skip(w));
  }

  statusOf(workout: ScheduledWorkout): ScheduleStatus {
    return displayStatus(workout);
  }

  dayLabel(workout: ScheduledWorkout): string {
    return scheduledDayLabel(workout.scheduledDate, uiLocale());
  }

  isDurationEstimated(training: Training): boolean {
    return hasDurationEstimate(training);
  }

  /** True when someone other than the current user (i.e. a coach) scheduled the workout. */
  isAssignedByOther(workout: ScheduledWorkout): boolean {
    const me = this.authService.currentUser?.id;
    return !!workout.assignedBy && !!me && workout.assignedBy !== me;
  }

  private changeStatus(
    kind: 'complete' | 'skip',
    request: (workout: ScheduledWorkout) => Observable<ScheduledWorkout>,
  ): void {
    const workout = this.workout$.value;
    if (!workout || this.busy()) return;
    this.busy.set(kind);
    request(workout)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.busy.set(null);
          this.workout$.next(updated);
          if (kind === 'skip' || !this.canGiveFeedback(updated)) this.close();
        },
        error: () => this.busy.set(null), // surfaced by the error interceptor
      });
  }
}
