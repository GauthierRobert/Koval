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
  PaceRecord,
  RunningAnalyticsService,
} from '../../../../services/running-analytics.service';
import { AuthService } from '../../../../services/auth.service';
import { ChartPanelSkeletonComponent } from '../../../shared/skeleton/chart-panel-skeleton/chart-panel-skeleton.component';
import { PaceCurvePlotComponent } from './pace-curve-plot/pace-curve-plot.component';
import { ApplyState, PaceInsightsComponent } from './pace-insights/pace-insights.component';
import { AerobicTrendChartComponent } from './aerobic-trend-chart/aerobic-trend-chart.component';
import { AerobicSummaryComponent } from './aerobic-summary/aerobic-summary.component';
import {
  aerobicHeadline,
  durationLabel,
  formatPace,
  Headline,
  paceHeadline,
  paceRows,
} from './running.utils';

import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';
import { PeriodPickerComponent } from '../period-picker/period-picker.component';
import { PERIOD_LAST_KEYS, PeriodDays, periodRange } from '../period-picker/period';
import {
  COMPARE_KEYS,
  compareList,
  ComparePeriod,
  compareRange,
} from '../compare-select/compare-period';
import { CompareSelectComponent } from '../compare-select/compare-select.component';
import { ExplorerLinkComponent } from '../explorer-link/explorer-link.component';

/** The window ending today, today included. */
const rangeOf = (days: PeriodDays) => periodRange(days - 1);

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
    EmptyStateComponent,
    PeriodPickerComponent,
    CompareSelectComponent,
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

  readonly periods: readonly PeriodDays[] = [42, 90, 182];

  private readonly period$ = new BehaviorSubject<PeriodDays>(90);
  private readonly compare$ = new BehaviorSubject<ComparePeriod>('NONE');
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

  /** Bests of the comparison period (empty without one). */
  private readonly compareRecords$: Observable<PaceRecord[]> = combineLatest([
    this.range$,
    this.compare$,
  ]).pipe(
    switchMap(([r, mode]) => {
      const range = compareRange(r.from, r.to, mode);
      if (!range) return of([]);
      return this.running.getPaceProfile(range.from, range.to).pipe(
        map((p) => p.period),
        catchError(() => of([] as PaceRecord[])),
        startWith([] as PaceRecord[]),
      );
    }),
  );

  private readonly aerobic$: Observable<Load<AerobicTrend>> = this.range$.pipe(
    switchMap((r) => load(this.running.getAerobicTrend(r.from, r.to))),
  );

  readonly vm$ = combineLatest({
    pace: this.pace$,
    aerobic: this.aerobic$,
    compare: this.compareRecords$,
    compareMode: this.compare$,
    periodId: this.period$,
    selected: this.selected$,
    applyState: this.applyState$,
  }).pipe(
    map(({ pace, aerobic, compare, compareMode, periodId, selected, applyState }) => {
      const paceData = pace && pace !== 'error' ? pace : null;
      const rows = paceData ? paceRows(paceData.allTime, paceData.period) : [];
      return {
        periodId,
        periodKey: PERIOD_LAST_KEYS[periodId],
        paceLoading: pace === null,
        aerobicLoading: aerobic === null,
        // No run with a usable file at all: one empty state for the whole page.
        empty: !!paceData && !paceData.allTime.length,
        pace: paceData,
        compare,
        compareMode,
        compareKey: COMPARE_KEYS[compareMode],
        paceHeadline: paceData
          ? (this.compareHeadline(compareMode, compare, paceData.period) ??
            paceHeadline(rows, paceData.runCount))
          : null,
        selected: paceData?.allTime.some((r) => r.durationSeconds === selected)
          ? selected
          : (paceData?.allTime[paceData.allTime.length - 1]?.durationSeconds ?? null),
        aerobic: aerobic && aerobic !== 'error' ? aerobic : null,
        aerobicHeadline: aerobic && aerobic !== 'error' ? aerobicHeadline(aerobic) : null,
        applyState,
      };
    }),
  );

  selectPeriod(p: PeriodDays): void {
    this.period$.next(p);
  }

  selectCompare(mode: ComparePeriod): void {
    this.compare$.next(mode);
  }

  selectDuration(d: number): void {
    this.selected$.next(d);
  }

  /** Faster or slower than the compared period; null without one to compare with. */
  private compareHeadline(
    mode: ComparePeriod,
    before: PaceRecord[],
    now: PaceRecord[],
  ): Headline | null {
    if (mode === 'NONE') return null;
    const list = compareList(
      before,
      now,
      durationLabel,
      (r) => formatPace(r.paceSecondsPerKm),
      '/km',
    );
    return list ? { key: `POWER.HEADLINE_VS_${mode}`, params: { list } } : null;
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
