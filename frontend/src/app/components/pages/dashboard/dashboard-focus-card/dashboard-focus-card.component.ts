import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
  computed,
  inject,
  signal,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { of } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { TrainingService } from '../../../../services/training.service';
import { Training } from '../../../../models/training.model';
import { sportMeta } from '../../../../models/sport.registry';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { WorkoutChartBarComponent } from '../../../shared/workout-visualization/workout-chart-bar/workout-chart-bar.component';
import { formatTrainingDuration } from '../../../shared/format/format.utils';

import { IconComponent } from '../../../shared/icon/icon.component';

/** Extra metrics some schedule payloads carry beyond the `ScheduledWorkout` contract. */
type ScheduledWorkoutMetrics = ScheduledWorkout & {
  distanceMeters?: number;
  powerMinWatts?: number;
  powerMaxWatts?: number;
  powerTargetPercent?: number;
};

/** Today's session — the hero of the dashboard — or, on a rest day, a look at what's next. */
@Component({
  selector: 'app-dashboard-focus-card',
  standalone: true,
  imports: [
    IconComponent,
    DatePipe,
    DecimalPipe,
    RouterLink,
    TranslatePipe,
    SportIconComponent,
    WorkoutChartBarComponent,
  ],
  templateUrl: './dashboard-focus-card.component.html',
  styleUrl: './dashboard-focus-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardFocusCardComponent {
  private readonly trainingService = inject(TrainingService);

  private readonly _upcoming = signal<ScheduledWorkout[]>([]);
  private readonly _today = signal<string>('');

  @Input() ftp: number | null = null;

  @Input()
  set upcomingWorkouts(v: ScheduledWorkout[]) {
    this._upcoming.set(v ?? []);
  }

  @Input()
  set todayKey(v: string) {
    this._today.set(v ?? '');
  }

  @Output() openDetail = new EventEmitter<ScheduledWorkout>();

  readonly workout = computed<ScheduledWorkoutMetrics | null>(
    () => this._upcoming().find((w) => w.scheduledDate === this._today()) ?? null,
  );

  /** First workout after today, previewed on rest days. */
  readonly next = computed<ScheduledWorkout | null>(
    () => this._upcoming().find((w) => w.scheduledDate > this._today()) ?? null,
  );

  readonly training = toSignal(
    toObservable(this.workout).pipe(
      switchMap((w) =>
        w?.trainingId
          ? this.trainingService
              .getTrainingById(w.trainingId)
              .pipe(catchError(() => of(null as Training | null)))
          : of(null as Training | null),
      ),
    ),
    { initialValue: null as Training | null },
  );

  readonly intensityFactor = computed(() => {
    const w = this.workout();
    if (!w) return null;
    if (w.intensityFactor ?? w.if) return w.intensityFactor ?? w.if ?? null;
    const hours = (w.totalDurationSeconds ?? 0) / 3600;
    return w.tss && hours > 0 ? Math.sqrt(w.tss / 100 / hours) : null;
  });

  readonly powerTarget = computed(() => {
    const w = this.workout();
    if (!w) return null;
    if (w.powerMinWatts && w.powerMaxWatts) return { min: w.powerMinWatts, max: w.powerMaxWatts };
    if (this.ftp && w.powerTargetPercent) {
      return {
        min: Math.round((this.ftp * (w.powerTargetPercent - 5)) / 100),
        max: Math.round((this.ftp * (w.powerTargetPercent + 5)) / 100),
      };
    }
    return null;
  });

  sportColor(sport: string | undefined): string {
    return sportMeta(sport).color;
  }

  sportLabelKey(sport: string | undefined): string {
    return sportMeta(sport).labelKey;
  }

  /** `scheduledDate` (yyyy-MM-dd) as a local date for the date pipe. */
  localDate(key: string): Date {
    return new Date(key + 'T00:00:00');
  }

  duration(w: ScheduledWorkout): string {
    return w.totalDurationSeconds
      ? formatTrainingDuration(w.totalDurationSeconds)
      : w.duration || '—';
  }

  distance(w: ScheduledWorkoutMetrics): string | null {
    if (!w.distanceMeters || w.distanceMeters <= 0) return null;
    return w.sportType === 'SWIMMING'
      ? `${Math.round(w.distanceMeters)} m`
      : `${(w.distanceMeters / 1000).toFixed(1)} km`;
  }
}
