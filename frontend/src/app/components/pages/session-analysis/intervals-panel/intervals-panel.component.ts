import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AnalysisPanelComponent } from '../analysis-panel/analysis-panel.component';
import { IntervalRow } from '../analysis/intervals';
import { formatElapsed, formatPaceValue } from '../analysis/series';

const KNOWN_TYPES = new Set([
  'WARMUP',
  'INTERVAL',
  'STEADY',
  'RAMP',
  'FREE',
  'COOLDOWN',
  'REST',
  'ZONE',
]);

interface IntervalView {
  row: IntervalRow;
  /** Bar height in the profile, 0–100 (relative to the strongest interval). */
  heightPct: number;
  widthPct: number;
  output: string | null;
  outputUnit: string;
  target: string | null;
  /** Actual vs target, in % (power only). */
  deltaPct: number | null;
  /** rpm, or spm for running (FIT stores one leg's cadence). */
  cadence: number | null;
}

/**
 * Intervals: the session's laps / planned blocks (or auto-detected steady segments) as a
 * profile — width is duration, height is output — and as a list. Picking either pins the
 * interval on the timeline.
 */
@Component({
  selector: 'app-intervals-panel',
  standalone: true,
  imports: [TranslatePipe, AnalysisPanelComponent],
  templateUrl: './intervals-panel.component.html',
  styleUrl: './intervals-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IntervalsPanelComponent {
  readonly laps = input<IntervalRow[]>([]);
  readonly autoSegments = input<IntervalRow[]>([]);
  readonly sport = input.required<string>();
  readonly ftp = input<number | null>(null);
  readonly activeKey = input<string | null>(null);
  readonly pinned = output<IntervalRow>();

  private readonly choice = signal<'laps' | 'auto' | null>(null);
  readonly formatElapsed = formatElapsed;

  readonly source = computed(() => {
    const c = this.choice();
    if (c === 'auto' && this.autoSegments().length) return 'auto';
    if (c === 'laps' && this.laps().length) return 'laps';
    return this.laps().length ? 'laps' : 'auto';
  });

  readonly rows = computed(() => (this.source() === 'laps' ? this.laps() : this.autoSegments()));

  /** Power for rides with a power meter, pace otherwise. */
  private readonly usePower = computed(() => this.rows().some((r) => r.power != null));

  readonly views = computed<IntervalView[]>(() => {
    const rows = this.rows();
    const power = this.usePower();
    const values = rows.map((r) => (power ? (r.power ?? 0) : (r.speed ?? 0)));
    const max = Math.max(1, ...values);
    const total = rows.reduce((a, r) => a + r.durationSec, 0) || 1;
    const { format, unit } = this.outputFormat(power);
    const cadenceFactor = this.sport() === 'RUNNING' ? 2 : 1;
    return rows.map((row, i) => {
      const v = values[i];
      const target = power && row.targetPower ? row.targetPower : null;
      return {
        row,
        heightPct: v > 0 ? Math.max(6, (v / max) * 100) : 4,
        widthPct: (row.durationSec / total) * 100,
        output: v > 0 ? format(v) : null,
        outputUnit: unit,
        target: target ? String(target) : null,
        deltaPct: target && row.power ? Math.round(((row.power - target) / target) * 100) : null,
        cadence: row.cadence != null ? row.cadence * cadenceFactor : null,
      };
    });
  });

  /** Watts with a power meter; otherwise km/h on the bike, pace on foot or in the water. */
  private outputFormat(power: boolean): { format: (v: number) => string; unit: string } {
    if (power) return { format: (w) => String(Math.round(w)), unit: 'W' };
    switch (this.sport()) {
      case 'CYCLING':
        return { format: (ms) => (ms * 3.6).toFixed(1), unit: 'km/h' };
      case 'SWIMMING':
        return { format: (ms) => formatPaceValue(100 / ms), unit: '/100m' };
      default:
        return { format: (ms) => formatPaceValue(1000 / ms), unit: '/km' };
    }
  }

  readonly cadenceUnit = computed(() => (this.sport() === 'RUNNING' ? 'spm' : 'rpm'));

  setSource(s: 'laps' | 'auto'): void {
    this.choice.set(s);
  }

  typeKey(type: string): string {
    return `ANALYSIS.INTERVALS.TYPE_${KNOWN_TYPES.has(type) ? type : 'INTERVAL'}`;
  }
}
