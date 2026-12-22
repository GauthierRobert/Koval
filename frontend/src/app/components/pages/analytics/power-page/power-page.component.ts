import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, Observable, of } from 'rxjs';
import { catchError, map, shareReplay, startWith, switchMap } from 'rxjs/operators';
import {
  AnalyticsService,
  DURATION_LABELS,
  PowerRecord,
  PowerRecordsResult,
} from '../../../../services/analytics.service';
import { pollWhilePending } from './power-pending.util';
import { AuthService } from '../../../../services/auth.service';
import { toDateKey } from '../../../../utils/date.utils';
import { uiLocale } from '../../../../utils/locale.util';
import { ChartPanelSkeletonComponent } from '../../../shared/skeleton/chart-panel-skeleton/chart-panel-skeleton.component';
import { PowerCurvePlotComponent } from './power-curve-plot/power-curve-plot.component';
import { PowerRecordsTableComponent } from './power-records-table/power-records-table.component';
import { FtpSuggestion, PowerInsightsComponent } from './power-insights/power-insights.component';
import {
  fatigueResistance,
  fitCriticalPower,
  ftpFromTwentyMinutes,
  RecordRow,
  recordRows,
  shouldSuggestFtp,
} from './power-profile.utils';

import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';
import { SegmentedComponent, SegmentedOption } from '../../../shared/segmented/segmented.component';
import { PeriodPickerComponent } from '../period-picker/period-picker.component';
import {
  PERIOD_LABEL_KEYS,
  PERIOD_LAST_KEYS,
  PeriodDays,
  periodRange,
} from '../period-picker/period';
import {
  COMPARE_KEYS,
  compareList,
  ComparePeriod,
  compareRange,
} from '../compare-select/compare-period';
import { CompareSelectComponent } from '../compare-select/compare-select.component';
import { PowerTrendsComponent } from './power-trends/power-trends.component';
import { ExplorerLinkComponent } from '../explorer-link/explorer-link.component';

type Unit = 'W' | 'WKG';

const NO_RECORDS: PowerRecordsResult = { records: [], pendingSessions: 0 };

/** First day of the window, today included. */
const periodStart = (days: PeriodDays) => periodRange(days - 1).from;

const formatDay = (date: string | null | undefined) =>
  date
    ? new Date(date + 'T12:00:00').toLocaleDateString(uiLocale(), {
        day: 'numeric',
        month: 'short',
      })
    : '';

/**
 * Power: the best-power curve of a period against the all-time best, the records behind it
 * (selecting a row marks it on the curve) and what the curve implies for FTP, CP and W′.
 */
