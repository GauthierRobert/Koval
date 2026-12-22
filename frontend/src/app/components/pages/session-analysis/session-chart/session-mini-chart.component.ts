import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { elementWidth } from '../analysis/use-width';
import {
  bucketColumns,
  formatElapsed,
  METRIC_ORDER,
  MetricKey,
  nearestIndex,
  SessionSeries,
  smoothSeries,
} from '../analysis/series';
import { axisTicks, layoutLanes, primaryLane } from './chart-layout';
import { BaseFrame, OverlayFrame, PlotBox, themePalette } from './chart-renderer';
import { PointerCallbacks } from './chart-pointer';
import { chartKey } from './chart-keys';
import { ChartPlotComponent, PlotLabel, PlotReader } from './chart-plot.component';
import { hoverItems, metricLabel } from './chart-readout';
import { formatFixed } from '../../../shared/format/format.utils';

const AXIS_H = 26;
const PLOT_TOP = 6;

/**
 * The session timeline reduced to one lane, for cards: the primary metric (power, else speed /
 * pace, else heart rate) drawn by the same renderer as the analysis page (zone colours, axes,
 * FTP line), with a cursor and its value on hover. No zoom, selection or metric switches.
 */
@Component({
  selector: 'app-session-mini-chart',
  standalone: true,
  imports: [ChartPlotComponent],
  templateUrl: './session-mini-chart.component.html',
  styleUrls: ['../metric-colors.css', './session-mini-chart.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionMiniChartComponent {
  readonly series = input.required<SessionSeries>();
  readonly sport = input.required<string>();
  readonly ftp = input<number | null>(null);
  readonly zoneColor = input<((v: number) => string) | null>(null);
  readonly zoneLane = input<MetricKey | null>(null);
  /** Moving-average window in seconds. */
  readonly smoothing = input(5);
  /** Height of the lane itself; the x axis adds its own row under it. */
  readonly laneHeight = input(112);
  readonly ariaLabel = input('');

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly wrapRef = viewChild.required<ElementRef<HTMLDivElement>>('wrap');

  readonly width = elementWidth(() => this.wrapRef());
  private readonly palette = themePalette(() => this.host.nativeElement);
  private readonly hoverIdx = signal<number | null>(null);

  /** The lane shown: power, else speed / pace, else heart rate. */
  readonly key = computed<MetricKey | null>(() => {
    const m = this.series().metrics;
    return primaryLane(METRIC_ORDER.filter((k) => !!m[k])) ?? (m.hr ? 'hr' : null);
  });

  /** Runs read against distance, everything else against time (as on the analysis page). */
  private readonly distance = computed(
    () => this.sport() === 'RUNNING' && this.series().hasDistance,
  );
  private readonly xs = computed(() => (this.distance() ? this.series().d : this.series().t));
  private readonly window = computed<[number, number]>(() => {
    const x = this.xs();
    return [x[0] ?? 0, x[x.length - 1] ?? 1];
  });

  private readonly values = computed(() => {
    const key = this.key();
    const s = this.series();
    return key ? smoothSeries(s.metrics[key]!, s.t, this.smoothing()) : null;
  });

  private readonly box = computed<PlotBox>(() => {
    const left = this.width() < 600 ? 30 : 40;
    return {
      left,
      top: PLOT_TOP,
      width: Math.max(10, this.width() - left - 6),
      height: this.laneHeight(),
    };
  });
  readonly height = computed(() => PLOT_TOP + this.laneHeight() + AXIS_H);

  private readonly columns = computed(() => {
    const key = this.key();
    const values = this.values();
    if (!key || !values) return {};
    const [x0, x1] = this.window();
    return { [key]: bucketColumns(values, this.xs(), x0, x1, Math.round(this.box().width)) };
  });

  private readonly lanes = computed(() => {
    const key = this.key();
    if (!key) return [];
    return layoutLanes([key], this.columns(), this.laneHeight(), this.series().paceMode, {
      power: this.ftp() ?? undefined,
    });
  });

  readonly labels = computed<PlotLabel[]>(() =>
    this.lanes().map((l) => ({
      key: l.key,
      labelKey: metricLabel(l.key, this.series().paceMode),
      top: l.top + PLOT_TOP,
      left: this.box().left + 6,
    })),
  );

  readonly base = computed<BaseFrame | null>(() => {
    const palette = this.palette();
    if (!palette) return null;
    const ftp = this.ftp();
    return {
      box: this.box(),
      lanes: this.lanes(),
      columns: this.columns(),
      mask: null,
      zoneColor: this.zoneColor(),
      zoneLane: this.zoneLane(),
      refLines: ftp ? [{ key: 'power', value: ftp, label: `FTP ${ftp}` }] : [],
      xTicks: axisTicks(this.window(), this.box().width, this.distance()),
      palette,
    };
  });

  readonly overlay = computed<OverlayFrame | null>(() => {
    const palette = this.palette();
    const key = this.key();
    if (!palette || !key) return null;
    const idx = this.hoverIdx();
    const [x0, x1] = this.window();
    return {
      box: this.box(),
      lanes: this.lanes(),
      palette,
      cursorX: idx != null ? ((this.xs()[idx] - x0) / (x1 - x0 || 1)) * this.box().width : null,
      dots: idx != null ? [{ key, value: this.values()?.[idx] ?? NaN }] : [],
      selection: null,
    };
  });

  /** Value under the cursor and where it is (distance or elapsed time). */
  readonly readout = computed(() => {
    const idx = this.hoverIdx();
    const key = this.key();
    const s = this.series();
    if (idx == null || !key || idx >= s.n) return null;
    const [item] = hoverItems([key], { [key]: this.values()?.[idx] ?? NaN }, s, this.sport());
    const at = this.distance() ? `${formatFixed(s.d[idx], 2)} km` : formatElapsed(s.t[idx]);
    return { key, value: item.value, unit: item.unit, at };
  });

  readonly reader = computed<PlotReader>(() => {
    const r = this.readout();
    return {
      label: this.ariaLabel(),
      last: this.series().n - 1,
      index: this.hoverIdx(),
      spoken: r ? `${r.at}: ${r.value} ${r.unit}` : this.ariaLabel(),
    };
  });

  /** Only the cursor: the card chart has no selection or zoom. */
  readonly pointer: PointerCallbacks = {
    hover: (x) => this.hoverIdx.set(x == null ? null : this.idxAt(x)),
    select: () => {},
    tap: () => {},
    zoom: () => {},
    pan: () => false,
    reset: () => {},
  };

  constructor() {
    effect(() => {
      this.series();
      untracked(() => this.hoverIdx.set(null));
    });
  }

  private idxAt(px: number): number {
    const [x0, x1] = this.window();
    const f = Math.max(0, Math.min(1, (px - this.box().left) / this.box().width));
    return nearestIndex(this.xs(), x0 + f * (x1 - x0));
  }

  onKey(e: KeyboardEvent): void {
    const context = { xs: this.xs(), window: this.window(), index: this.hoverIdx() };
    const key = chartKey(e, { ...context, distance: this.distance() });
    if (key?.kind === 'clear') this.hoverIdx.set(null);
    if (key?.kind !== 'move') return;
    e.preventDefault();
    this.hoverIdx.set(key.index);
  }
}
