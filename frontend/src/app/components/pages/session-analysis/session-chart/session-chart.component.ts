import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { elementWidth } from '../analysis/use-width';
import { ChartReadoutBarComponent } from './chart-readout-bar.component';
import { ChartRibbonComponent } from './chart-ribbon.component';
import { FitRecord } from '../../../../services/metrics.service';
import {
  bucketColumns,
  Columns,
  MetricKey,
  nearestIndex,
  SessionSeries,
  smoothSeries,
} from '../analysis/series';
import { IntervalRow } from '../analysis/intervals';
import {
  axisTicks,
  clampView,
  Lane,
  layoutLanes,
  pinnedHeight,
  plotHeight,
  primaryLane,
  zoomWindow,
} from './chart-layout';
import { BaseFrame, OverlayFrame, PlotBox, themePalette } from './chart-renderer';
import { PointerCallbacks } from './chart-pointer';
import { handleChartKey } from './chart-keyboard';
import { ChartPlotComponent, PlotLabel, PlotReader } from './chart-plot.component';
import { metricLabel } from './chart-readout';
import { spokenTimeline } from './chart-spoken';
import { pinOverlapped } from './pin-overlap';

export interface IndexRange {
  startIdx: number;
  endIdx: number;
}

const AXIS_H = 26;
const PLOT_TOP = 6;
/** Bottom margin of the lower plot when the pinned lane above it carries the x axis. */
const PLOT_BOTTOM = 6;
const MIN_SPAN_SEC = 20;

/**
 * The session timeline: stacked lanes (power, heart rate, speed/pace, cadence, elevation) sharing
 * one x axis, a live readout above them (the selection's averages while one exists, else the
 * values under the cursor, else the session's), a lap ribbon, drag-to-select and zoom.
 *
 * Rendered as two blocks with `display: contents` on the host, so the page can keep the first
 * one sticky: the pinned block (readout, ribbon, primary lane — power, else speed / pace — and
 * the x axis) stays at the top while the page scrolls; the other lanes sit in the block under
 * it and scroll away. Both plots share the x window, cursor and selection.
 */
