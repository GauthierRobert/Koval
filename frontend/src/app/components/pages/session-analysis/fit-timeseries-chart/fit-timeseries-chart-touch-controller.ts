import { minSpanSec, PlotGeometry } from './fit-timeseries-chart-viewport';
import { TouchScrubGesture } from './fit-timeseries-chart-touch';

/** What the touch controller needs from the chart component. */
export interface ChartTouchHost {
  readonly showTooltip: boolean;
  readonly isZoomed: boolean;
  readonly recordCount: number;
  readonly viewStartSec: number | null;
  readonly viewEndSec: number | null;
  fullDurationSec(): number;
  plotGeometry(): PlotGeometry | null;
  stackRect(): DOMRect;
  applyView(startSec: number, endSec: number): void;
  /** Hides the crosshair/tooltip (same as the mouse leaving the stack). */
  clearHover(): void;
  /** Moves the crosshair/tooltip to the given point of a canvas. */
  hoverAt(canvas: HTMLCanvasElement, clientX: number, clientY: number): void;
  detectChanges(): void;
  runInZone(fn: () => void): void;
}

/** Long-press (400ms hold) arms the tooltip on touch; a plain horizontal drag pans when zoomed. */
const LONG_PRESS_MS = 400;

/**
 * Touch interactions of the chart stack: long-press scrub tooltip, one-finger pan
 * when zoomed, two-finger pinch zoom. Holds the gesture state; the host owns the view.
 */
export class ChartTouchController {
  private readonly gesture = new TouchScrubGesture();
  private pinch: { startDist: number; startSpanSec: number; anchorSec: number } | null = null;
  private longPressTimer: ReturnType<typeof setTimeout> | null = null;
  private lastTouchX = 0;
  private lastTouchY = 0;
  // Touch pan anchors (same shape as the desktop Ctrl-drag pan).
  private touchPan: { startClientX: number; startViewStart: number; startViewEnd: number } | null =
    null;

  constructor(private readonly host: ChartTouchHost) {}

  onTouchStart(event: TouchEvent): void {
    if (event.touches.length >= 2) {
      this.cancelLongPress();
      this.beginPinch(event);
      return;
    }
    const touch = event.touches[0];
    if (!touch) return;
    const canvas = event.currentTarget as HTMLCanvasElement;
    this.gesture.begin(canvas, touch.clientX, touch.clientY);
    this.lastTouchX = touch.clientX;
    this.lastTouchY = touch.clientY;
    // Tooltip only appears after the long-press hold; until then a horizontal drag pans (when zoomed).
    if (this.host.showTooltip) this.scheduleLongPress(canvas);
  }

  onTouchEnd(event?: TouchEvent): void {
    // Suppress the browser's emulated mouse events (mousemove/click after a tap) so the
    // tooltip has exactly one entry point on touch: the long-press.
    if (event?.cancelable) event.preventDefault();
    // End the pinch once fewer than two fingers remain on the surface.
    if (!event || event.touches.length < 2) this.pinch = null;
    this.cancelLongPress();
    this.touchPan = null;
    this.gesture.end();
    this.host.clearHover();
  }

  onTouchMove(event: TouchEvent): void {
    if (event.touches.length >= 2) {
      this.cancelLongPress();
      this.handlePinchMove(event);
      return;
    }
    if (this.pinch) return;
    const touch = event.touches[0];
    const canvas = this.gesture.activeCanvas;
    if (!touch || !canvas) return;
    this.lastTouchX = touch.clientX;
    this.lastTouchY = touch.clientY;

    const resolved = this.gesture.classify(touch.clientX, touch.clientY, this.host.isZoomed);
    if (resolved === 'undecided') return; // jitter — keep waiting for the long-press
    if (resolved !== 'scrub') this.cancelLongPress();

    if (resolved === 'pan') {
      if (event.cancelable) event.preventDefault();
      this.applyTouchPan(touch.clientX);
      return;
    }
    if (resolved === 'scroll') {
      this.host.clearHover();
      this.host.detectChanges();
      return;
    }

    // Scrub (long-press armed): the finger drives the tooltip crosshair.
    this.host.hoverAt(canvas, touch.clientX, touch.clientY);
    this.host.detectChanges();
    if (event.cancelable) event.preventDefault();
  }

