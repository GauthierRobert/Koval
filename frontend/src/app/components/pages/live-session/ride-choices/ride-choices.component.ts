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
import { combineLatest, Observable, of } from 'rxjs';
import { catchError, finalize, map, shareReplay, startWith, switchMap } from 'rxjs/operators';
import { flattenElements, Training, WorkoutBlock } from '../../../../models/training.model';
import { CalendarService } from '../../../../services/calendar.service';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { TrainingService } from '../../../../services/training.service';
import { toDateKey } from '../../../../utils/date.utils';
import { uiLocale } from '../../../../utils/locale.util';
import { formatTimeText } from '../../../shared/format/format.utils';
import { IconComponent } from '../../../shared/icon/icon.component';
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
 * The home-trainer page with nothing loaded: the next planned ride first (today's, else one of
 * the coming week), then a free ride, a few workouts of the library and the sensors.
 */
@Component({
  selector: 'app-ride-choices',
  standalone: true,
  imports: [AsyncPipe, RouterLink, TranslatePipe, IconComponent, RideChartComponent],
  templateUrl: './ride-choices.component.html',
  styleUrl: './ride-choices.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RideChoicesComponent implements OnInit {
  readonly ftp = input<number | null>(null);

  readonly freeRide = output<void>();
  readonly ride = output<RideChoice>();

  private readonly calendar = inject(CalendarService);
  private readonly trainings = inject(TrainingService);

  /** The workout being fetched after a tap. */
  readonly opening = signal<string | null>(null);

  /** undefined while loading, null when no ride is planned this week. */
  readonly planned$: Observable<PlannedRide | null | undefined> = this.loadPlanned().pipe(
    startWith(undefined),
    shareReplay({ bufferSize: 1, refCount: true }),
  );
  readonly library$ = combineLatest([this.trainings.trainings$, this.planned$]).pipe(
    map(([list, planned]) => libraryRides(list, planned?.training.id ?? null)),
  );

  ngOnInit(): void {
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
      seconds ? formatTimeText(seconds) : null,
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
      catchError(() => of(null)),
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