@Component({
  selector: 'app-session-chart',
  standalone: true,
  imports: [TranslatePipe, ChartReadoutBarComponent, ChartRibbonComponent, ChartPlotComponent],
  templateUrl: './session-chart.component.html',
  styleUrl: './session-chart.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionChartComponent {
  readonly series = input.required<SessionSeries>();
  readonly records = input.required<FitRecord[]>();
  readonly sport = input.required<string>();
  /** Every recorded metric with its label: one switch each in the readout. */
  readonly metrics = input<{ key: MetricKey; label: string }[]>([]);
  readonly visible = input.required<MetricKey[]>();
  readonly smoothing = input(0);
  readonly xMode = input<'time' | 'distance'>('time');
  readonly ftp = input<number | null>(null);
  readonly zoneColor = input<((v: number) => string) | null>(null);
  readonly zoneLane = input<MetricKey | null>(null);
  /** Per record: 1 inside the active zone filter, 0 outside; null = no filter. */
  readonly zoneMask = input<Float32Array | null>(null);
  /** Whether a value of the zone lane is inside the zone filter; null = no filter. */
  readonly zoneActive = input<((v: number) => boolean) | null>(null);
  readonly segments = input<IntervalRow[]>([]);
  readonly highlight = input<IndexRange | null>(null);
  readonly externalHover = input<number | null>(null);

  readonly hoverChange = output<number | null>();
  readonly metricToggle = output<MetricKey>();
  readonly selectionChange = output<IndexRange | null>();

  private readonly translate = inject(TranslateService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly pinRef = viewChild.required<ElementRef<HTMLDivElement>>('pin');
  private readonly restRef = viewChild.required<ElementRef<HTMLDivElement>>('rest');

  readonly width = elementWidth(() => this.pinRef());
  private readonly palette = themePalette(() => this.host.nativeElement);
  /** The lanes under the pinned block have scrolled behind it: it now floats over the page. */
  readonly overlapped = pinOverlapped(
    () => this.pinRef(),
    () => this.restRef(),
    () => !!this.selection(),
  );
  /** Visible x window; null = whole session. */
  readonly view = signal<[number, number] | null>(null);
  readonly hoverIdx = signal<number | null>(null);
  readonly selection = signal<IndexRange | null>(null);

  readonly compact = computed(() => this.width() < 600);
  private readonly gutter = computed(() => (this.compact() ? 30 : 40));

  readonly distance = computed(() => this.xMode() === 'distance' && this.series().hasDistance);
  readonly xs = computed(() => (this.distance() ? this.series().d : this.series().t));
  private readonly domain = computed<[number, number]>(() => {
    const x = this.xs();
    return [x[0] ?? 0, x[x.length - 1] ?? 1];
  });
  readonly window = computed(() => this.view() ?? this.domain());
  readonly zoomed = computed(() => this.view() !== null);

  readonly keys = computed(() => this.visible().filter((k) => !!this.series().metrics[k]));
  readonly primaryKey = computed(() => primaryLane(this.keys()));
  readonly restKeys = computed(() => this.keys().filter((k) => k !== this.primaryKey()));

  readonly smoothed = computed(() => {
    const s = this.series();
    const w = this.smoothing();
    const out: Partial<Record<MetricKey, Float32Array>> = {};
    for (const [k, v] of Object.entries(s.metrics) as [MetricKey, Float32Array][]) {
      out[k] = smoothSeries(v, s.t, k === 'elevation' ? Math.max(w, 10) : w);
    }
    return out;
  });

  /** Horizontal frame shared by both plots, so their x positions line up. */
  readonly box = computed(() => {
    const left = this.gutter();
    return { left, width: Math.max(10, this.width() - left - 6) };
  });
  private readonly pinBox = computed<PlotBox>(() => ({
    ...this.box(),
    top: PLOT_TOP,
    height: this.primaryKey() ? pinnedHeight(this.compact()) : 0,
  }));
  private readonly restBox = computed<PlotBox>(() => ({
    ...this.box(),
    top: PLOT_TOP,
    height: plotHeight(this.restKeys(), this.compact()),
  }));
  readonly pinHeight = computed(() => PLOT_TOP + this.pinBox().height + AXIS_H);
  readonly restHeight = computed(
    () => PLOT_TOP + this.restBox().height + (this.primaryKey() ? PLOT_BOTTOM : AXIS_H),
  );

  private readonly columns = computed(() => {
    const [x0, x1] = this.window();
    const cols = Math.round(this.box().width);
    const sm = this.smoothed();
    const out: Partial<Record<MetricKey, Columns>> = {};
    for (const k of this.keys()) out[k] = bucketColumns(sm[k]!, this.xs(), x0, x1, cols);
    return out;
  });

  private readonly maskColumns = computed(() => {
    // With a zone-painted lane, a column is lit when the zone it is drawn in is selected: the
    // per-record mask can disagree with the colour of a column's (smoothed, averaged) value.
    const active = this.zoneActive();
    const lane = this.zoneLane();
    const painted = active && lane ? this.columns()[lane]?.mean : undefined;
    if (active && painted) {
      return Float32Array.from(painted, (v) => (!Number.isNaN(v) && active(v) ? 1 : 0));
    }
    const m = this.zoneMask();
    if (!m) return null;
    const [x0, x1] = this.window();
    return bucketColumns(m, this.xs(), x0, x1, Math.round(this.box().width)).mean;
  });

  private readonly pinLanes = computed(() => {
    const key = this.primaryKey();
    return key ? this.layout([key], this.pinBox().height) : [];
  });
  private readonly restLanes = computed(() => this.layout(this.restKeys(), this.restBox().height));

  readonly pinLabels = computed(() => this.labels(this.pinLanes()));
  readonly restLabels = computed(() => this.labels(this.restLanes()));

  private readonly xTicks = computed(() =>
    axisTicks(this.window(), this.box().width, this.distance()),
  );

  /** The x axis is labelled under the pinned lane; the lower plot keeps only its grid. */
  readonly pinBase = computed(() => this.baseFrame(this.pinBox(), this.pinLanes(), true));
  readonly restBase = computed(() =>
    this.baseFrame(this.restBox(), this.restLanes(), !this.primaryKey()),
  );
  readonly pinOverlay = computed(() => this.overlayFrame(this.pinBox(), this.pinLanes()));
  readonly restOverlay = computed(() => this.overlayFrame(this.restBox(), this.restLanes()));

  readonly reader = computed<PlotReader>(() => ({
    label: this.translate.instant('ANALYSIS.CHART.ARIA'),
    keys: this.translate.instant('ANALYSIS.CHART.KEYS'),
    last: this.records().length - 1,
    index: this.hoverIdx(),
    spoken: spokenTimeline(
      {
        records: this.records(),
        series: this.series(),
        sport: this.sport(),
        keys: this.keys(),
        smoothed: this.smoothed(),
        index: this.hoverIdx(),
        selection: this.selection(),
      },
      (key, params) => this.translate.instant(key, params),
    ),
  }));

  /** Gestures from either plot, in plot-relative pixels (both plots share the x frame). */
  readonly pointer: PointerCallbacks = {
    hover: (x) => this.setHover(x),
    select: (a, b, done) => this.dragSelect(a, b, done),
    tap: () => this.tap(),
    zoom: (x, f) => this.zoomAt(x, f),
    pan: (dx) => this.panBy(dx),
    reset: () => this.resetZoom(),
  };

  constructor() {
    // A best effort / climb / lap picked elsewhere on the page becomes the selection.
    effect(() => {
      const h = this.highlight();
      untracked(() => {
        this.selection.set(h);
        if (h) this.view.set(null);
      });
    });
    effect(() => {
      const ext = this.externalHover();
      untracked(() => this.hoverIdx.set(ext));
    });
    // A new session, or switching between time and distance, starts from the full view.
    effect(() => {
      this.series();
      this.xMode();
      untracked(() => this.view.set(null));
    });
  }

  // ── Frames ──────────────────────────────────────────────────────────

  private layout(keys: MetricKey[], height: number): Lane[] {
    return layoutLanes(keys, this.columns(), height, this.series().paceMode, {
      power: this.ftp() ?? undefined,
    });
  }

  private labels(lanes: Lane[]): PlotLabel[] {
    return lanes.map((l) => ({
      key: l.key,
      labelKey: metricLabel(l.key, this.series().paceMode),
      top: l.top + PLOT_TOP,
      left: this.box().left + 6,
    }));
  }

  private baseFrame(box: PlotBox, lanes: Lane[], axisLabels: boolean): BaseFrame | null {
    const palette = this.palette();
    if (!palette) return null;
    const ticks = this.xTicks();
    const ftp = this.ftp();
    return {
      box,
      lanes,
      columns: this.columns(),
      mask: this.maskColumns(),
      zoneColor: this.zoneColor(),
      zoneLane: this.zoneLane(),
      refLines: ftp ? [{ key: 'power', value: ftp, label: `FTP ${ftp}` }] : [],
      xTicks: axisLabels ? ticks : ticks.map((t) => ({ ...t, label: '' })),
      palette,
    };
  }

  private overlayFrame(box: PlotBox, lanes: Lane[]): OverlayFrame | null {
    const palette = this.palette();
    if (!palette) return null;
    const idx = this.hoverIdx();
    const sel = this.selection();
    const sm = this.smoothed();
    return {
      box,
      lanes,
      palette,
      cursorX: idx != null ? this.xToPx(this.xs()[idx]) : null,
      dots: idx != null ? this.keys().map((key) => ({ key, value: sm[key]?.[idx] ?? NaN })) : [],
      selection: sel
        ? [this.xToPx(this.xs()[sel.startIdx]), this.xToPx(this.xs()[sel.endIdx])]
        : null,
    };
  }

  // ── Interaction ─────────────────────────────────────────────────────

  private pxToX(px: number): number {
    const [x0, x1] = this.window();
    const f = (px - this.box().left) / this.box().width;
    return x0 + Math.max(0, Math.min(1, f)) * (x1 - x0);
  }

  private xToPx(x: number): number {
    const [x0, x1] = this.window();
    return ((x - x0) / (x1 - x0)) * this.box().width;
  }

  private idxAt(px: number): number {
    return nearestIndex(this.xs(), this.pxToX(px));
  }

  private setHover(px: number | null): void {
    this.moveCursor(px == null ? null : this.idxAt(px));
  }

  moveCursor(idx: number | null): void {
    if (idx === this.hoverIdx()) return;
    this.hoverIdx.set(idx);
    this.hoverChange.emit(idx);
  }

  private dragSelect(a: number, b: number, done: boolean): void {
    const i = this.idxAt(a);
    const j = this.idxAt(b);
    const range = { startIdx: Math.min(i, j), endIdx: Math.max(i, j) };
    const t = this.series().t;
    const tooShort = t[range.endIdx] - t[range.startIdx] < 5;
    this.selection.set(tooShort && done ? null : range);
    if (done) this.selectionChange.emit(this.selection());
  }

  /** A single click anywhere on the plot dismisses the selection; the zoom window is kept. */
  private tap(): void {
    if (this.selection()) this.clearSelection();
  }

  selectSegment(seg: IntervalRow): void {
    this.select({ startIdx: seg.startIdx, endIdx: seg.endIdx });
  }

  select(range: IndexRange | null): void {
    this.selection.set(range);
    this.selectionChange.emit(range);
  }

  clearSelection(): void {
    this.select(null);
  }

  zoomToSelection(): void {
    const sel = this.selection();
    if (!sel) return;
    const xs = this.xs();
    const a = xs[sel.startIdx];
    const b = xs[sel.endIdx];
    const pad = (b - a) * 0.04;
    this.setView(a - pad, b + pad);
  }

  resetZoom(): void {
    this.view.set(null);
  }

  private zoomAt(px: number, factor: number): void {
    this.setView(...zoomWindow(this.window(), this.pxToX(px), factor));
  }

  private panBy(dxPx: number): boolean {
    if (!this.zoomed()) return false;
    const [x0, x1] = this.window();
    const dx = (dxPx / this.box().width) * (x1 - x0);
    this.setView(x0 + dx, x1 + dx);
    return true;
  }

  setView(a: number, b: number): void {
    this.view.set(clampView(a, b, this.domain(), this.xMode() === 'distance' ? 0.1 : MIN_SPAN_SEC));
  }

  onKey(e: KeyboardEvent): void {
    handleChartKey(e, this);
  }
}
