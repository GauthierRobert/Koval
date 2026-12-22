import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ZoneSystem } from '../../../../services/zone';
import { AnalysisPanelComponent } from '../analysis-panel/analysis-panel.component';
import { ZoneAverages, ZoneDistEntry } from '../analysis/zones';
import { IntensityProfile } from '../analysis/overview';
import { formatElapsed, formatPaceValue } from '../analysis/series';
import { formatPercent } from '../../../../utils/percent.util';
import { formatFixed } from '../../../shared/format/format.utils';
import { PercentTextPipe } from '../../../../utils/percent.pipe';

/**
 * Time in zones: the intensity split (low / moderate / high) on one bar, then one row per zone.
 * Rows are toggles — picked zones are highlighted on the timeline and their averages shown here.
 */
@Component({
  selector: 'app-zones-panel',
  standalone: true,
  imports: [PercentTextPipe, TranslatePipe, AnalysisPanelComponent],
  templateUrl: './zones-panel.component.html',
  styleUrl: './zones-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ZonesPanelComponent {
  readonly zones = input.required<ZoneDistEntry[]>();
  readonly intensity = input<IntensityProfile | null>(null);
  readonly systems = input<ZoneSystem[]>([]);
  /** The athlete's own zones could not be loaded: these are Koval's default ones. */
  readonly systemsFailed = input(false);
  readonly systemId = input<string | null>(null);
  readonly filters = input<Set<string>>(new Set());
  readonly averages = input<ZoneAverages | null>(null);
  readonly sport = input.required<string>();

  readonly retrySystems = output<void>();
  readonly toggled = output<string>();
  readonly cleared = output<void>();
  readonly systemChange = output<string | null>();

  readonly formatElapsed = formatElapsed;

  readonly total = computed(() => this.zones().reduce((a, z) => a + z.seconds, 0));
  private readonly maxSeconds = computed(() => Math.max(1, ...this.zones().map((z) => z.seconds)));

  readonly rows = computed(() =>
    this.zones().map((z) => ({
      ...z,
      /** Bar length relative to the biggest zone, so small zones stay legible. */
      barPct: (z.seconds / this.maxSeconds()) * 100,
      /** Exact share, to one decimal under 1 %. */
      share:
        z.seconds > 0 && z.percentage === 0 ? '<' + formatPercent(1) : formatPercent(z.percentage),
    })),
  );

  readonly hasFilter = computed(() => this.filters().size > 0);
  readonly pickedLabel = computed(() => Array.from(this.filters()).join(' + '));

  readonly averageItems = computed(() => {
    const a = this.averages();
    if (!a) return [];
    const items: { label: string; value: string; unit: string }[] = [];
    if (a.avgPower > 0)
      items.push({ label: 'ANALYSIS.METRIC_POWER', value: `${Math.round(a.avgPower)}`, unit: 'W' });
    if (a.avgSpeedKmh > 0) {
      if (this.sport() === 'CYCLING') {
        items.push({
          label: 'ANALYSIS.METRIC_SPEED',
          value: formatFixed(a.avgSpeedKmh, 1),
          unit: 'km/h',
        });
      } else {
        items.push({
          label: 'ANALYSIS.METRIC_PACE',
          value: formatPaceValue(3600 / a.avgSpeedKmh),
          unit: '/km',
        });
      }
    }
    if (a.avgHR > 0)
      items.push({ label: 'ANALYSIS.METRIC_HR', value: `${Math.round(a.avgHR)}`, unit: 'bpm' });
    if (a.avgCadence > 0) {
      const running = this.sport() === 'RUNNING';
      items.push({
        label: 'ANALYSIS.METRIC_CADENCE',
        value: `${Math.round(a.avgCadence * (running ? 2 : 1))}`,
        unit: running ? 'spm' : 'rpm',
      });
    }
    return items;
  });

  onSystemChange(e: Event): void {
    this.systemChange.emit((e.target as HTMLSelectElement).value || null);
  }
}
