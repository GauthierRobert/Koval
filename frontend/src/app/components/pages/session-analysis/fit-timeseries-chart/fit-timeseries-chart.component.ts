import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  AfterViewChecked,
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  inject,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FitRecord } from '../../../../services/metrics.service';
import { BlockSummary } from '../../../../services/workout-execution.service';
import { ZoneBlock } from '../../../../services/zone';
import { marginsForWidth, SelectionStats } from './fit-timeseries-chart.utils';
import {
  buildTooltipContent,
  TooltipContext,
  hoverPrimaryValue,
} from './fit-timeseries-chart-tooltip';
import { drawAll, RenderCanvases } from './fit-timeseries-chart-renderer';
import { ChartTouchController } from './fit-timeseries-chart-touch-controller';
import { buildChartLabels } from './fit-timeseries-chart-labels';
import { nearestRecordIndex, timeMapping } from './fit-timeseries-chart-viewport';
import { IndexRange } from './fit-timeseries-chart-brush';
import { tooltipAnchor } from './fit-timeseries-chart-hover';
import { ChartDomListeners } from './fit-timeseries-chart-dom-listeners';
import { ChartInteractionController } from './fit-timeseries-chart-interaction';
import { ChartSeries } from './fit-timeseries-chart-series';
import { ThemeColors, resolveThemeColors } from './fit-timeseries-chart-theme';
import { themeChange$ } from '../../../../utils/theme-change.util';

/**
 * Stacked FIT timeseries chart (primary, speed, HR, cadence, drift, elevation lanes on
 * one time axis) with hover tooltip, zoom/pan and an optional range brush. Pointer
 * logic and its state (zoom window, brush, tooltip) live in `interaction`, data derived
 * from the records in `series`, hand-registered listeners in `dom`, drawing in `renderer/`.
 */
