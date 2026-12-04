import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  inject,
  Input,
  Output,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { FitRecord } from '../../../../services/metrics.service';
import { SportType, ZoneBlock } from '../../../../services/zone';
import { ZoneClassificationService } from '../../../../services/zone-classification.service';
import { BlockSummary } from '../../../../services/workout-execution.service';
import { FitTimeseriesChartComponent } from '../fit-timeseries-chart/fit-timeseries-chart.component';
import { SelectionStats } from '../fit-timeseries-chart/fit-timeseries-chart.utils';
import {
  MetricToggleKey,
  MetricTogglesComponent,
} from '../metric-toggles/metric-toggles.component';
import { ZoneFilterChipsComponent } from '../../../shared/zone-filter-chips/zone-filter-chips.component';
import { ChartPanelSkeletonComponent } from '../../../shared/skeleton/chart-panel-skeleton/chart-panel-skeleton.component';
import {
  syntheticBarHeightPct,
  syntheticBarWidthPct,
  syntheticMaxPower,
  syntheticTotalDuration,
} from '../session-analysis.utils';

export interface MetricFlags {
  sportType: string;
  hasPower: boolean;
  hasSpeed: boolean;
  hasCadence: boolean;
  hasDrift: boolean;
}

/**
 * The session timeline: stacked power / speed / HR / cadence / drift / elevation chart with its
 * toolbar (zone chips, metric toggles, block overlay mode, smoothing). Falls back to a block bar
 * chart when the session has planned blocks but no FIT, or to an empty state.
 */
@Component({
  selector: 'app-session-timeline-card',
  standalone: true,
  imports: [
    TranslateModule,
    FitTimeseriesChartComponent,
    MetricTogglesComponent,
    ZoneFilterChipsComponent,
    ChartPanelSkeletonComponent,
  ],
  templateUrl: './session-timeline-card.component.html',
  styleUrl: './session-timeline-card.component.css',
  host: { class: 'glass' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionTimelineCardComponent {
  private zoneCls = inject(ZoneClassificationService);

  @Input({ required: true }) fit!: { loading: boolean; error: boolean; records: FitRecord[] };
  @Input({ required: true }) sportType = 'CYCLING';
  @Input() ftp: number | null = null;
  @Input() displayBlocks: BlockSummary[] = [];
  @Input() blockColors: string[] = [];
  @Input() zoneBlocks: ZoneBlock[] = [];
  @Input() zoneChips: { label: string; color: string }[] = [];
  @Input() zoneFilters: Set<string> = new Set();
  @Input() metricFlags: MetricFlags | null = null;
  @Input() blockView: 'planned' | 'interpolated' = 'interpolated';
  @Input() smoothFactor = 10;
  @Input() highlightRange: { startIdx: number; endIdx: number } | null = null;
  @Input() hoverIdx: number | null = null;

  @Output() blockViewChange = new EventEmitter<'planned' | 'interpolated'>();
  @Output() smoothFactorChange = new EventEmitter<number>();
  @Output() zoneToggled = new EventEmitter<string>();
  @Output() zonesCleared = new EventEmitter<void>();
  @Output() hoverIdxChange = new EventEmitter<number | null>();
  @Output() selectionStatsChange = new EventEmitter<SelectionStats | null>();

  /** Block overlay on/off, set via the Raw / Laps / Interpolated control. */
  showBlocks = true;

  /** Mobile-only: zone + graph filters are collapsed into a dropdown menu. */
  filtersMenuOpen = false;

  // Metric visibility — plain UI state flipped from template events (OnPush re-renders).
  showPrimary = true;
  showHR = true;
  showCadence = false;
  showSpeed = true;
  showDrift = true;

  toggleMetric(key: MetricToggleKey): void {
    this[key] = !this[key];
  }

  /** Single 3-way block control: Raw (overlay off), Laps (planned/lap blocks), Interpolated (zone blocks). */
  setBlockMode(mode: 'raw' | 'laps' | 'interpolated'): void {
    if (mode === 'raw') {
      this.showBlocks = false;
      return;
    }
    this.showBlocks = true;
    this.blockViewChange.emit(mode === 'interpolated' ? 'interpolated' : 'planned');
  }

  syntheticMaxPower = syntheticMaxPower;
  syntheticTotalDuration = syntheticTotalDuration;
  syntheticBarWidthPct = syntheticBarWidthPct;
  syntheticBarHeightPct = syntheticBarHeightPct;

  syntheticBarColor(block: BlockSummary, ftp: number | null): string {
    const v = block.actualPower || block.targetPower || 0;
    if (!ftp || ftp <= 0) return 'var(--accent-color)';
    return this.zoneCls.intensityToColor((v / ftp) * 100, this.sportType as SportType);
  }
}
