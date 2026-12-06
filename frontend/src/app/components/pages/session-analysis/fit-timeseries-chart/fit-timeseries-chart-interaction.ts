import { FitRecord } from '../../../../services/metrics.service';
import { SelectionStats } from './fit-timeseries-chart.utils';
import {
  fullDurationSec,
  PlotGeometry,
  plotGeometryFor,
  wheelAction,
  wheelWindow,
} from './fit-timeseries-chart-viewport';
import { ChartTouchHost } from './fit-timeseries-chart-touch-controller';
import { ChartViewWindow } from './fit-timeseries-chart-view-window';
import { ChartBrush, IndexRange } from './fit-timeseries-chart-brush';
import { ChartHoverState } from './fit-timeseries-chart-hover';

/** What the interaction controller needs from the chart component. */
export interface ChartInteractionHost {
  readonly records: FitRecord[];
  readonly showTooltip: boolean;
  readonly enableBrush: boolean;
  /** Fine pointer with hover (mouse): brush and Ctrl-drag pan are desktop only. */
  readonly desktop: boolean;
  /** The stack element, once rendered. */
  stack(): HTMLElement | undefined;
  /** Redraws every canvas. */
  redraw(): void;
  /** Moves the crosshair/tooltip to a point of a canvas; `silent` only resolves the index. */
  hoverAt(canvas: HTMLCanvasElement, clientX: number, clientY: number, silent?: boolean): void;
  /** Hides the crosshair/tooltip (pointer left the chart). */
  clearHover(): void;
  detectChanges(): void;
  runInZone(fn: () => void): void;
  selectionChanged(range: IndexRange | null): void;
  selectionStatsChanged(stats: SelectionStats | null): void;
}

/**
 * Desktop pointer interactions and the shared view logic of the chart: hover dispatch,
 * brush drag-to-select, Ctrl/⌘ drag pan, wheel zoom, Escape, pinned highlights, and
 * the bridge the touch controller drives. Owns no DOM listeners (see ChartDomListeners).
 */
export class ChartInteractionController {
  readonly view = new ChartViewWindow();
  readonly brush = new ChartBrush();
  readonly hover = new ChartHoverState();

  constructor(private readonly host: ChartInteractionHost) {}

  /** Plot geometry in stack-local CSS pixels (every canvas spans the stack width). */
  plotGeometry(clientX?: number): PlotGeometry | null {
    const el = this.host.stack();
    return el ? plotGeometryFor(el.getBoundingClientRect(), clientX) : null;
  }

  /** Applies a [start, end] window (elapsed seconds), clamped to the session. */
  applyView(startSec: number, endSec: number): void {
    if (!this.view.apply(fullDurationSec(this.host.records), startSec, endSec)) return;
    this.host.redraw();
    this.updateBrushRect();
  }

  resetZoom(): void {
    if (!this.view.isZoomed) return;
    this.view.reset();
    this.host.redraw();
    this.updateBrushRect();
    this.host.detectChanges();
  }

  /** New session: show it in full and drop the previous selection. */
  resetForNewRecords(): void {
    this.view.reset();
    if (this.brush.active) this.clearSelection();
  }

  /** Selects [startIdx, endIdx] and zooms so the range fills about half of the plot. */
  highlight(range: IndexRange): void {
    const records = this.host.records;
    if (records.length < 2) return;
    const sel = this.brush.select(range.startIdx, range.endIdx, records.length);
    const t0 = records[0].timestamp;
    const startSec = records[sel.startIdx].timestamp - t0;
    const endSec = records[sel.endIdx].timestamp - t0;
    const pad = Math.max(30, (endSec - startSec) * 0.5);
    this.applyView(startSec - pad, endSec + pad);
    this.updateSelectionStats();
    this.updateBrushRect();
    this.host.detectChanges();
  }

  clearSelection(): void {
    if (this.brush.clear()) {
      this.host.selectionChanged(null);
      this.host.selectionStatsChanged(null);
    }
  }

  updateBrushRect(): void {
    const stack = this.host.stack();
    this.brush.updateRect(this.host.records, stack ? stack.offsetWidth : null, this.view.current);
  }

