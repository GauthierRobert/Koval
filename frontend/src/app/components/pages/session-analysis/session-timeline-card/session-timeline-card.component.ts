import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { FitRecord } from '../../../../services/metrics.service';
import { ChartPanelSkeletonComponent } from '../../../shared/skeleton/chart-panel-skeleton/chart-panel-skeleton.component';
import { METRIC_ORDER, MetricKey, SessionSeries } from '../analysis/series';
import { IntervalRow } from '../analysis/intervals';
import { IndexRange, SessionChartComponent } from '../session-chart/session-chart.component';
import { metricLabel } from '../session-chart/chart-readout';
import {
  RibbonSource,
  TimelineDisplayMenuComponent,
  XMode,
} from './timeline-display-menu.component';

import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';

export interface TimelineFit {
  loading: boolean;
  error: boolean;
  records: FitRecord[];
}

const SMOOTHING_STEPS = [0, 5, 30] as const;

/**
 * The timeline card: title and the display menu, then the session chart (whose pinned readout
 * holds the metric switches).
 * Owns only view preferences (which lanes, smoothing, x axis, which segments in the ribbon);
 * all data comes from the page store.
 */
@Component({
  selector: 'app-session-timeline-card',
  standalone: true,
  imports: [
    EmptyStateComponent,
    LoadErrorComponent,
    TranslatePipe,
    SessionChartComponent,
    ChartPanelSkeletonComponent,
    TimelineDisplayMenuComponent,
  ],
  templateUrl: './session-timeline-card.component.html',
  styleUrl: './session-timeline-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionTimelineCardComponent {
  readonly fit = input.required<TimelineFit>();
  readonly series = input<SessionSeries | null>(null);
  readonly sport = input.required<string>();
  readonly ftp = input<number | null>(null);
  readonly laps = input<IntervalRow[]>([]);
  readonly autoSegments = input<IntervalRow[]>([]);
  readonly zoneColor = input<((v: number) => string) | null>(null);
  readonly zoneLane = input<MetricKey | null>(null);
  readonly zoneMask = input<Float32Array | null>(null);
  readonly zoneActive = input<((v: number) => boolean) | null>(null);
  readonly highlight = input<IndexRange | null>(null);
  readonly hoverIdx = input<number | null>(null);

  /** The recording could not be loaded: ask again. */
  readonly retry = output<void>();
  readonly hoverIdxChange = output<number | null>();
  readonly selectionChange = output<IndexRange | null>();

  readonly smoothingSteps = SMOOTHING_STEPS;
  readonly smoothing = signal<number>(5);
  readonly xMode = signal<XMode>('time');
  private readonly hidden = signal<Set<MetricKey>>(new Set(['cadence']));
  private readonly ribbonChoice = signal<RibbonSource | null>(null);

  /** Metrics this session actually recorded, in display order. */
  readonly available = computed(() => {
    const s = this.series();
    if (!s) return [];
    return METRIC_ORDER.filter((k) => !!s.metrics[k]).map((key) => ({
      key,
      label: metricLabel(key, s.paceMode),
    }));
  });

  readonly visible = computed(() =>
    this.available()
      .map((m) => m.key)
      .filter((k) => !this.hidden().has(k)),
  );

  readonly ribbonSource = computed<RibbonSource>(() => {
    const choice = this.ribbonChoice();
    if (choice === 'laps' && this.laps().length) return 'laps';
    if (choice === 'auto' && this.autoSegments().length) return 'auto';
    if (choice === 'off') return 'off';
    return this.laps().length ? 'laps' : 'off';
  });

  readonly segments = computed(() => {
    switch (this.ribbonSource()) {
      case 'laps':
        return this.laps();
      case 'auto':
        return this.autoSegments();
      default:
        return [];
    }
  });

  readonly hasData = computed(() => {
    const f = this.fit();
    return !f.loading && !f.error && f.records.length > 0 && !!this.series();
  });

  constructor() {
    // Running and swimming read better against distance; rides against time.
    effect(() => {
      const sport = this.sport();
      untracked(() => this.xMode.set(sport === 'RUNNING' ? 'distance' : 'time'));
    });
  }

  toggleMetric(key: MetricKey): void {
    const next = new Set(this.hidden());
    if (next.has(key)) next.delete(key);
    else if (this.visible().length > 1) next.add(key);
    this.hidden.set(next);
  }

  setRibbon(source: RibbonSource): void {
    this.ribbonChoice.set(source);
  }
}
