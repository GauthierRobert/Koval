import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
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
  layoutLanes,
  plotHeight,
  stepIndex,
  zoomWindow,
} from './chart-layout';
import { drawBase, drawOverlay, prepareCanvas, themePalette } from './chart-renderer';
import { ChartPointer } from './chart-pointer';

export interface IndexRange {
  startIdx: number;
  endIdx: number;
}

const AXIS_H = 26;
const MIN_SPAN_SEC = 20;

/**
 * The session timeline: stacked lanes (power, heart rate, speed/pace, cadence, elevation) sharing
 * one x axis, a live readout above them (the selection's averages while one exists, else the
 * values under the cursor, else the session's), a lap ribbon, drag-to-select and zoom. Canvas-rendered: a base layer for data
 * and an overlay for the cursor and selection, so hovering never repaints the series.
 */
@Component({
  selector: 'app-session-chart',
  standalone: true,
  imports: [TranslatePipe, ChartReadoutBarComponent, ChartRibbonComponent],
  templateUrl: './session-chart.component.html',
  styleUrl: './session-chart.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionChartComponent {
  readonly series = input.required<SessionSeries>();
  readonly records = input.required<FitRecord[]>();
  readonly sport = input.required<string>();
  readonly visible = input.required<MetricKey[]>();
  readonly smoothing = input(0);
  readonly xMode = input<'time' | 'distance'>('time');
  readonly ftp = input<number | null>(null);
  readonly zoneColor = input<((v: number) => string) | null>(null);
  readonly zoneLane = input<MetricKey | null>(null);
  /** Per record: 1 inside the active zone filter, 0 outside; null = no filter. */
  readonly zoneMask = input<Float32Array | null>(null);
  readonly segments = input<IntervalRow[]>([]);
  readonly highlight = input<IndexRange | null>(null);
  readonly externalHover = input<number | null>(null);

  readonly hoverChange = output<number | null>();
  readonly selectionChange = output<IndexRange | null>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly plotRef = viewChild.required<ElementRef<HTMLDivElement>>('plot');
  private readonly baseRef = viewChild.required<ElementRef<HTMLCanvasElement>>('base');
  private readonly overlayRef = viewChild.required<ElementRef<HTMLCanvasElement>>('overlay');

  readonly width = elementWidth(() => this.plotRef());
  private readonly palette = themePalette(() => this.host.nativeElement);
  /** Visible x window; null = whole session. */
  readonly view = signal<[number, number] | null>(null);
  readonly hoverIdx = signal<number | null>(null);
  readonly selection = signal<IndexRange | null>(null);

  readonly compact = computed(() => this.width() < 600);
  private readonly gutter = computed(() => (this.compact() ? 30 : 40));

  readonly xs = computed(() => {
    const s = this.series();
    return this.xMode() === 'distance' && s.hasDistance ? s.d : s.t;
  });
  private readonly domain = computed<[number, number]>(() => {
    const x = this.xs();
    return [x[0] ?? 0, x[x.length - 1] ?? 1];
  });
  readonly window = computed(() => this.view() ?? this.domain());
  readonly zoomed = computed(() => this.view() !== null);

  readonly keys = computed(() => this.visible().filter((k) => !!this.series().metrics[k]));

  readonly smoothed = computed(() => {
    const s = this.series();
    const w = this.smoothing();
    const out: Partial<Record<MetricKey, Float32Array>> = {};
    for (const [k, v] of Object.entries(s.metrics) as [MetricKey, Float32Array][]) {
      out[k] = smoothSeries(v, s.t, k === 'elevation' ? Math.max(w, 10) : w);
    }
    return out;
  });

  readonly box = computed(() => {
    const left = this.gutter();
    return {
      left,
      top: 6,
      width: Math.max(10, this.width() - left - 6),
      height: plotHeight(this.keys(), this.compact()),
    };
  });
  readonly canvasHeight = computed(() => this.box().top + this.box().height + AXIS_H);

  private readonly columns = computed(() => {
    const [x0, x1] = this.window();
    const cols = Math.round(this.box().width);
    const sm = this.smoothed();
    const out: Partial<Record<MetricKey, Columns>> = {};
    for (const k of this.keys()) out[k] = bucketColumns(sm[k]!, this.xs(), x0, x1, cols);
    return out;
  });

  private readonly maskColumns = computed(() => {
    const m = this.zoneMask();
    if (!m) return null;
    const [x0, x1] = this.window();
    return bucketColumns(m, this.xs(), x0, x1, Math.round(this.box().width)).mean;
  });

  private readonly lanes = computed(() =>
    layoutLanes(this.keys(), this.columns(), this.box().height, this.series().paceMode, {
      power: this.ftp() ?? undefined,
    }),
  );

  readonly laneLabels = computed(() =>
    this.lanes().map((l) => ({ key: l.key, top: l.top + this.box().top })),
  );

  private readonly xTicks = computed(() =>
    axisTicks(
      this.window(),
      this.box().width,
      this.xMode() === 'distance' && this.series().hasDistance,
    ),
  );

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const pointer = new ChartPointer(this.plotRef().nativeElement, {
        hover: (x) => this.setHover(x),
        select: (a, b, done) => this.dragSelect(a, b, done),
        tap: () => this.tap(),
        zoom: (x, f) => this.zoomAt(x, f),
        pan: (dx) => this.panBy(dx),
        reset: () => this.resetZoom(),
      });
      destroyRef.onDestroy(() => pointer.destroy());
    });

    effect(() => {
      const palette = this.palette();
      if (!palette || this.width() === 0) return;
      const ctx = prepareCanvas(this.baseRef().nativeElement, this.width(), this.canvasHeight());
      drawBase(ctx, {
        box: this.box(),
        lanes: this.lanes(),
        columns: this.columns(),
        mask: this.maskColumns(),
        zoneColor: this.zoneColor(),
        zoneLane: this.zoneLane(),
        refLines: this.ftp()
          ? [{ key: 'power', value: this.ftp()!, label: `FTP ${this.ftp()}` }]
          : [],
        xTicks: this.xTicks(),
        palette,
      });
    });

    effect(() => {
      const palette = this.palette();
      if (!palette || this.width() === 0) return;
      const ctx = prepareCanvas(this.overlayRef().nativeElement, this.width(), this.canvasHeight());
      const idx = this.hoverIdx();
      const sel = this.selection();
      const sm = this.smoothed();
      drawOverlay(ctx, {
        box: this.box(),
        lanes: this.lanes(),
        palette,
        cursorX: idx != null ? this.xToPx(this.xs()[idx]) : null,
        dots: idx != null ? this.keys().map((key) => ({ key, value: sm[key]?.[idx] ?? NaN })) : [],
        selection: sel
          ? [this.xToPx(this.xs()[sel.startIdx]), this.xToPx(this.xs()[sel.endIdx])]
          : null,
      });
    });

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
    const idx = px == null ? null : this.idxAt(px);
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
    const range = { startIdx: seg.startIdx, endIdx: seg.endIdx };
    this.selection.set(range);
    this.selectionChange.emit(range);
  }

  clearSelection(): void {
    this.selection.set(null);
    this.selectionChange.emit(null);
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
    const [a, b] = zoomWindow(this.window(), this.pxToX(px), factor);
    this.setView(a, b);
  }

  private panBy(dxPx: number): boolean {
    if (!this.zoomed()) return false;
    const [x0, x1] = this.window();
    this.setView(
      x0 + (dxPx / this.box().width) * (x1 - x0),
      x1 + (dxPx / this.box().width) * (x1 - x0),
    );
    return true;
  }

  private setView(a: number, b: number): void {
    this.view.set(clampView(a, b, this.domain(), this.xMode() === 'distance' ? 0.1 : MIN_SPAN_SEC));
  }

  onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      this.clearSelection();
      this.setHover(null);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const idx = stepIndex(
        this.xs(),
        this.window(),
        this.hoverIdx(),
        e.key === 'ArrowRight' ? 1 : -1,
      );
      this.hoverIdx.set(idx);
      this.hoverChange.emit(idx);
    }
  }
}
