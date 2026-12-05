import { ChangeDetectionStrategy, Component, inject, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, Observable, combineLatest, of } from 'rxjs';
import {
  catchError,
  distinctUntilChanged,
  map,
  shareReplay,
  startWith,
  switchMap,
} from 'rxjs/operators';
import {
  SavedSession,
  sessionDistanceMeters,
  sessionMovingSeconds,
} from '../../../../services/history.service';
import { AuthService } from '../../../../services/auth.service';
import { FitRecord, MetricsService } from '../../../../services/metrics.service';
import { ZoneClassificationService } from '../../../../services/zone-classification.service';
import { ZoneInterpolationService } from '../../../../services/zone-interpolation.service';
import { SportType, ZoneBlock } from '../../../../services/zone';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { FitTimeseriesChartComponent } from '../../session-analysis/fit-timeseries-chart/fit-timeseries-chart.component';
import { formatPaceWithUnit, formatTrainingDuration } from '../../../shared/format/format.utils';
import { sportMeta } from '../../../../models/sport.registry';
import { uiLocale } from '../../../../utils/locale.util';

interface ChartData {
  records: FitRecord[];
  zoneBlocks: ZoneBlock[];
  sportType: SportType;
  ftp: number | null;
  /** Main series (power / pace) has data; otherwise the chart falls back to heart rate. */
  showPrimary: boolean;
  showHR: boolean;
}

export interface ActivityStat {
  labelKey: string;
  value: string;
  unit?: string;
}

const SMOOTH_FACTOR = 10;

@Component({
  selector: 'app-last-activity-card',
  standalone: true,
  imports: [CommonModule, TranslatePipe, SportIconComponent, FitTimeseriesChartComponent],
  templateUrl: './last-activity-card.component.html',
  styleUrl: './last-activity-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LastActivityCardComponent {
  private router = inject(Router);
  private metricsService = inject(MetricsService);
  private authService = inject(AuthService);
  private zoneCls = inject(ZoneClassificationService);
  private zoneInterp = inject(ZoneInterpolationService);

  private sessionSubject = new BehaviorSubject<SavedSession | null>(null);

  @Input() set session(value: SavedSession | null) {
    this.sessionSubject.next(value ?? null);
  }
  get session(): SavedSession | null {
    return this.sessionSubject.value;
  }

  session$: Observable<SavedSession | null> = this.sessionSubject.asObservable();

  /** FIT records of the session; null while they load. */
  private records$: Observable<FitRecord[] | null> = this.sessionSubject.pipe(
    distinctUntilChanged((a, b) => a?.fitFileId === b?.fitFileId && a?.id === b?.id),
    switchMap((s) => {
      if (!s?.fitFileId) return of([] as FitRecord[]);
      return this.metricsService.getCachedFitRecords(s.id).pipe(
        catchError(() => of([] as FitRecord[])),
        startWith(null),
      );
    }),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  chartLoading$: Observable<boolean> = this.records$.pipe(map((records) => records === null));

  chart$: Observable<ChartData | null> = combineLatest([
    this.sessionSubject,
    this.records$,
    this.authService.user$,
  ]).pipe(
    map(([session, records, user]) => {
      if (!session || !records?.length) return null;
      const sport = this.resolveSport(session.sportType);
      const showPrimary = hasPrimarySeries(records, sport);
      const showHR = !showPrimary && records.some((r) => r.heartRate > 0);
      if (!showPrimary && !showHR) return null;
      const ref = sportMeta(sport).resolveThreshold(user);
      const ftp = user?.ftp ?? null;
      const base = { records, sportType: sport, ftp, showPrimary, showHR };
      if (!ref || !showPrimary) return { ...base, zoneBlocks: [] as ZoneBlock[] };
      const zones = this.zoneCls.defaultZonesBySport[sport];
      const zoneBlocks = this.zoneInterp.computeZoneBlocks(
        records,
        zones,
        ref,
        sport,
        SMOOTH_FACTOR,
      );
      return { ...base, zoneBlocks };
    }),
  );

  stats$: Observable<ActivityStat[]> = this.sessionSubject.pipe(
    map((s) => (s ? buildActivityStats(s) : [])),
  );

  formatDate(date: Date): string {
    return new Date(date).toLocaleDateString(uiLocale(), { month: 'short', day: 'numeric' });
  }

  sportColor(sport: string): string {
    return sportMeta(sport).color;
  }

  openAnalysis(session: SavedSession): void {
    this.router.navigate(['/history', session.id]);
  }

  private resolveSport(sport: SavedSession['sportType']): SportType {
    return sport === 'RUNNING' || sport === 'SWIMMING' ? sport : 'CYCLING';
  }
}

/** True when the chart's main panel would draw something: power for rides, speed otherwise. */
function hasPrimarySeries(records: FitRecord[], sport: SportType): boolean {
  if (sport === 'CYCLING') return records.some((r) => r.power > 0 || r.speed > 0);
  return records.some((r) => r.speed > 0);
}

/** Headline numbers for the card, sport-aware; metrics the session lacks are left out. */
export function buildActivityStats(s: SavedSession): ActivityStat[] {
  const seconds = sessionMovingSeconds(s);
  const meters = sessionDistanceMeters(s);
  const stats: ActivityStat[] = [
    { labelKey: 'DASHBOARD.STATS_DURATION', value: formatTrainingDuration(seconds) },
  ];
  if (meters > 0) {
    stats.push(
      s.sportType === 'SWIMMING'
        ? { labelKey: 'DASHBOARD.STATS_DISTANCE', value: `${Math.round(meters)}`, unit: 'm' }
        : { labelKey: 'DASHBOARD.STATS_DISTANCE', value: (meters / 1000).toFixed(1), unit: 'km' },
    );
  }
  if (s.sportType === 'RUNNING' || s.sportType === 'SWIMMING') {
    if (meters > 0 && seconds > 0) {
      const per = s.sportType === 'SWIMMING' ? 100 : 1000;
      const pace = formatPaceWithUnit((seconds / meters) * per, s.sportType);
      const [value, unit] = pace.split('/');
      stats.push({ labelKey: 'DASHBOARD.STATS_AVG_PACE', value, unit: `/${unit}` });
    }
  } else if (s.avgPower > 0) {
    stats.push({
      labelKey: 'DASHBOARD.STATS_AVG_POWER',
      value: `${Math.round(s.avgPower)}`,
      unit: 'W',
    });
  } else if (meters > 0 && seconds > 0) {
    stats.push({
      labelKey: 'DASHBOARD.STATS_AVG_SPEED',
      value: ((meters / seconds) * 3.6).toFixed(1),
      unit: 'km/h',
    });
  }
  if (s.avgHR > 0) {
    stats.push({
      labelKey: 'DASHBOARD.STATS_AVG_HR',
      value: `${Math.round(s.avgHR)}`,
      unit: 'bpm',
    });
  }
  if (s.tss) {
    stats.push({ labelKey: 'DASHBOARD.STATS_TSS', value: `${Math.round(s.tss)}` });
  }
  return stats;
}
