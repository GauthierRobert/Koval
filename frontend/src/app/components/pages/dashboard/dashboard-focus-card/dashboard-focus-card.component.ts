import { HttpContext } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { of } from 'rxjs';
import { catchError, distinctUntilChanged, map, switchMap } from 'rxjs/operators';
import { CalendarClubSession } from '../../../../services/calendar.service';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { sessionMovingSeconds } from '../../../../services/history.service';
import { ScheduledWorkoutActionsService } from '../../../../services/scheduled-workout-actions.service';
import { TrainingService } from '../../../../services/training.service';
import { SILENT_ERRORS } from '../../../../interceptors/error.interceptor';
import { Training } from '../../../../models/training.model';
import { sportColor } from '../../../../utils/sport-color.util';
import { sportMeta } from '../../../../models/sport.registry';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { WorkoutChartBarComponent } from '../../../shared/workout-visualization/workout-chart-bar/workout-chart-bar.component';
import { formatTimeOfDay } from '../../../../utils/date.utils';
import { formatFixed, formatDuration } from '../../../shared/format/format.utils';
import { formatDistance } from '../../calendar/calendar-totals.util';
import { FocusState, FocusView } from './focus.utils';

import { IconComponent } from '../../../shared/icon/icon.component';

interface FocusStat {
  labelKey: string;
  value: string;
  /** Stands in for the label on phones, where the figures share one line. */
  unit?: string;
  /** What was planned, next to what was done. */
  planned?: string;
}

/** Without the steps the card only lacks its chart: nothing to report. */
const QUIET = new HttpContext().set(SILENT_ERRORS, true);

/** The hero of the dashboard: today's workout and the one thing to do next, whatever the day. */
@Component({
  selector: 'app-dashboard-focus-card',
  standalone: true,
  imports: [
    IconComponent,
    DatePipe,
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
  private readonly actions = inject(ScheduledWorkoutActionsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly focus = input.required<FocusView>();
  readonly ftp = input<number | null>(null);
  /** Today's club sessions could not be loaded: a free day may not be one. */
  readonly clubsFailed = input(false);
  readonly openDetail = output<ScheduledWorkout>();
  readonly retry = output<void>();

  readonly completing = signal(false);

  readonly headingKeys: Record<FocusState, string> = {
    planned: 'DASHBOARD.CARD_TODAYS_FOCUS',
    done: 'DASHBOARD.FOCUS_DONE',
    skipped: 'DASHBOARD.FOCUS_SKIPPED',
    club: 'DASHBOARD.FOCUS_CLUB',
    rest: 'DASHBOARD.CARD_TODAY',
    empty: 'DASHBOARD.CARD_TODAY',
  };

  readonly training = toSignal(
    toObservable(this.focus).pipe(
      map((f) => (f.state === 'planned' ? f.main?.trainingId : undefined)),
      distinctUntilChanged(),
      switchMap((id) =>
        id
          ? this.trainingService.getTrainingById(id, QUIET).pipe(catchError(() => of(null)))
          : of(null as Training | null),
      ),
    ),
    { initialValue: null as Training | null },
  );

  readonly stats = computed<FocusStat[]>(() => {
    const { main, session } = this.focus();
    if (!main) return [];
    const planned = {
      time: main.totalDurationSeconds ? this.duration(main) : (main.duration ?? ''),
      tss: main.tss ? String(Math.round(main.tss)) : '',
    };
    const factor = session?.intensityFactor ?? this.plannedIntensity(main);
    const time = session ? formatDuration(sessionMovingSeconds(session)) : planned.time;
    const tss = session?.tss ? String(Math.round(session.tss)) : planned.tss;
    return [
      { labelKey: 'DASHBOARD.RAIL_DURATION', value: time, planned: session ? planned.time : '' },
      {
        labelKey: 'DASHBOARD.STATS_DISTANCE',
        value: formatDistance(session?.totalDistance ?? main.estimatedDistance, main.sportType),
      },
      {
        labelKey: 'DASHBOARD.RAIL_TSS',
        value: tss,
        unit: 'TSS',
        planned: session?.tss ? planned.tss : '',
      },
      { labelKey: 'DASHBOARD.RAIL_IF', value: factor ? formatFixed(factor, 2) : '', unit: 'IF' },
    ].filter((stat) => !!stat.value);
  });

  /** Marks the workout done, then opens it on "How did it go?". */
  complete(workout: ScheduledWorkout): void {
    if (this.completing()) return;
    this.completing.set(true);
    this.actions
      .complete(workout)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (done) => {
          this.completing.set(false);
          this.openDetail.emit(done);
        },
        error: () => this.completing.set(false), // surfaced by the error interceptor
      });
  }

  readonly sportColor = sportColor;

  sportLabelKey(sport: string | undefined): string {
    return sportMeta(sport).labelKey;
  }

  /** `scheduledDate` (yyyy-MM-dd) as a local date for the date pipe. */
  localDate(key: string): Date {
    return new Date(key + 'T00:00:00');
  }

  duration(w: ScheduledWorkout): string {
    return w.totalDurationSeconds ? formatDuration(w.totalDurationSeconds) : w.duration || '—';
  }

  /** "6:00 PM · Brussels Riders · Place Flagey". */
  clubWhen(session: CalendarClubSession, withPlace = false): string {
    return [
      formatTimeOfDay(session.scheduledAt),
      session.clubName,
      withPlace ? session.location : null,
    ]
      .filter(Boolean)
      .join(' · ');
  }

  private plannedIntensity(w: ScheduledWorkout): number | null {
    const known = w.intensityFactor ?? w.if;
    if (known) return known;
    const hours = (w.totalDurationSeconds ?? 0) / 3600;
    return w.tss && hours > 0 ? Math.sqrt(w.tss / 100 / hours) : null;
  }
}
