import { signal } from '@angular/core';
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
  readonly startIdx = signal<number | null>(null);
  readonly endIdx = signal<number | null>(null);
  stats: SelectionStats | null = null;
  readonly leftPx = signal(0);
  readonly widthPx = signal(0);
  dragging = false;

  get active(): boolean {
    return this.startIdx() !== null;
  }

  /** The selection with start ≤ end, or null when nothing is selected. */
  get range(): IndexRange | null {
    const start = this.startIdx();
    const end = this.endIdx();
    if (start === null || end === null) return null;
    return { startIdx: Math.min(start, end), endIdx: Math.max(start, end) };
  }

  beginDrag(idx: number): void {
    this.dragging = true;
    this.startIdx.set(idx);
    this.endIdx.set(idx);
  }

  extend(idx: number): void {
    this.endIdx.set(idx);
  }

  /** Ends a drag; returns false when the pointer never moved (a plain click). */
  endDrag(): boolean {
    this.dragging = false;
    return Math.abs((this.endIdx() ?? 0) - (this.startIdx() ?? 0)) !== 0;
  }

  /** Selects [a, b] clamped to `count` records, ordered. */
  select(a: number, b: number, count: number): IndexRange {
    const x = Math.max(0, Math.min(count - 1, a));
    const y = Math.max(0, Math.min(count - 1, b));
    const range = { startIdx: Math.min(x, y), endIdx: Math.max(x, y) };
    this.startIdx.set(range.startIdx);
    this.endIdx.set(range.endIdx);
    return range;
  }

  /** Drops the selection; returns whether there was one. */
  clear(): boolean {
    const had = this.startIdx() !== null;
    this.startIdx.set(null);
    this.endIdx.set(null);
    this.stats = null;
    this.leftPx.set(0);
    this.widthPx.set(0);
    return had;
  }

  updateStats(records: FitRecord[]): SelectionStats | null {
    const start = this.startIdx();
    const end = this.endIdx();
    this.stats = start === null || end === null ? null : computeSelectionStats(records, start, end);
    return this.stats;
  }

  /** Recomputes the overlay rectangle; `stackWidth` null means the stack isn't rendered. */
  updateRect(records: FitRecord[], stackWidth: number | null, view: ViewWindow): void {
    const start = this.startIdx();
    const end = this.endIdx();
    if (start === null || end === null || !records.length || stackWidth === null) {
      this.leftPx.set(0);
      this.widthPx.set(0);
      return;
    }
    const rect = selectionRectPx(records, start, end, stackWidth, view);
    this.leftPx.set(rect.left);
    this.widthPx.set(rect.width);
  }
}
