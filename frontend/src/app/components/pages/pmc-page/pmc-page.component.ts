import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe, DecimalPipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, Observable, of } from 'rxjs';
import { catchError, map, shareReplay, startWith, switchMap } from 'rxjs/operators';
import { MetricsService, PmcDataPoint, PmcSport } from '../../../services/metrics.service';
import { CoachService } from '../../../services/coach.service';
import { goalDate, RaceGoal, RaceGoalService } from '../../../services/race-goal.service';
import { ChartPanelSkeletonComponent } from '../../shared/skeleton/chart-panel-skeleton/chart-panel-skeleton.component';
import { toDateKey } from '../../../utils/date.utils';
import { formZone } from '../../../utils/form-zone.util';
import { uiLocale } from '../../../utils/locale.util';
import { FormChartComponent } from './form-chart/form-chart.component';
import { FormStatusComponent } from './form-status/form-status.component';
import { FormInsightsComponent } from './form-insights/form-insights.component';
import { TrainingVolumeComponent } from './training-volume/training-volume.component';
import { ExplorerLinkComponent } from '../analytics/explorer-link/explorer-link.component';
import {
  daysBetween,
  fitnessStory,
  PMC_SPORTS,
  projectGoal,
  splitForecast,
  weeklyFitnessChange,
  weeklyLoad,
} from './form.utils';
import { SegmentedComponent, SegmentedOption } from '../../shared/segmented/segmented.component';
import { EmptyStateComponent } from '../../shared/empty-state/empty-state.component';
import { PeriodPickerComponent } from '../analytics/period-picker/period-picker.component';
import { PeriodDays } from '../analytics/period-picker/period';

const HISTORY_DAYS = 365;
const PROJECTION_DAYS = 120;
const DEFAULT_FUTURE_DAYS = 28;

const addDays = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toDateKey(d);
};

/**
 * Form: how the athlete is today (fitness, fatigue, form in plain words), where the plan takes
 * them, and the load behind it, overall or per sport. The forecast comes from the backend
 * (pending scheduled workouts). Below it, the athlete's volume and intensity split (formerly
 * /analytics/volume). With `?athleteId=` a coach sees an athlete's form only.
 */
@Component({
  selector: 'app-pmc-page',
  standalone: true,
  imports: [
    DecimalPipe,
    SegmentedComponent,
    EmptyStateComponent,
    PeriodPickerComponent,
    AsyncPipe,
    RouterLink,
    TranslatePipe,
    ChartPanelSkeletonComponent,
    FormChartComponent,
    FormStatusComponent,
    FormInsightsComponent,
    TrainingVolumeComponent,
    ExplorerLinkComponent,
  ],
  templateUrl: './pmc-page.component.html',
  styleUrl: './pmc-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PmcPageComponent {
  private metricsService = inject(MetricsService);
  private coachService = inject(CoachService);
  private raceGoalService = inject(RaceGoalService);

  readonly athleteId = inject(ActivatedRoute).snapshot.queryParamMap.get('athleteId');

  readonly sports: SegmentedOption<PmcSport>[] = PMC_SPORTS.map(({ sport, key }) => ({
    value: sport,
    label: key,
  }));

  private readonly range$ = new BehaviorSubject<PeriodDays>(90);
  readonly selectedRange$ = this.range$.asObservable();
  private readonly sport$ = new BehaviorSubject<PmcSport>('ALL');
  readonly selectedSport$ = this.sport$.asObservable();

  private readonly today = toDateKey(new Date());

  /**
   * Actual points and the backend forecast from pending scheduled workouts (same data the MCP
   * tools see), for the selected sport. `null` while loading.
   */
  private readonly pmc$: Observable<{ real: PmcDataPoint[]; predicted: PmcDataPoint[] } | null> =
    this.sport$.pipe(
      switchMap((sport) => {
        const options = { sport, forecastDays: PROJECTION_DAYS };
        const from = addDays(-HISTORY_DAYS);
        return (
          this.athleteId
            ? this.coachService.getAthletePmc(this.athleteId, from, this.today, options)
            : this.metricsService.getPmc(from, this.today, options)
        ).pipe(
          map((data) => splitForecast(data)),
          catchError(() => of(splitForecast([]))),
          startWith(null),
        );
      }),
      shareReplay({ bufferSize: 1, refCount: true }),
    );

  private readonly goals$: Observable<RaceGoal[]> = this.athleteId
    ? this.raceGoalService.getAthleteGoals(this.athleteId).pipe(
        catchError(() => of([])),
        startWith([]),
      )
    : this.raceGoalService.goals$;

  readonly vm$ = combineLatest([this.pmc$, this.goals$, this.range$]).pipe(
    map(([pmc, goals, range]) => {
      if (pmc === null) return { loading: true as const, empty: false as const };
      const { real, predicted } = pmc;
      if (!real.length) return { loading: false as const, empty: true as const };
      const plannedDays = predicted.filter((p) => p.dailyTss > 0).length;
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
        story: fitnessStory(visible),
        projection,
        raceOutlook:
          projection && plannedDays
            ? {
                key: `FORM.STORY_RACE_${formZone(projection.point.tsb).toUpperCase()}`,
                date: projection.date,
              }
            : null,
        peak:
          plannedDays && peakAt && peakAt.tsb > 0
            ? (predicted.find((p) => p.date === peakAt.date) ?? null)
            : null,
        scheduledCount: plannedDays,
        ramp: weeklyFitnessChange(real),
        load: weeklyLoad(real, predicted),
      };
    }),
  );

  dayLabel(date: string): string {
    return new Date(date + 'T12:00:00').toLocaleDateString(uiLocale(), {
      day: 'numeric',
      month: 'long',
    });
  }

  selectRange(days: PeriodDays): void {
    this.range$.next(days);
  }

  selectSport(sport: PmcSport): void {
    this.sport$.next(sport);
  }
}
