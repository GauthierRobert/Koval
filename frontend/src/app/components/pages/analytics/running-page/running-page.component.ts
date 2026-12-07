import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, Observable, of } from 'rxjs';
import { catchError, map, shareReplay, startWith, switchMap, tap } from 'rxjs/operators';
import {
  AerobicTrend,
  PaceProfile,
  RunningAnalyticsService,
} from '../../../../services/running-analytics.service';
import { AuthService } from '../../../../services/auth.service';
import { toDateKey } from '../../../../utils/date.utils';
import { ChartPanelSkeletonComponent } from '../../../shared/skeleton/chart-panel-skeleton/chart-panel-skeleton.component';
import { PaceCurvePlotComponent } from './pace-curve-plot/pace-curve-plot.component';
import { ApplyState, PaceInsightsComponent } from './pace-insights/pace-insights.component';
import { AerobicTrendChartComponent } from './aerobic-trend-chart/aerobic-trend-chart.component';
import { AerobicSummaryComponent } from './aerobic-summary/aerobic-summary.component';
import { aerobicHeadline, paceHeadline, paceRows } from './running.utils';

import { IconComponent } from '../../../shared/icon/icon.component';
import { ExplorerLinkComponent } from '../explorer-link/explorer-link.component';

type Period = 'W6' | 'W12' | 'W24';

const WEEKS: Record<Period, number> = { W6: 6, W12: 12, W24: 24 };

const rangeOf = (p: Period) => {
  const from = new Date();
  from.setDate(from.getDate() - WEEKS[p] * 7 + 1);
  return { from: toDateKey(from), to: toDateKey(new Date()) };
};

/** `null` while loading, `'error'` when the request failed (the interceptor shows a toast). */
type Load<T> = T | null | 'error';

function load<T>(source: Observable<T>): Observable<Load<T>> {
  return source.pipe(
    catchError(() => of('error' as const)),
    startWith(null),
  );
}

/**
 * Running: two sections on one scrolling page. Pace — best efforts of the period against the
 * all-time ones, critical speed (≈ threshold pace, saved in one click) and race predictions.
 * Aerobic fitness — the efficiency of steady easy runs over time and their decoupling.
 */
@Component({
  selector: 'app-running-page',
  standalone: true,
  imports: [
    IconComponent,
    AsyncPipe,
    RouterLink,
    TranslatePipe,
    ChartPanelSkeletonComponent,
    PaceCurvePlotComponent,
    PaceInsightsComponent,
    AerobicTrendChartComponent,
    AerobicSummaryComponent,
    ExplorerLinkComponent,
  ],
  templateUrl: './running-page.component.html',
  styleUrl: './running-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunningPageComponent {
  private readonly running = inject(RunningAnalyticsService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  readonly periods: { id: Period; key: string }[] = [
    { id: 'W6', key: 'RUNNING.PERIOD_W6' },
    { id: 'W12', key: 'RUNNING.PERIOD_W12' },
    { id: 'W24', key: 'RUNNING.PERIOD_W24' },
  ];

  private readonly period$ = new BehaviorSubject<Period>('W12');
  private readonly reload$ = new BehaviorSubject<void>(undefined);
  private readonly selected$ = new BehaviorSubject<number>(1200);
  private readonly applyState$ = new BehaviorSubject<ApplyState>('idle');

  private readonly range$ = this.period$.pipe(
    map(rangeOf),
    tap(() => this.applyState$.next('idle')),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  private readonly pace$: Observable<Load<PaceProfile>> = combineLatest([
    this.range$,
    this.reload$,
  ]).pipe(switchMap(([r]) => load(this.running.getPaceProfile(r.from, r.to))));

  private readonly aerobic$: Observable<Load<AerobicTrend>> = this.range$.pipe(
    switchMap((r) => load(this.running.getAerobicTrend(r.from, r.to))),
  );

  readonly vm$ = combineLatest({
    pace: this.pace$,
    aerobic: this.aerobic$,
    periodId: this.period$,
    selected: this.selected$,
    applyState: this.applyState$,
  }).pipe(
    map(({ pace, aerobic, periodId, selected, applyState }) => {
      const paceData = pace && pace !== 'error' ? pace : null;
      const rows = paceData ? paceRows(paceData.allTime, paceData.period) : [];
      return {
        periodId,
        periodKey: this.periods.find((p) => p.id === periodId)!.key,
        paceLoading: pace === null,
        aerobicLoading: aerobic === null,
        // No run with a usable file at all: one empty state for the whole page.
        empty: !!paceData && !paceData.allTime.length,
        pace: paceData,
        paceHeadline: paceData ? paceHeadline(rows, paceData.runCount) : null,
        selected: paceData?.allTime.some((r) => r.durationSeconds === selected)
          ? selected
          : (paceData?.allTime[paceData.allTime.length - 1]?.durationSeconds ?? null),
        aerobic: aerobic && aerobic !== 'error' ? aerobic : null,
        aerobicHeadline: aerobic && aerobic !== 'error' ? aerobicHeadline(aerobic) : null,
        applyState,
      };
    }),
  );

  selectPeriod(p: Period): void {
    this.period$.next(p);
  }

  selectDuration(d: number): void {
    this.selected$.next(d);
  }

  /** Save the period's critical-speed pace as threshold pace, then refresh what depends on it. */
  applyThreshold(): void {
    const { from, to } = rangeOf(this.period$.value);
    this.applyState$.next('saving');
    this.running
      .applyThresholdPace(from, to)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.applyState$.next('saved');
          this.auth.refreshUser();
          this.reload$.next();
        },
        error: () => this.applyState$.next('error'),
      });
  }
}
