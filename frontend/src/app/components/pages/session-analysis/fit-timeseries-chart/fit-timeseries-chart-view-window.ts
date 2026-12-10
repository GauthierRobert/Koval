import { computed, signal } from '@angular/core';
import { clampViewWindow, PlotGeometry, ViewWindow } from './fit-timeseries-chart-viewport';

/**
 * Horizontal zoom window shared by every stacked panel, plus the desktop
 * Ctrl/⌘ + drag pan anchors. Times are elapsed seconds from the session start;
 * null/null means the full ride is shown.
 */
export class ChartViewWindow {
  readonly startSec = signal<number | null>(null);
  readonly endSec = signal<number | null>(null);
  readonly isZoomed = computed(() => this.startSec() !== null || this.endSec() !== null);
  private pan: { clientX: number; start: number; end: number } | null = null;

  get current(): ViewWindow {
    return { start: this.startSec(), end: this.endSec() };
  }

  get panning(): boolean {
    return this.pan !== null;
  }

  /** Visible [start, end] with the full-range defaults filled in. */
  bounds(fullSec: number): [number, number] {
    return [this.startSec() ?? 0, this.endSec() ?? fullSec];
  }

  reset(): void {
    this.startSec.set(null);
    this.endSec.set(null);
  }

  /**
   * Applies a window clamped to the session; it snaps back to the full range once it
   * spans the whole ride. Returns false (and changes nothing) for an empty session.
   */
  apply(fullSec: number, startSec: number, endSec: number): boolean {
    if (fullSec <= 0) return false;
    const view = clampViewWindow(fullSec, startSec, endSec);
    this.startSec.set(view.start);
    this.endSec.set(view.end);
    return true;
  }

  beginPan(clientX: number, fullSec: number): void {
    const [start, end] = this.bounds(fullSec);
    this.pan = { clientX, start, end };
  }

  /** Ends a pan; returns whether one was in progress. */
  endPan(): boolean {
    const was = this.pan !== null;
    this.pan = null;
    return was;
  }

  /** The window a pan to `clientX` lands on, or null when it can't be computed. */
  panWindow(clientX: number, geom: PlotGeometry | null): [number, number] | null {
    if (!this.pan || !geom || geom.cW <= 0) return null;
    const span = this.pan.end - this.pan.start;
    if (span <= 0) return null;
    const shift = -((clientX - this.pan.clientX) / geom.cW) * span;
    return [this.pan.start + shift, this.pan.end + shift];
  }
}
