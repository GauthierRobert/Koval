import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, Observable, of } from 'rxjs';
import { catchError, map, shareReplay, startWith } from 'rxjs/operators';
import { MetricsService, PmcDataPoint } from '../../../services/metrics.service';
import { CalendarService } from '../../../services/calendar.service';
import { CoachService } from '../../../services/coach.service';
import { goalDate, RaceGoal, RaceGoalService } from '../../../services/race-goal.service';
import { ChartPanelSkeletonComponent } from '../../shared/skeleton/chart-panel-skeleton/chart-panel-skeleton.component';
import { toDateKey } from '../../../utils/date.utils';
import { uiLocale } from '../../../utils/locale.util';
import { FormChartComponent } from './form-chart/form-chart.component';
import { FormStatusComponent } from './form-status/form-status.component';
import { FormInsightsComponent } from './form-insights/form-insights.component';
import { daysBetween, projectGoal, weeklyFitnessChange, weeklyLoad } from './form.utils';

import { IconComponent } from '../../shared/icon/icon.component';

const HISTORY_DAYS = 365;
const PROJECTION_DAYS = 120;
const DEFAULT_FUTURE_DAYS = 28;

export const FORM_RANGES = [
  { days: 42, key: 'FORM.RANGE_6W' },
  { days: 90, key: 'FORM.RANGE_3M' },
  { days: 182, key: 'FORM.RANGE_6M' },
  { days: 365, key: 'FORM.RANGE_1Y' },
] as const;

interface Schedule {
  byDay: Map<string, Record<string, number>>;
  count: number;
}

const addDays = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toDateKey(d);
};

/**
 * Form: how the athlete is today (fitness, fatigue, form in plain words), where the plan takes
 * them, and the load behind it. With `?athleteId=` a coach sees an athlete's (no schedule).
 */
@Component({
  selector: 'app-pmc-page',
  standalone: true,
  imports: [
    IconComponent,
    AsyncPipe,
    RouterLink,
    TranslatePipe,
    ChartPanelSkeletonComponent,
    FormChartComponent,
    FormStatusComponent,
    FormInsightsComponent,
  ],
  templateUrl: './pmc-page.component.html',
  styleUrl: './pmc-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PmcPageComponent {
  private metricsService = inject(MetricsService);
  private calendarService = inject(CalendarService);
  private coachService = inject(CoachService);
  private raceGoalService = inject(RaceGoalService);

  readonly athleteId = inject(ActivatedRoute).snapshot.queryParamMap.get('athleteId');
  readonly ranges = FORM_RANGES;
  readonly todayLabel = new Date().toLocaleDateString(uiLocale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  private readonly range$ = new BehaviorSubject<number>(90);
  readonly selectedRange$ = this.range$.asObservable();

  private readonly today = toDateKey(new Date());

  /** `null` while loading. */
  private readonly real$: Observable<PmcDataPoint[] | null> = (this.athleteId
    ? this.coachService.getAthletePmc(this.athleteId, addDays(-HISTORY_DAYS), this.today)
    : this.metricsService.getPmc(addDays(-HISTORY_DAYS), this.today)
  ).pipe(
    map((data) => data.filter((p) => !p.predicted)),
    catchError(() => of([] as PmcDataPoint[])),
    startWith(null),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  private readonly schedule$: Observable<Schedule> = this.athleteId
    ? of({ byDay: new Map(), count: 0 })
    : this.calendarService.getMySchedule(this.today, addDays(PROJECTION_DAYS)).pipe(
        map((workouts) => {
          const byDay = new Map<string, Record<string, number>>();
          let count = 0;
          for (const w of workouts) {
            if (w.status !== 'PENDING' || !w.tss) continue;
            const sport = w.sportType || 'CYCLING';
            const day = byDay.get(w.scheduledDate) ?? {};
            day[sport] = (day[sport] ?? 0) + w.tss;
            byDay.set(w.scheduledDate, day);
            count++;
          }
          return { byDay, count };
        }),
        startWith({ byDay: new Map(), count: 0 }),
      );

  private readonly goals$: Observable<RaceGoal[]> = this.athleteId
    ? this.raceGoalService.getAthleteGoals(this.athleteId).pipe(
        catchError(() => of([])),
        startWith([]),
      )
    : this.raceGoalService.goals$;

  readonly vm$ = combineLatest([this.real$, this.schedule$, this.goals$, this.range$]).pipe(
    map(([real, schedule, goals, range]) => {
      if (real === null) return { loading: true as const, empty: false as const };
      if (!real.length) return { loading: false as const, empty: true as const };
      const predicted = this.metricsService.projectPmcFromSchedule(
        real,
        schedule.byDay,
        PROJECTION_DAYS,
      );
      const projection = projectGoal(goals, predicted, this.today);
      const futureDays = projection
        ? Math.min(PROJECTION_DAYS, daysBetween(this.today, projection.date) + 7)
        : DEFAULT_FUTURE_DAYS;
      const visible = [...real.slice(-range), ...predicted.slice(0, futureDays)];
      const index = new Map(visible.map((p, i) => [p.date, i]));
      const markers = goals
        .map((g) => ({ g, i: index.get(goalDate(g) ?? '') }))
        .filter((m): m is { g: RaceGoal; i: number } => m.i !== undefined)
        .map(({ g, i }) => ({ index: i, label: g.title }));
      const peakAt = this.metricsService.findPeakForm(predicted.slice(0, DEFAULT_FUTURE_DAYS * 2));
      return {
        loading: false as const,
        empty: false as const,
        today: real[real.length - 1],
        weekAgo: real[real.length - 8] ?? null,
        visible,
        markers,
        projection,
        peak:
          schedule.count && peakAt && peakAt.tsb > 0
            ? (predicted.find((p) => p.date === peakAt.date) ?? null)
            : null,
        scheduledCount: schedule.count,
        ramp: weeklyFitnessChange(real),
        load: weeklyLoad(real, predicted),
      };
    }),
  );

  selectRange(days: number): void {
    this.range$.next(days);
  }
}
