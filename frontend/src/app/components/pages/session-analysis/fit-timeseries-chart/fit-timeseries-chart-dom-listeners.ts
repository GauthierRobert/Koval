import { NgZone } from '@angular/core';
import {
  attachTouchMoveListeners,
  detachTouchMoveListeners,
  syncObservedCanvases,
} from './fit-timeseries-chart-touch';

/** Callbacks the chart provides for the DOM events it listens to by hand. */
export interface ChartDomHandlers {
  /** A visible canvas changed size. */
  resize(): void;
  wheel(e: WheelEvent): void;
  touchMove(e: TouchEvent): void;
  windowMouseUp(): void;
  keyDown(e: KeyboardEvent): void;
}

/**
 * Listeners the template can't declare: the ResizeObserver on every visible canvas,
 * non-passive wheel/touchmove listeners (outside Angular, so they can preventDefault)
 * and the window mouseup/keydown that end a drag or clear the brush.
 */
export class ChartDomListeners {
  private resizeObserver: ResizeObserver | null = null;
  private readonly observed = new Set<HTMLCanvasElement>();
  private stack: HTMLElement | null = null;
  private windowMouseUp = false;
  private windowKeyDown = false;
  private touchCanvases: (HTMLCanvasElement | undefined)[] = [];

  private readonly onWheel = (e: WheelEvent) => this.handlers.wheel(e);
  private readonly onTouchMove = (e: TouchEvent) => this.handlers.touchMove(e);
  private readonly onMouseUp = () => this.handlers.windowMouseUp();
  private readonly onKeyDown = (e: KeyboardEvent) => this.handlers.keyDown(e);

  constructor(
    private readonly handlers: ChartDomHandlers,
    private readonly zone: NgZone,
  ) {}

  /** Creates the ResizeObserver; window listeners only on desktop (keydown only with the brush). */
  init(opts: { desktop: boolean; brush: boolean }): void {
    this.resizeObserver = new ResizeObserver(() => this.handlers.resize());
    if (opts.desktop) {
      // mouseup also ends a Ctrl-drag pan, which is enabled independently of brush.
      window.addEventListener('mouseup', this.onMouseUp);
      this.windowMouseUp = true;
      if (opts.brush) {
        window.addEventListener('keydown', this.onKeyDown);
        this.windowKeyDown = true;
      }
    }
  }

  /**
   * Follows the canvases currently rendered (they mount/unmount with the lane toggles):
   * all of them are observed for size, the plot lanes get the touchmove listener.
   */
  syncCanvases(
    observed: (HTMLCanvasElement | null | undefined)[],
    lanes: (HTMLCanvasElement | null | undefined)[],
  ): void {
    const present = (c: HTMLCanvasElement | null | undefined) => c ?? undefined;
    if (this.resizeObserver) {
      syncObservedCanvases(this.resizeObserver, this.observed, observed.map(present));
    }
    const touch = lanes.map(present);
    this.touchCanvases = touch;
    this.zone.runOutsideAngular(() => attachTouchMoveListeners(touch, this.onTouchMove));
  }

  /** Wheel zoom must be non-passive to stop the browser's Ctrl+wheel page zoom. */
  listenWheel(stack: HTMLElement | undefined): void {
    if (!stack) return;
    this.stack = stack;
    this.zone.runOutsideAngular(() =>
      stack.addEventListener('wheel', this.onWheel, { passive: false }),
    );
  }

  destroy(): void {
    this.resizeObserver?.disconnect();
    detachTouchMoveListeners(this.touchCanvases, this.onTouchMove);
    this.stack?.removeEventListener('wheel', this.onWheel);
    if (this.windowMouseUp) window.removeEventListener('mouseup', this.onMouseUp);
    if (this.windowKeyDown) window.removeEventListener('keydown', this.onKeyDown);
  }
}
