import { ChangeDetectionStrategy, Component, Input, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, Observable, combineLatest, of } from 'rxjs';
import { catchError, map, shareReplay, switchMap } from 'rxjs/operators';
import { ComparisonSessionEntry } from '../../../../services/session-comparison.service';
import { AuthService } from '../../../../services/auth.service';
import { ZoneService } from '../../../../services/zone.service';
import { ZoneClassificationService } from '../../../../services/zone-classification.service';
import { SportType, ZoneSystem } from '../../../../services/zone';
import {
  ZoneChip,
  ZoneFilterChipsComponent,
} from '../../../shared/zone-filter-chips/zone-filter-chips.component';
import {
  MetricToggleKey,
  MetricTogglesComponent,
} from '../../session-analysis/metric-toggles/metric-toggles.component';
import { SESSION_COLORS, SESSION_LETTERS } from '../comparison.utils';
import { ComparisonSessionChartComponent } from '../comparison-session-chart/comparison-session-chart.component';
import { BlockMode, ChartDisplay, DEFAULT_CHART_DISPLAY, ResolvedZones } from './chart-display';

import { IconComponent } from '../../../shared/icon/icon.component';

type Layout = 'stack' | 'grid';

/**
 * Timeline tab: one chart per session, all driven by the same display settings (metrics, zone
 * overlay, zone filter) so the shapes can be compared at a glance.
 */
@Component({
  selector: 'app-comparison-timeline',
  standalone: true,
  imports: [
    IconComponent,
    AsyncPipe,
    TranslatePipe,
    ZoneFilterChipsComponent,
    MetricTogglesComponent,
    ComparisonSessionChartComponent,
  ],
  templateUrl: './comparison-timeline.component.html',
  styleUrls: ['../../session-analysis/metric-colors.css', './comparison-timeline.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparisonTimelineComponent {
  @Input({ required: true }) sessions: ComparisonSessionEntry[] = [];
  @Input({ required: true }) set sportType(v: string) {
    this.sport$.next(v);
  }
  get sportType(): string {
    return this.sport$.value;
  }

  private authService = inject(AuthService);
  private zoneService = inject(ZoneService);
  private zoneCls = inject(ZoneClassificationService);

  private sport$ = new BehaviorSubject<string>('CYCLING');
  readonly display$ = new BehaviorSubject<ChartDisplay>(DEFAULT_CHART_DISPLAY);
  readonly layout$ = new BehaviorSubject<Layout>('stack');
  readonly blockModes: { mode: BlockMode; key: string }[] = [
    { mode: 'raw', key: 'SESSION_COMPARE.OVERLAY_NONE' },
    { mode: 'laps', key: 'SESSION_COMPARE.OVERLAY_LAPS' },
    { mode: 'interpolated', key: 'SESSION_COMPARE.OVERLAY_ZONES' },
  ];
  optionsOpen = false;

  readonly zones$: Observable<ResolvedZones | null> = this.sport$.pipe(
    switchMap((sport) =>
      combineLatest([
        this.authService.user$,
        this.zoneService.getMyZoneSystems().pipe(catchError(() => of<ZoneSystem[]>([]))),
      ]).pipe(
        map(([user, systems]) =>
          this.zoneCls.resolveZonesAndReference(
            sport as SportType,
            user,
            null,
            systems.filter((s) => s.sportType === sport),
          ),
        ),
      ),
    ),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  readonly zoneChips$: Observable<ZoneChip[]> = this.zones$.pipe(
    map((z) =>
      z
        ? z.zones.map((zone, i) => ({
            label: zone.label,
            color: this.zoneCls.getZoneColor(i, z.zones, this.sportType as SportType),
          }))
        : [],
    ),
  );

  readonly letters = SESSION_LETTERS;
  readonly colors = SESSION_COLORS;

  private patch(change: Partial<ChartDisplay>): void {
    this.display$.next({ ...this.display$.value, ...change });
  }

  toggleMetric(key: MetricToggleKey): void {
    this.patch({ [key]: !this.display$.value[key] });
  }

  setBlockMode(blockMode: BlockMode): void {
    this.patch({ blockMode });
  }

  setSmooth(smoothFactor: number): void {
    this.patch({ smoothFactor });
  }

  toggleZone(label: string): void {
    const zoneFilters = new Set(this.display$.value.zoneFilters);
    if (zoneFilters.has(label)) zoneFilters.delete(label);
    else zoneFilters.add(label);
    this.patch({ zoneFilters });
  }

  clearZones(): void {
    this.patch({ zoneFilters: new Set() });
  }

  setLayout(layout: Layout): void {
    this.layout$.next(layout);
  }
}
