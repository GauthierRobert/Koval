import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
} from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AnalysisPanelComponent } from '../analysis-panel/analysis-panel.component';
import { IntervalRow } from '../analysis/intervals';
import { formatElapsed, formatPaceValue } from '../analysis/series';
import { formatFixed } from '../../../shared/format/format.utils';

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

/** A longer list opens on its first rows; the profile above always shows every interval. */
const LONG_LIST = 12;
const FIRST_ROWS = 8;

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
  /** Formatted with its unit: metres in the pool, km otherwise. */
  distance: string | null;
  /** Secondary metrics on one line, for the phone layout. */
  extra: string;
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

  private readonly translate = inject(TranslateService);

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

  /** Indoor rides record no distance: the column is dropped. */
  readonly hasDistance = computed(() => this.rows().some((r) => r.distanceM > 0));

  readonly views = computed<IntervalView[]>(() => {
    const rows = this.rows();
    const power = this.usePower();
    const values = rows.map((r) => (power ? (r.power ?? 0) : (r.speed ?? 0)));
    const max = Math.max(1, ...values);
    const total = rows.reduce((a, r) => a + r.durationSec, 0) || 1;
    const { format, unit } = this.outputFormat(power);
    const cadenceFactor = this.sport() === 'RUNNING' ? 2 : 1;
    const cadenceUnit = this.cadenceUnit();
    return rows.map((row, i) => {
      const v = values[i];
      const cadence = row.cadence != null ? row.cadence * cadenceFactor : null;
      const distance = row.distanceM > 0 ? this.formatDistance(row.distanceM) : null;
      const target = power && row.targetPower ? row.targetPower : null;
      return {
        row,
        heightPct: v > 0 ? Math.max(6, (v / max) * 100) : 4,
        widthPct: (row.durationSec / total) * 100,
        output: v > 0 ? format(v) : null,
        outputUnit: unit,
        target: target ? String(target) : null,
        deltaPct: target && row.power ? Math.round(((row.power - target) / target) * 100) : null,
        cadence,
        distance,
        extra: [
          distance,
          row.hr ? `${row.hr}\u00a0bpm` : null,
          cadence ? `${cadence}\u00a0${cadenceUnit}` : null,
        ]
          .filter(Boolean)
          .join(' · '),
      };
    });
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  readonly expanded = signal(false);
  readonly listed = computed(() => {
    const views = this.views();
    if (this.expanded() || views.length <= LONG_LIST) return views;
    // An interval picked on the profile is never hidden.
    const picked = views.findIndex((v) => v.row.key === this.activeKey());
    return picked >= FIRST_ROWS ? views : views.slice(0, FIRST_ROWS);
  });

  /** The button goes away with the rows it held back: the focus goes on to the first of them. */
  showAll(): void {
    this.expanded.set(true);
    const focusRow = () =>
      this.host.querySelectorAll<HTMLElement>('button.row')[FIRST_ROWS]?.focus();
    afterNextRender({ read: focusRow }, { injector: this.injector });
  }

  /** Name of the main column: what was measured, not "output". */
  readonly outputLabel = computed(() => {
    if (this.usePower()) return 'ANALYSIS.METRIC_POWER';
    return this.sport() === 'CYCLING' ? 'ANALYSIS.METRIC_SPEED' : 'ANALYSIS.METRIC_PACE';
  });

  /** Watts with a power meter; otherwise km/h on the bike, pace on foot or in the water. */
  private outputFormat(power: boolean): { format: (v: number) => string; unit: string } {
    if (power) return { format: (w) => String(Math.round(w)), unit: 'W' };
    switch (this.sport()) {
      case 'CYCLING':
        return { format: (ms) => formatFixed(ms * 3.6, 1), unit: 'km/h' };
      case 'SWIMMING':
        return { format: (ms) => formatPaceValue(100 / ms), unit: '/100m' };
      default:
        return { format: (ms) => formatPaceValue(1000 / ms), unit: '/km' };
    }
  }

  private formatDistance(m: number): string {
    if (this.sport() === 'SWIMMING') return `${Math.round(m)} m`;
    return `${formatFixed(m / 1000, 2)} km`;
  }

  readonly cadenceUnit = computed(() => (this.sport() === 'RUNNING' ? 'spm' : 'rpm'));

  /** A row in words: its cells are bare figures under column titles a button cannot refer to. */
  spoken({ row, output, outputUnit, target, extra }: IntervalView): string {
    const type = this.translate.instant(this.typeKey(row.type));
    const goal = target && this.translate.instant('ANALYSIS.INTERVALS.TARGET', { target });
    return [
      `${row.index}. ${row.label}`,
      row.zoneLabel,
      type,
      formatElapsed(row.durationSec),
      output && `${output} ${outputUnit}`,
      goal,
      extra.replaceAll(' · ', ', '),
    ]
      .filter(Boolean)
      .join(', ');
  }

  setSource(s: 'laps' | 'auto'): void {
    this.choice.set(s);
  }

  typeKey(type: string): string {
    return `ANALYSIS.INTERVALS.TYPE_${KNOWN_TYPES.has(type) ? type : 'INTERVAL'}`;
  }
}
