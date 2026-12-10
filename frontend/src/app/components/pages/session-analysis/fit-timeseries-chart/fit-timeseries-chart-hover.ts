import { signal } from '@angular/core';
import { tooltipEdgeShift } from './fit-timeseries-chart-viewport';

export interface TooltipRow {
  label: string;
  value: string;
  color: string;
}

/** Inputs to place the tooltip anchor; rects are viewport rects (getBoundingClientRect). */
export interface TooltipAnchorInput {
  /** Rect of the hovered canvas. */
  canvasRect: DOMRect;
  stackRect: DOMRect;
  /** x of the matched sample within the hovered canvas. */
  sampleX: number;
  /** Rect of the primary canvas when it is shown. */
  primaryRect: DOMRect | null;
  /** Value-based anchor on the primary curve, when the primary scale is known. */
  primaryCurve: { value: number; min: number; max: number; swimming: boolean } | null;
}

/** Top/bottom margins of the primary lane, matching drawPrimary's yOf. */
const PRIMARY_MT = 6;
const PRIMARY_MB = 6;

/**
 * Tooltip anchor in stack-local pixels: horizontally on the scrub line (clamped 8px
 * from the edges) and vertically just above the primary curve at the hovered
 * sample, else just above the primary lane (or the hovered canvas).
 */
export function tooltipAnchor(p: TooltipAnchorInput): { x: number; y: number } {
  const lineX = p.canvasRect.left - p.stackRect.left + p.sampleX;
  const x = Math.max(8, Math.min(p.stackRect.width - 8, lineX));
  if (p.primaryRect && p.primaryCurve) {
    const { value, min, max, swimming } = p.primaryCurve;
    const chartH = p.primaryRect.height - PRIMARY_MT - PRIMARY_MB;
    const yLocal = swimming
      ? PRIMARY_MT + chartH * ((value - min) / (max - min || 1))
      : PRIMARY_MT + chartH * (1 - value / max);
    return { x, y: p.primaryRect.top - p.stackRect.top + yLocal - 50 };
  }
  const anchorRect = p.primaryRect ?? p.canvasRect;
  return { x, y: anchorRect.top - p.stackRect.top - 8 };
}

/**
 * Crosshair + tooltip state: hovered record, anchor, content and the horizontal
 * shift that keeps the tooltip body inside the stack.
 */
export class ChartHoverState {
  readonly idx = signal<number | null>(null);
  readonly x = signal(0);
  readonly y = signal(0);
  readonly shift = signal(0);
  readonly header = signal('');
  readonly rows = signal<TooltipRow[]>([]);
  private shiftRaf: number | null = null;
  private lastEmitted: number | null = null;

  /** Hides the tooltip (keeps the shift, as during a pan or a brush drag). */
  hide(): void {
    this.idx.set(null);
    this.rows.set([]);
  }

  /** Hides the tooltip and forgets its shift (pointer left the chart). */
  reset(): void {
    this.hide();
    this.shift.set(0);
    this.cancelShiftUpdate();
  }

  setContent(content: { header: string; rows: TooltipRow[] } | null): void {
    if (!content) {
      this.rows.set([]);
      return;
    }
    this.header.set(content.header);
    this.rows.set(content.rows);
  }

  /** Returns true when `idx` differs from the last index reported to listeners. */
  claimEmit(idx: number | null): boolean {
    if (idx === this.lastEmitted) return false;
    this.lastEmitted = idx;
    return true;
  }

  /**
   * On the next frame, measures the rendered tooltip and shifts it so both edges stay
   * inside the stack.
   */
  scheduleShiftUpdate(measure: () => { ttWidth: number; stackWidth: number } | null): void {
    this.cancelShiftUpdate();
    this.shiftRaf = requestAnimationFrame(() => {
      this.shiftRaf = null;
      if (this.idx() === null) return;
      const m = measure();
      if (!m) return;
      this.shift.set(tooltipEdgeShift(this.x(), m.ttWidth, m.stackWidth));
    });
  }

  cancelShiftUpdate(): void {
    if (this.shiftRaf !== null) {
      cancelAnimationFrame(this.shiftRaf);
      this.shiftRaf = null;
    }
  }
}
