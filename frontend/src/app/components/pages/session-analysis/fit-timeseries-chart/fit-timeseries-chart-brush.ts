import { FitRecord } from '../../../../services/metrics.service';
import { computeSelectionStats, SelectionStats } from './fit-timeseries-chart.utils';
import { selectionRectPx, ViewWindow } from './fit-timeseries-chart-viewport';

export interface IndexRange {
  startIdx: number;
  endIdx: number;
}

/**
 * Drag-to-select range of the chart (desktop brush, or a range pinned from outside):
 * the record indexes, their stats and the overlay rectangle in stack pixels.
 */
export class ChartBrush {
  startIdx: number | null = null;
  endIdx: number | null = null;
  stats: SelectionStats | null = null;
  leftPx = 0;
  widthPx = 0;
  dragging = false;

  get active(): boolean {
    return this.startIdx !== null;
  }

  /** The selection with start ≤ end, or null when nothing is selected. */
  get range(): IndexRange | null {
    if (this.startIdx === null || this.endIdx === null) return null;
    return {
      startIdx: Math.min(this.startIdx, this.endIdx),
      endIdx: Math.max(this.startIdx, this.endIdx),
    };
  }

  beginDrag(idx: number): void {
    this.dragging = true;
    this.startIdx = idx;
    this.endIdx = idx;
  }

  extend(idx: number): void {
    this.endIdx = idx;
  }

  /** Ends a drag; returns false when the pointer never moved (a plain click). */
  endDrag(): boolean {
    this.dragging = false;
    return Math.abs((this.endIdx ?? 0) - (this.startIdx ?? 0)) !== 0;
  }

  /** Selects [a, b] clamped to `count` records, ordered. */
  select(a: number, b: number, count: number): IndexRange {
    const x = Math.max(0, Math.min(count - 1, a));
    const y = Math.max(0, Math.min(count - 1, b));
    this.startIdx = Math.min(x, y);
    this.endIdx = Math.max(x, y);
    return { startIdx: this.startIdx, endIdx: this.endIdx };
  }

  /** Drops the selection; returns whether there was one. */
  clear(): boolean {
    const had = this.startIdx !== null;
    this.startIdx = null;
    this.endIdx = null;
    this.stats = null;
    this.leftPx = 0;
    this.widthPx = 0;
    return had;
  }

  updateStats(records: FitRecord[]): SelectionStats | null {
    this.stats =
      this.startIdx === null || this.endIdx === null
        ? null
        : computeSelectionStats(records, this.startIdx, this.endIdx);
    return this.stats;
  }

  /** Recomputes the overlay rectangle; `stackWidth` null means the stack isn't rendered. */
  updateRect(records: FitRecord[], stackWidth: number | null, view: ViewWindow): void {
    if (this.startIdx === null || this.endIdx === null || !records.length || stackWidth === null) {
      this.leftPx = 0;
      this.widthPx = 0;
      return;
    }
    const rect = selectionRectPx(records, this.startIdx, this.endIdx, stackWidth, view);
    this.leftPx = rect.left;
    this.widthPx = rect.width;
  }
}
