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
import { TranslatePipe } from '@ngx-translate/core';
import { Router, RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject, Observable, of } from 'rxjs';
import { catchError, map, startWith, switchMap } from 'rxjs/operators';
import { TrainingService } from '../../../services/training.service';
import { hasDurationEstimate, Training } from '../../../models/training.model';
import { isOpenStatus, ScheduledWorkout } from '../../../services/coach.service';
import { WorkoutFeedbackComponent } from '../workout-feedback/workout-feedback.component';
import { CalendarService } from '../../../services/calendar.service';
import { WorkoutExecutionService } from '../../../services/workout-execution.service';
import { ZoneService } from '../../../services/zone.service';
import { ZoneSystem } from '../../../services/zone';
import { AuthService } from '../../../services/auth.service';
import { uiLocale } from '../../../utils/locale.util';
import { ModalShellComponent } from '../modal-shell/modal-shell.component';
import { WorkoutSheet } from '../workout-sheet/workout-sheet.model';
import { WorkoutSheetService } from '../workout-sheet/workout-sheet.service';
import { WorkoutSheetSummaryComponent } from '../workout-sheet/workout-sheet-summary/workout-sheet-summary.component';
import { WorkoutSheetChartComponent } from '../workout-sheet/workout-sheet-chart/workout-sheet-chart.component';
import { WorkoutSheetSetsComponent } from '../workout-sheet/workout-sheet-sets/workout-sheet-sets.component';

import { IconComponent } from '../icon/icon.component';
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
  @Output() statusChanged = new EventEmitter<void>();

  private trainingService = inject(TrainingService);
  private calendarService = inject(CalendarService);
  private executionService = inject(WorkoutExecutionService);
  private authService = inject(AuthService);
  private zoneService = inject(ZoneService);
  private sheetService = inject(WorkoutSheetService);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  workout$ = new BehaviorSubject<ScheduledWorkout | null>(null);
  /** Status change in flight: locks the actions and the dialog until it answers. */
  readonly busy = signal<'complete' | 'skip' | null>(null);

  trainingState$ = this.workout$.pipe(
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

  /** PENDING or MISSED: can still be completed (late), skipped or ridden. */
  isOpen(workout: ScheduledWorkout): boolean {
    return isOpenStatus(workout.status);
  }

  /** Only the athlete writes feedback, once the workout is done, skipped, missed or due. */
  canGiveFeedback(workout: ScheduledWorkout): boolean {
    const me = this.authService.currentUser?.id;
    if (!me || workout.athleteId !== me) return false;
    return workout.status !== 'PENDING' || !this.isFutureDate(workout.scheduledDate);
  }

  onFeedbackSaved(): void {
    // The parent reloads its schedule so the new feedback shows everywhere.
    this.statusChanged.emit();
    this.close();
  }

  startTraining(training: Training): void {
    const workout = this.workout$.value;
    this.executionService.startWorkout(training, workout ? workout.id : null);
    this.started.emit();
  }

  markComplete(): void {
    const workout = this.workout$.value;
    if (!workout || this.busy()) return;
    this.busy.set('complete');
    this.calendarService
      .markCompleted(workout.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(null);
          this.statusChanged.emit();
          this.close();
        },
        error: () => this.busy.set(null), // errors surfaced by the error interceptor
      });
  }

  markSkipped(): void {
    const workout = this.workout$.value;
    if (!workout || this.busy()) return;
    this.busy.set('skip');
    this.calendarService
      .markSkipped(workout.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(null);
          this.statusChanged.emit();
          this.close();
        },
        error: () => this.busy.set(null), // errors surfaced by the error interceptor
      });
  }

  viewInLibrary(training: Training): void {
    this.close();
    this.router.navigate(['/trainings', training.id]);
  }

  isFutureDate(dateKey: string): boolean {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const d = new Date(dateKey + 'T00:00:00');
    return d > today;
  }

  getFormattedDate(workout: ScheduledWorkout): string {
    const d = new Date(workout.scheduledDate + 'T00:00:00');
    return d.toLocaleDateString(uiLocale(), { weekday: 'long', month: 'short', day: 'numeric' });
  }

  isDurationEstimated(training: Training): boolean {
    return hasDurationEstimate(training);
  }

  /** True when someone other than the current user (i.e. a coach) scheduled the workout. */
  isAssignedByOther(workout: ScheduledWorkout): boolean {
    const me = this.authService.currentUser?.id;
    return !!workout.assignedBy && !!me && workout.assignedBy !== me;
  }
}