@Component({
  selector: 'app-power-page',
  standalone: true,
  imports: [
    EmptyStateComponent,
    SegmentedComponent,
    PeriodPickerComponent,
    CompareSelectComponent,
    AsyncPipe,
    RouterLink,
    TranslatePipe,
    ChartPanelSkeletonComponent,
    PowerCurvePlotComponent,
    PowerRecordsTableComponent,
    PowerInsightsComponent,
    PowerTrendsComponent,
    ExplorerLinkComponent,
  ],
  templateUrl: './power-page.component.html',
  styleUrl: './power-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PowerPageComponent {
  private analytics = inject(AnalyticsService);
  private auth = inject(AuthService);

  readonly units: SegmentedOption<Unit>[] = [
    { value: 'W', label: 'POWER.UNIT_WATTS' },
    { value: 'WKG', label: 'W/kg' },
  ];

  private readonly period$ = new BehaviorSubject<PeriodDays>(42);
  private readonly compare$ = new BehaviorSubject<ComparePeriod>('NONE');
  private readonly unit$ = new BehaviorSubject<Unit>('W');
  private readonly selected$ = new BehaviorSubject<number>(1200);

  private readonly today = toDateKey(new Date());

  /**
   * All-time records (from the first ride), `null` while loading. Re-fetched while the
   * backend still analyses rides, so their efforts show up without a reload.
   */
  private readonly allTimeResult$: Observable<PowerRecordsResult | null> = pollWhilePending(() =>
    this.analytics.getPowerRecordsWithStatus(null, this.today),
  ).pipe(
    catchError(() => of(NO_RECORDS)),
    startWith(null),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  private readonly periodRecords$: Observable<PowerRecord[]> = this.period$.pipe(
    switchMap((p) =>
      pollWhilePending(() =>
        this.analytics.getPowerRecordsWithStatus(periodStart(p), this.today),
      ).pipe(
        map((r) => r.records),
        catchError(() => of([] as PowerRecord[])),
      ),
    ),
  );

  /** Bests of the comparison period (empty without one). */
  private readonly compareRecords$: Observable<PowerRecord[]> = combineLatest([
    this.period$,
    this.compare$,
  ]).pipe(
    switchMap(([p, mode]) => {
      const range = compareRange(periodStart(p), this.today, mode);
      if (!range) return of([] as PowerRecord[]);
      return this.analytics.getPowerRecordsWithStatus(range.from, range.to).pipe(
        map((r) => r.records),
        catchError(() => of([] as PowerRecord[])),
        startWith([] as PowerRecord[]),
      );
    }),
  );

  readonly vm$ = combineLatest({
    allResult: this.allTimeResult$,
    period: this.periodRecords$,
    compare: this.compareRecords$,
    compareMode: this.compare$,
    periodId: this.period$,
    unit: this.unit$,
    selected: this.selected$,
    user: this.auth.user$,
  }).pipe(
    map(({ allResult, period, compare, compareMode, periodId, unit, selected, user }) => {
      if (allResult === null) return { loading: true as const, empty: false as const };
      const all = allResult.records;
      const pending = allResult.pendingSessions;
      if (!all.length) return { loading: false as const, empty: true as const, pending };
      const rows = recordRows(all, period);
      const weight = user?.weightKg ?? null;
      const ftp = user?.ftp ?? null;
      const twenty = ftpFromTwentyMinutes(period);
      const suggestion: FtpSuggestion | null =
        twenty && shouldSuggestFtp(twenty.ftp, ftp)
          ? {
              ftp: twenty.ftp,
              twentyMinWatts: twenty.record.watts,
              date: formatDay(twenty.record.date),
            }
          : null;
      return {
        loading: false as const,
        empty: false as const,
        pending,
        all,
        period,
        compare,
        compareMode,
        compareKey: COMPARE_KEYS[compareMode],
        rows,
        periodId,
        periodKey: PERIOD_LAST_KEYS[periodId],
        periodShortKey: PERIOD_LABEL_KEYS[periodId],
        unit,
        weight,
        perKg: unit === 'WKG' && weight ? weight : null,
        ftp,
        selected: all.some((r) => r.durationSeconds === selected)
          ? selected
          : all[all.length - 1].durationSeconds,
        headline:
          this.compareHeadline(compareMode, compare, period) ??
          this.headline(rows, period.length > 0),
        suggestion,
        criticalPower: fitCriticalPower(all),
        fri: fatigueResistance(all),
      };
    }),
  );

  selectPeriod(p: PeriodDays): void {
    this.period$.next(p);
  }

  selectCompare(mode: ComparePeriod): void {
    this.compare$.next(mode);
  }

  selectUnit(u: Unit): void {
    this.unit$.next(u);
  }

  selectDuration(d: number): void {
    this.selected$.next(d);
  }

  /** Stronger or weaker than the compared period, in watts; null without one to compare with. */
  private compareHeadline(
    mode: ComparePeriod,
    before: PowerRecord[],
    now: PowerRecord[],
  ): { key: string; params: Record<string, unknown> }[] | null {
    if (mode === 'NONE' || !now.length) return null;
    const list = compareList(
      before,
      now,
      (d) => DURATION_LABELS[d] ?? `${d}s`,
      (r) => `${Math.round(r.watts)}`,
      ' W',
    );
    return list ? [{ key: `POWER.HEADLINE_VS_${mode}`, params: { list } }] : null;
  }

  /** A translation key and its params summing up the period against the all-time bests. */
  private headline(
    rows: RecordRow[],
    hasPeriod: boolean,
  ): { key: string; params: Record<string, unknown> }[] {
    if (!hasPeriod) return [{ key: 'POWER.HEADLINE_NO_RIDES', params: {} }];
    const out: { key: string; params: Record<string, unknown> }[] = [];
    const fresh = rows.filter((r) => r.isNew);
    if (fresh.length) {
      out.push({
        key: fresh.length === 1 ? 'POWER.HEADLINE_NEW_ONE' : 'POWER.HEADLINE_NEW_MANY',
        params: { count: fresh.length, list: fresh.map((r) => r.label).join(', ') },
      });
    } else {
      const closest = rows
        .filter((r) => r.ratio !== null)
        .reduce<RecordRow | null>((a, b) => (!a || b.ratio! > a.ratio! ? b : a), null);
      if (closest) {
        out.push({
          key: 'POWER.HEADLINE_CLOSEST',
          params: { duration: closest.label, pct: Math.round(closest.ratio! * 100) },
        });
      }
    }
    const sprint = rows.find((r) => r.duration === 5);
    if (sprint?.ratio != null && sprint.ratio < 0.93) {
      out.push({
        key: 'POWER.HEADLINE_SPRINT_OFF',
        params: { pct: Math.round((1 - sprint.ratio) * 100) },
      });
    }
    return out;
  }
}
