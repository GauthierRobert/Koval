import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import {
  ExplorerChartType,
  ExplorerMetricKey,
  ExplorerSport,
  RaceFilter,
} from '../../../../../services/performance-analytics.service';
import { IconComponent } from '../../../../shared/icon/icon.component';
import {
  SegmentedComponent,
  SegmentedOption,
} from '../../../../shared/segmented/segmented.component';
import { isMetricKey, METRIC_GROUPS } from '../explorer-metrics';
import { ExplorerConfig } from '../explorer-view';

/** Chart type, metrics, sport and race filters of the explorer. Emits the whole new config. */
@Component({
  selector: 'app-explorer-controls',
  standalone: true,
  imports: [TranslatePipe, IconComponent, SegmentedComponent],
  templateUrl: './explorer-controls.component.html',
  styleUrl: './explorer-controls.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExplorerControlsComponent {
  readonly config = input.required<ExplorerConfig>();
  /** Sessions carrying each metric: the ones without any are marked in the menus. */
  readonly counts = input<Partial<Record<ExplorerMetricKey, number>>>({});
  readonly configChange = output<ExplorerConfig>();

  /** Phones only: the sport and race filters are folded behind one button that names them. */
  readonly filtersOpen = signal(false);
  readonly activeFilters = computed(() => {
    const { sports, raceFilter } = this.config();
    return [
      ...this.sports.filter((s) => sports.includes(s.id)).map((s) => s.key),
      ...this.raceFilters.filter((r) => r.id !== 'ALL' && r.id === raceFilter).map((r) => r.key),
    ];
  });

  readonly groups = METRIC_GROUPS;
  readonly chartTypes: SegmentedOption<ExplorerChartType>[] = [
    { value: 'TREND', label: 'EXPLORER.TYPE_TREND' },
    { value: 'SCATTER', label: 'EXPLORER.TYPE_SCATTER' },
    { value: 'DISTRIBUTION', label: 'EXPLORER.TYPE_DISTRIBUTION' },
  ];
  readonly sports: { id: ExplorerSport; key: string }[] = [
    { id: 'CYCLING', key: 'EXPLORER.SPORT_CYCLING' },
    { id: 'RUNNING', key: 'EXPLORER.SPORT_RUNNING' },
    { id: 'SWIMMING', key: 'EXPLORER.SPORT_SWIMMING' },
    { id: 'BRICK', key: 'EXPLORER.SPORT_BRICK' },
  ];
  readonly raceFilters: { id: RaceFilter; key: string }[] = [
    { id: 'ALL', key: 'EXPLORER.RACES_ALL' },
    { id: 'WITHOUT_RACES', key: 'EXPLORER.RACES_WITHOUT' },
    { id: 'RACES_ONLY', key: 'EXPLORER.RACES_ONLY' },
  ];

  private patch(change: Partial<ExplorerConfig>): void {
    this.configChange.emit({ ...this.config(), ...change });
  }

  setType(chartType: ExplorerChartType): void {
    this.patch({ chartType });
  }

  setMetric(value: string): void {
    if (isMetricKey(value)) this.patch({ metric: value });
  }

  setXMetric(value: string): void {
    if (isMetricKey(value)) this.patch({ xMetric: value });
  }

  /** Swaps the axes of a scatter. */
  swapAxes(): void {
    const c = this.config();
    this.patch({ metric: c.xMetric, xMetric: c.metric });
  }

  toggleSport(sport: ExplorerSport): void {
    const current = this.config().sports;
    this.patch({
      sports: current.includes(sport) ? current.filter((s) => s !== sport) : [...current, sport],
    });
  }

  setRaceFilter(value: string): void {
    const match = this.raceFilters.find((r) => r.id === value);
    if (match) this.patch({ raceFilter: match.id });
  }
}
