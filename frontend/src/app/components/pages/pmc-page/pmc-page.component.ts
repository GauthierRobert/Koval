import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe, DecimalPipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, Observable, of, Subject } from 'rxjs';
import { catchError, map, shareReplay, switchMap } from 'rxjs/operators';
import { MetricsService, PmcDataPoint, PmcSport } from '../../../services/metrics.service';
import { CoachService } from '../../../services/coach.service';
import { RaceGoal, RaceGoalService } from '../../../services/race-goal.service';
import { ChartPanelSkeletonComponent } from '../../shared/skeleton/chart-panel-skeleton/chart-panel-skeleton.component';
import { toDateKey } from '../../../utils/date.utils';
import { LoadState, loadState } from '../../../utils/load-state.util';
import { formZone } from '../../../utils/form-zone.util';
import { uiLocale } from '../../../utils/locale.util';
import { FormChartComponent } from '../../shared/form-chart/form-chart.component';
import { raceMarkers } from '../../shared/form-chart/marker-lanes';
import { FormStatusComponent } from './form-status/form-status.component';
import { FormInsightsComponent } from './form-insights/form-insights.component';
import { TrainingVolumeComponent } from './training-volume/training-volume.component';
import { IconComponent } from '../../shared/icon/icon.component';
import { pageShowsFailure } from '../../../interceptors/error.interceptor';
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
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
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
    IconComponent,
    SegmentedComponent,
    EmptyStateComponent,
    LoadErrorComponent,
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

  /** Whose form a coach is reading; null (a plain title) for one's own, or when it cannot be loaded. */
  readonly athleteName$: Observable<string | null> = this.athleteId
    ? this.coachService.getAthletes(pageShowsFailure()).pipe(
        map((athletes) => athletes.find((a) => a.id === this.athleteId)),
        map((athlete) => athlete?.displayName || athlete?.alias || null),
        catchError(() => of(null)),
      )
    : of(null);

  readonly sports: SegmentedOption<PmcSport>[] = PMC_SPORTS.map(({ sport, key }) => ({
    value: sport,
    label: key,
  }));

  private readonly range$ = new BehaviorSubject<PeriodDays>(90);
  readonly selectedRange$ = this.range$.asObservable();
  private readonly sport$ = new BehaviorSubject<PmcSport>('ALL');
  readonly selectedSport$ = this.sport$.asObservable();

  private readonly today = toDateKey(new Date());

  private readonly retry$ = new Subject<void>();
  private readonly retryGoals$ = new Subject<void>();

  /**
   * Actual points and the backend forecast from pending scheduled workouts (same data the MCP
   * tools see), for the selected sport.
   */
  private readonly pmc$: Observable<
    LoadState<{ real: PmcDataPoint[]; predicted: PmcDataPoint[] }>
  > = this.sport$.pipe(
    switchMap((sport) =>
      loadState(() => this.fetchPmc(sport).pipe(map((data) => splitForecast(data))), this.retry$),
    ),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  /** The races to mark; `failed` when they could not be loaded, so the outlook can say so. */
  private readonly goals$: Observable<{ goals: RaceGoal[]; failed: boolean }> = this.athleteId
    ? loadState(() => this.raceGoalService.getAthleteGoals(this.athleteId!), this.retryGoals$).pipe(
        map((s) => ({ goals: s.data ?? [], failed: s.status === 'failed' })),
      )
    : combineLatest([this.raceGoalService.goals$, this.raceGoalService.goalsFailed$]).pipe(
        map(([goals, failed]) => ({ goals, failed })),
      );

  readonly vm$ = combineLatest([this.pmc$, this.goals$, this.range$]).pipe(
    map(([pmc, { goals, failed: goalsFailed }, range]) => {
      if (pmc.status === 'loading') return { status: 'loading' as const };
      if (pmc.status === 'failed') return { status: 'failed' as const };
      const { real, predicted } = pmc.data;
      if (!real.length) return { status: 'empty' as const };
      const plannedDays = predicted.filter((p) => p.dailyTss > 0).length;
      const projection = projectGoal(goals, predicted, this.today);
      const futureDays = projection
        ? Math.min(PROJECTION_DAYS, daysBetween(this.today, projection.date) + 7)
        : DEFAULT_FUTURE_DAYS;
      const visible = [...real.slice(-range), ...predicted.slice(0, futureDays)];
      const markers = raceMarkers(visible, goals);
      const peakAt = this.metricsService.findPeakForm(predicted.slice(0, DEFAULT_FUTURE_DAYS * 2));
      return {
        status: 'ready' as const,
        goalsFailed,
        today: real[real.length - 1],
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

  /** The whole page failed: the races most likely did too. */
  retryAll(): void {
    this.retry$.next();
    this.retryGoals();
  }

  retryGoals(): void {
    if (this.athleteId) this.retryGoals$.next();
    else this.raceGoalService.loadGoals();
  }

  private fetchPmc(sport: PmcSport): Observable<PmcDataPoint[]> {
    const options = { sport, forecastDays: PROJECTION_DAYS };
    const from = addDays(-HISTORY_DAYS);
    return this.athleteId
      ? this.coachService.getAthletePmc(this.athleteId, from, this.today, options)
      : this.metricsService.getPmc(from, this.today, options);
  }
}