@Component({
  selector: 'app-fit-timeseries-chart',
  standalone: true,
  imports: [TranslatePipe, CommonModule],
  templateUrl: './fit-timeseries-chart.component.html',
  styleUrl: './fit-timeseries-chart.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FitTimeseriesChartComponent
  implements OnChanges, AfterViewInit, AfterViewChecked, OnDestroy
{
  @Input() records: FitRecord[] = [];
  @Input() ftp: number | null = null;
  @Input() sportType = 'CYCLING';
  @Input() blockSummaries: BlockSummary[] = [];
  @Input() blockColors: string[] = [];
  @Input() zoneBlocks: ZoneBlock[] = [];
  /** When non-empty, zones not in this set render dimmed (grey). Empty/null = no filter. */
  @Input() zoneFilters: Set<string> | null = null;
  @Input() showToggles = true;
  @Input() showXAxis = true;
  @Input() compact = false;
  @Input() showTooltip = true;
  @Input() showPrimary = true;
  @Input() showHR = true;
  @Input() showCadence = false;
  @Input() showBlocks = false;
  @Input() showSpeed = true;
  @Input() showDrift = true;
  @Input() showElevation = true;
  /** When false, the cycling speed sub-chart is shown only as a fallback when no power is present. */
  @Input() showSpeedWithPower = true;
  /** Enable mouse drag-to-select range stats (desktop only). Off by default. */
  @Input() enableBrush = false;

  /** Drives the crosshair from an outside source (e.g. hovering the route map). */
  private _externalHoverIdx: number | null = null;
  @Input() set externalHoverIdx(v: number | null) {
    const n = v ?? null;
    if (n === this._externalHoverIdx) return;
    this._externalHoverIdx = n;
    // Only redraw for externally-driven hovers; internal hover redraws on its own.
    if (this.ready && this.hover.idx() === null) this.drawAll();
  }

  /**
   * Pins a selection from outside (e.g. a best-effort card) and zooms around it. Pass a new
   * object each time, even for the same range, to re-apply it; null leaves the chart as is.
   */
  @Input() highlightRange: IndexRange | null = null;

  /** Name of the chart for the keyboard and screen readers; without one they skip it. */
  @Input() label = '';
  /** What is on screen in one sentence: said on arrival, and for a selected section. */
  @Input() summary = '';

  /** Emits when the brush selection settles (mouse up after drag) or is cleared. */
  @Output() selectionChange = new EventEmitter<IndexRange | null>();
  /** Emits the live selection stats so a sibling panel can render them outside the chart. */
  @Output() selectionStatsChange = new EventEmitter<SelectionStats | null>();
  /** Emits the hovered record index (or null) so a sibling view can mirror the cursor. */
  @Output() hoverIndexChange = new EventEmitter<number | null>();

  @ViewChild('stack') stackRef!: ElementRef<HTMLDivElement>;
  @ViewChild('primaryCanvas') pRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('speedCanvas') spRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('hrCanvas') hrRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('cadCanvas') cadRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('driftCanvas') driftRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('elevCanvas') elRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('xCanvas') xRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('ttEl') ttElRef?: ElementRef<HTMLDivElement>;

  readonly series = new ChartSeries();
  private ready = false;
  private isDesktop = false;
  private readonly zone = inject(NgZone);
  private readonly translate = inject(TranslateService);
  private theme: ThemeColors = resolveThemeColors();

  readonly interaction = this.createInteraction();
  readonly view = this.interaction.view;
  readonly brush = this.interaction.brush;
  readonly hover = this.interaction.hover;
  readonly touch = new ChartTouchController(this.interaction.touchHost());
  private readonly dom = new ChartDomListeners(
    {
      resize: () => {
        if (!this.ready) return;
        this.drawAll();
        this.interaction.updateBrushRect();
      },
      wheel: (e) => this.interaction.onWheel(e),
      touchMove: (e) => this.touch.onTouchMove(e),
      windowMouseUp: () => this.interaction.onWindowMouseUp(),
      keyDown: (e) => this.interaction.onKeyDown(e),
    },
    this.zone,
  );

  /** The tooltip as a sentence, else the summary (which a selected section changes). */
  get spoken(): string {
    if (this.brush.active || this.hover.idx() === null) return this.summary;
    const values = this.hover.rows().map((r) => `${r.label} ${r.value}`);
    return `${this.hover.header()}: ${values.join(', ')}`;
  }

  get isSwimming(): boolean {
    return this.sportType === 'SWIMMING';
  }
  get isCycling(): boolean {
    return this.sportType === 'CYCLING';
  }
  /** Show a dedicated speed sub-chart below the primary panel — cycling only. */
  get showSpeedPanel(): boolean {
    const s = this.series;
    return (
      this.isCycling && this.showSpeed && s.hasSpeed && (this.showSpeedWithPower || !s.hasPower)
    );
  }

  constructor() {
    themeChange$.pipe(takeUntilDestroyed()).subscribe(() => this.ready && this.drawAll());
  }

  ngAfterViewInit(): void {
    this.ready = true;
    this.isDesktop =
      typeof window !== 'undefined' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    this.dom.init({ desktop: this.isDesktop, brush: this.enableBrush });
    this.syncCanvases();
    this.dom.listenWheel(this.stackRef?.nativeElement);
    this.drawAll();
    // Re-draw after the first paint so canvases pick up their flex-resolved size.
    requestAnimationFrame(() => this.drawAll());
  }

  ngAfterViewChecked(): void {
    // Conditional canvases (@if showHR / showCadence / hasElevation) mount/unmount;
    // keep the ResizeObserver and touch listeners on whatever is visible.
    if (this.ready) this.syncCanvases();
  }

  ngOnDestroy(): void {
    this.dom.destroy();
    this.hover.cancelShiftUpdate();
  }

  ngOnChanges(changes: SimpleChanges): void {
    // New session loaded: drop any zoom window and any stale brush selection.
    if (changes['records']) this.interaction.resetForNewRecords();
    this.series.update(this.records, this.sportType);
    if (!this.series.hasDrift) this.showDrift = false;
    // Cycling without any power data: don't render the power chart or the
    // block overlays (zone or planned). Fall back to the speed sub-chart.
    if (this.isCycling && !this.series.hasPower) {
      this.showPrimary = false;
      this.showBlocks = false;
    }
    if (!this.series.hasCadence) this.showCadence = false;
    if (this.ready) setTimeout(() => this.drawAll(), 0);
    if (changes['highlightRange'] && this.highlightRange) {
      const range = this.highlightRange;
      setTimeout(() => {
        if (this.ready) this.interaction.highlight(range);
      }, 0);
    }
  }

  // ── Template events ───────────────────────────────────────────────────

  onMouseLeave(): void {
    this.hover.reset();
    this.emitHoverIdx(null);
    this.drawAll();
  }

  private createInteraction(): ChartInteractionController {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const chart = this;
    return new ChartInteractionController({
      get records() {
        return chart.records;
      },
      get showTooltip() {
        return chart.showTooltip;
      },
      get enableBrush() {
        return chart.enableBrush;
      },
      get desktop() {
        return chart.isDesktop;
      },
      stack: () => this.stackRef?.nativeElement,
      redraw: () => this.drawAll(),
      hoverAt: (canvas, x, y, silent) => this.computeHoverAt(canvas, x, y, silent),
      readAt: (idx) => this.showRecord(idx, this.stackRef.nativeElement.querySelector('canvas')),
      clearHover: () => this.onMouseLeave(),
      selectionChanged: (range) => this.selectionChange.emit(range),
      selectionStatsChanged: (stats) => this.selectionStatsChange.emit(stats),
    });
  }

  // ── Hover / tooltip ───────────────────────────────────────────────────

  private computeHoverAt(
    canvas: HTMLCanvasElement | null,
    clientX: number,
    _clientY: number,
    silent = false,
  ): void {
    if (!canvas || this.records.length < 2) return;
    const rect = canvas.getBoundingClientRect();
    const { t0, vStart, span } = timeMapping(this.records, this.view.current);
    const { mL, mR } = marginsForWidth(rect.width);
    const cW = rect.width - mL - mR;
    const idx = nearestRecordIndex(
      this.records,
      t0 + vStart + ((clientX - rect.left - mL) / cW) * span,
    );
    this.showRecord(idx, canvas, silent);
  }

  /** Crosshair and tooltip on a record; `silent` only places them. */
  private showRecord(idx: number, canvas: HTMLCanvasElement | null, silent = false): void {
    if (!canvas) return;
    // In CSS pixels, as initCanvas() draws.
    const rect = canvas.getBoundingClientRect();
    const { t0, vStart, span } = timeMapping(this.records, this.view.current);
    const { mL, mR } = marginsForWidth(rect.width);
    const cW = rect.width - mL - mR;
    this.hover.idx.set(idx);

    const primaryEl = this.showPrimary ? this.pRef?.nativeElement : undefined;
    const { primaryMin, primaryMax } = this.series;
    // The .tt element uses translate(-50%, -100%): x/y mark its bottom-center anchor.
    const anchor = tooltipAnchor({
      canvasRect: rect,
      stackRect: this.stackRef.nativeElement.getBoundingClientRect(),
      sampleX: mL + ((this.records[idx].timestamp - t0 - vStart) / span) * cW,
      primaryRect: primaryEl ? primaryEl.getBoundingClientRect() : null,
      primaryCurve:
        primaryEl && primaryMax > 0
          ? {
              value: hoverPrimaryValue(this.hoverContext()!, idx, t0),
              min: primaryMin,
              max: primaryMax,
              swimming: this.isSwimming,
            }
          : null,
    });
    this.hover.x.set(anchor.x);
    this.hover.y.set(anchor.y);

    if (silent) return;
    const ctx = this.hoverContext();
    this.hover.setContent(ctx ? buildTooltipContent(ctx) : null);
    this.drawAll();
    this.hover.scheduleShiftUpdate(() => {
      const tt = this.ttElRef?.nativeElement;
      if (!tt) return null;
      const stackWidth = this.stackRef.nativeElement.getBoundingClientRect().width;
      return { ttWidth: tt.offsetWidth, stackWidth };
    });
    this.emitHoverIdx(idx);
  }

  private emitHoverIdx(idx: number | null): void {
    if (this.hover.claimEmit(idx)) this.hoverIndexChange.emit(idx);
  }

  private hoverContext(): TooltipContext | null {
    const hoverIdx = this.hover.idx();
    if (hoverIdx === null) return null;
    const s = this.series;
    return {
      records: this.records,
      downsampled: s.downsampled,
      sportType: this.sportType,
      zoneBlocks: this.zoneBlocks,
      blockSummaries: this.blockSummaries,
      showBlocks: this.showBlocks,
      primaryMax: s.primaryMax,
      showPrimary: this.showPrimary,
      showHR: this.showHR,
      showCadence: this.showCadence,
      hasElevation: s.hasElevation && this.showElevation,
      showDrift: s.hasDrift && this.showDrift,
      driftCurves: s.driftCurves,
      accentHex: this.theme.accentHex,
      hoverIdx,
      translate: (key) => this.translate.instant(key),
    };
  }

  // ── Canvases ──────────────────────────────────────────────────────────

  private canvases(): RenderCanvases {
    return {
      primary: this.pRef?.nativeElement,
      speed: this.spRef?.nativeElement,
      hr: this.hrRef?.nativeElement,
      cad: this.cadRef?.nativeElement,
      drift: this.driftRef?.nativeElement,
      elev: this.elRef?.nativeElement,
      xAxis: this.xRef?.nativeElement,
    };
  }

  private syncCanvases(): void {
    const c = this.canvases();
    const lanes = [c.primary, c.speed, c.hr, c.cad, c.drift, c.elev];
    this.dom.syncCanvases([...lanes, c.xAxis], lanes);
  }

  drawAll(): void {
    this.theme = resolveThemeColors(this.stackRef?.nativeElement);
    const s = this.series;
    const result = drawAll(this.canvases(), {
      records: this.records,
      downsampled: s.downsampled,
      sportType: this.sportType,
      ftp: this.ftp,
      zoneBlocks: this.zoneBlocks,
      zoneFilters: this.zoneFilters,
      blockSummaries: this.blockSummaries,
      blockColors: this.blockColors,
      showBlocks: this.showBlocks,
      showPrimary: this.showPrimary,
      showSpeed: this.showSpeedPanel,
      showHR: this.showHR,
      showCadence: this.showCadence,
      showDrift: s.hasDrift && this.showDrift,
      hasElevation: s.hasElevation && this.showElevation,
      driftCurves: s.driftCurves,
      hoverIdx: this.hover.idx() ?? this._externalHoverIdx,
      theme: this.theme,
      labels: buildChartLabels((key) => this.translate.instant(key)),
      viewStartSec: this.view.startSec(),
      viewEndSec: this.view.endSec(),
    });
    s.primaryMin = result.primaryMin;
    s.primaryMax = result.primaryMax;
  }
}