  onMouseMove(event: MouseEvent): void {
    const canvas = event.target as HTMLCanvasElement;
    if (this.view.panning) {
      const next = this.view.panWindow(event.clientX, this.plotGeometry());
      if (next) {
        this.applyView(next[0], next[1]);
        this.host.runInZone(() => this.host.detectChanges());
      }
      this.hover.hide();
      return;
    }
    if (this.brush.dragging) {
      // Drag-to-select: extend the range; suppress tooltip while drag is active.
      this.host.hoverAt(canvas, event.clientX, event.clientY, /*silent*/ true);
      if (this.hover.idx !== null) {
        this.brush.extend(this.hover.idx);
        this.updateSelectionStats();
        this.updateBrushRect();
      }
      this.hover.hide();
      this.host.redraw();
      return;
    }
    if (!this.host.showTooltip) return;
    this.host.hoverAt(canvas, event.clientX, event.clientY);
  }

  onMouseDown(event: MouseEvent): void {
    if (!this.host.desktop || event.button !== 0 || !this.host.records.length) return;
    // Ctrl/⌘ + drag = pan the visible window (independent of brush mode).
    if (event.ctrlKey || event.metaKey) {
      const full = fullDurationSec(this.host.records);
      if (full <= 0) return;
      this.view.beginPan(event.clientX, full);
      this.hover.hide();
      event.preventDefault();
      return;
    }
    if (!this.host.enableBrush) return;
    const canvas = event.currentTarget as HTMLCanvasElement;
    this.host.hoverAt(canvas, event.clientX, event.clientY, /*silent*/ true);
    if (this.hover.idx === null) return;
    this.brush.beginDrag(this.hover.idx);
    this.hover.hide();
    this.updateSelectionStats();
    this.updateBrushRect();
    this.host.redraw();
    event.preventDefault();
  }

  onWindowMouseUp(): void {
    if (this.view.endPan() || !this.brush.dragging) return;
    if (!this.brush.endDrag()) {
      // Click without drag — clear any pinned selection.
      this.clearSelection();
      this.host.redraw();
      this.host.detectChanges();
      return;
    }
    this.updateSelectionStats();
    this.updateBrushRect();
    this.host.selectionChanged(this.brush.range);
    this.host.detectChanges();
  }

  onKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Escape' && this.brush.active) {
      this.clearSelection();
      this.host.detectChanges();
    }
  }

  /** Ctrl/⌘ + wheel zooms around the cursor, Shift/horizontal wheel pans. */
  onWheel(e: WheelEvent): void {
    const records = this.host.records;
    if (records.length < 2) return;
    const full = fullDurationSec(records);
    if (full <= 0) return;
    const action = wheelAction(e);
    if (!action) return;
    e.preventDefault();
    const geom = this.plotGeometry(e.clientX);
    if (!geom || geom.cW <= 0) return;
    const [vStart, vEnd] = this.view.bounds(full);
    const [start, end] = wheelWindow(e, action, full, vStart, vEnd, geom);
    this.applyView(start, end);
    this.host.runInZone(() => this.host.detectChanges());
  }

  /** The bridge the touch controller (long-press · pan · pinch) drives. */
  touchHost(): ChartTouchHost {
    const { host, view } = this;
    return {
      get showTooltip() {
        return host.showTooltip;
      },
      get isZoomed() {
        return view.isZoomed;
      },
      get recordCount() {
        return host.records.length;
      },
      get viewStartSec() {
        return view.startSec;
      },
      get viewEndSec() {
        return view.endSec;
      },
      fullDurationSec: () => fullDurationSec(host.records),
      plotGeometry: () => this.plotGeometry(),
      stackRect: () => host.stack()!.getBoundingClientRect(),
      applyView: (start, end) => this.applyView(start, end),
      clearHover: () => host.clearHover(),
      hoverAt: (canvas, x, y) => host.hoverAt(canvas, x, y),
      detectChanges: () => host.detectChanges(),
      runInZone: (fn) => host.runInZone(fn),
    };
  }

  private updateSelectionStats(): void {
    this.host.selectionStatsChanged(this.brush.updateStats(this.host.records));
  }
}