  private touchDist(a: Touch, b: Touch): number {
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  }

  private beginPinch(event: TouchEvent): void {
    const t1 = event.touches[0];
    const t2 = event.touches[1];
    if (!t1 || !t2 || this.host.recordCount < 2) return;
    const full = this.host.fullDurationSec();
    const geom = this.host.plotGeometry();
    if (!geom || full <= 0 || geom.cW <= 0) return;
    const rect = this.host.stackRect();
    const midX = (t1.clientX + t2.clientX) / 2 - rect.left;
    const vStart = this.host.viewStartSec ?? 0;
    const vEnd = this.host.viewEndSec ?? full;
    const span = vEnd - vStart;
    const fx = Math.max(0, Math.min(1, (midX - geom.mL) / geom.cW));
    this.pinch = {
      startDist: this.touchDist(t1, t2),
      startSpanSec: span,
      anchorSec: vStart + fx * span,
    };
    this.host.clearHover();
  }

  private handlePinchMove(event: TouchEvent): void {
    if (!this.pinch) {
      this.beginPinch(event);
      return;
    }
    const t1 = event.touches[0];
    const t2 = event.touches[1];
    if (!t1 || !t2) return;
    if (event.cancelable) event.preventDefault();
    const full = this.host.fullDurationSec();
    const geom = this.host.plotGeometry();
    if (!geom || full <= 0 || geom.cW <= 0 || this.pinch.startDist <= 0) return;
    const rect = this.host.stackRect();
    const midX = (t1.clientX + t2.clientX) / 2 - rect.left;
    const scale = this.touchDist(t1, t2) / this.pinch.startDist;
    const newSpan = Math.max(
      minSpanSec(full),
      Math.min(full, this.pinch.startSpanSec / (scale || 1)),
    );
    const fx = Math.max(0, Math.min(1, (midX - geom.mL) / geom.cW));
    const newStart = this.pinch.anchorSec - fx * newSpan;
    this.host.runInZone(() => {
      this.host.applyView(newStart, newStart + newSpan);
      this.host.detectChanges();
    });
  }

  private scheduleLongPress(canvas: HTMLCanvasElement): void {
    this.cancelLongPress();
    this.longPressTimer = setTimeout(() => {
      this.longPressTimer = null;
      // Only arm the tooltip if the finger hasn't committed to a pan/scroll.
      if (!this.gesture.forceScrub()) return;
      navigator.vibrate?.(15);
      this.host.runInZone(() => {
        this.host.hoverAt(canvas, this.lastTouchX, this.lastTouchY);
        this.host.detectChanges();
      });
    }, LONG_PRESS_MS);
  }

  private cancelLongPress(): void {
    if (this.longPressTimer !== null) {
      clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
  }

  private applyTouchPan(clientX: number): void {
    if (!this.touchPan) {
      const full = this.host.fullDurationSec();
      if (full <= 0) return;
      this.touchPan = {
        startClientX: clientX,
        startViewStart: this.host.viewStartSec ?? 0,
        startViewEnd: this.host.viewEndSec ?? full,
      };
      return;
    }
    const geom = this.host.plotGeometry();
    if (!geom || geom.cW <= 0) return;
    const span = this.touchPan.startViewEnd - this.touchPan.startViewStart;
    if (span <= 0) return;
    const shift = -((clientX - this.touchPan.startClientX) / geom.cW) * span;
    const pan = this.touchPan;
    this.host.runInZone(() => {
      this.host.applyView(pan.startViewStart + shift, pan.startViewEnd + shift);
      this.host.detectChanges();
    });
  }
}
