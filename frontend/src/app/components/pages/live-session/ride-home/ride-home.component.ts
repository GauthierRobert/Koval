import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { combineLatest, Observable, of, Subject } from 'rxjs';
import { finalize, map, shareReplay, switchMap } from 'rxjs/operators';
import { flattenElements, Training, WorkoutBlock } from '../../../../models/training.model';
import { CalendarService } from '../../../../services/calendar.service';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { TrainingService } from '../../../../services/training.service';
import { toDateKey } from '../../../../utils/date.utils';
import { loadState } from '../../../../utils/load-state.util';
import { uiLocale } from '../../../../utils/locale.util';
import { formatDuration } from '../../../shared/format/format.utils';
import { IconComponent } from '../../../shared/icon/icon.component';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { scheduledDayLabel } from '../../../shared/workout-detail-modal/workout-detail.utils';
import { RideChartComponent } from '../ride-chart/ride-chart.component';
import { libraryRides, nextPlannedRide } from './ride-suggestions';

/** How far ahead a planned ride is offered. */
const DAYS_AHEAD = 7;

/** A workout to ride, with the planned workout it fulfils, if any. */
export interface RideChoice {
  training: Training;
  scheduledWorkoutId: string | null;
}

interface PlannedRide {
  workout: ScheduledWorkout;
  training: Training;
  blocks: WorkoutBlock[];
}

/**
 * The ride page before anything is picked: a picture of grandma's world and two ways into it, a
 * free ride and the next planned ride (today's, else one of the coming week). Under it, a few
 * workouts of the library.
 */
@Component({
  selector: 'app-ride-home',
  standalone: true,
  imports: [
    AsyncPipe,
    RouterLink,
    TranslatePipe,
    IconComponent,
    LoadErrorComponent,
    RideChartComponent,
  ],
  templateUrl: './ride-home.component.html',
  styleUrl: './ride-home.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RideHomeComponent implements OnInit {
  readonly ftp = input<number | null>(null);

  readonly freeRide = output<void>();
  readonly ride = output<RideChoice>();

  private readonly calendar = inject(CalendarService);
  private readonly trainings = inject(TrainingService);

  /** The workout being fetched after a tap. */
  readonly opening = signal<string | null>(null);

  readonly retryPlan$ = new Subject<void>();
  /** The next planned ride; ready with null when none is planned this week. */
  readonly plan$ = loadState(() => this.loadPlanned(), this.retryPlan$).pipe(
    shareReplay({ bufferSize: 1, refCount: true }),
  );
  readonly library$ = combineLatest([this.trainings.trainings$, this.plan$]).pipe(
    map(([list, plan]) => libraryRides(list, plan.data?.training.id ?? null)),
  );
  readonly libraryLoading$ = this.trainings.trainingsLoading$;
  readonly libraryFailed$ = this.trainings.trainingsFailed$;

  ngOnInit(): void {
    this.loadLibrary();
  }

  loadLibrary(): void {
    this.trainings.loadTrainings();
  }

  dayLabel(workout: ScheduledWorkout): string {
    return scheduledDayLabel(workout.scheduledDate, uiLocale());
  }

  /** "1h 6m · 78 TSS", with what is known. The blocks, when loaded, give the time to ride. */
  meta(t: Training, blocks: WorkoutBlock[] = []): string {
    const seconds =
      blocks.reduce((sum, b) => sum + (b.durationSeconds || 0), 0) || t.estimatedDurationSeconds;
    return [
      seconds ? formatDuration(seconds) : null,
      t.estimatedTss ? `${Math.round(t.estimatedTss)} TSS` : null,
    ]
      .filter(Boolean)
      .join(' · ');
  }

  /** The library holds summaries only: fetch the blocks, then ride. */
  open(summary: Training): void {
    if (this.opening()) return;
    this.opening.set(summary.id);
    this.trainings
      .getTrainingById(summary.id)
      .pipe(finalize(() => this.opening.set(null)))
      .subscribe({
        next: (training) => this.ride.emit({ training, scheduledWorkoutId: null }),
        error: () => undefined, // surfaced by the error interceptor
      });
  }

  private loadPlanned(): Observable<PlannedRide | null> {
    const from = new Date();
    const to = new Date(from);
    to.setDate(to.getDate() + DAYS_AHEAD);
    return this.calendar.getMySchedule(toDateKey(from), toDateKey(to)).pipe(
      map((schedule) => nextPlannedRide(schedule)),
      switchMap((workout) => (workout ? this.withTraining(workout) : of(null))),
    );
  }

  private withTraining(workout: ScheduledWorkout): Observable<PlannedRide> {
    return this.trainings
      .getTrainingById(workout.trainingId)
      .pipe(
        map((training) => ({ workout, training, blocks: flattenElements(training.blocks ?? []) })),
      );
  }
}
