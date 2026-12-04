/** What the pointer gestures on the plot resolve to, in plot-relative pixels. */
export interface PointerCallbacks {
  hover(x: number | null): void;
  /** A drag in progress (`done` false) or finished (`done` true). */
  select(x0: number, x1: number, done: boolean): void;
  /** A click/tap that was not a drag. */
  tap(x: number): void;
  zoom(x: number, factor: number): void;
  /** Returns false when there is nothing to pan (not zoomed): the page scrolls instead. */
  pan(dx: number): boolean;
  reset(): void;
}

const DRAG_THRESHOLD_PX = 4;
const LONG_PRESS_MS = 380;
const TOUCH_SLOP_PX = 8;

/**
 * Pointer gestures for the timeline, mouse and touch alike:
 * - mouse: move = cursor, drag = select, Ctrl/⌘ + wheel = zoom, Shift + wheel or trackpad
 *   swipe = pan, double-click = reset zoom;
 * - touch: horizontal swipe = scrub the cursor (vertical swipes keep scrolling the page),
 *   touch-and-hold then drag = select, tap = place the cursor.
 */
export class ChartPointer {
  private dragStart: number | null = null;
  private dragging = false;
  private touch: { x: number; y: number; selecting: boolean } | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly listeners: [string, EventListener, AddEventListenerOptions?][] = [];

  constructor(
    private readonly el: HTMLElement,
    private readonly cb: PointerCallbacks,
  ) {
    this.on('pointerdown', (e) => this.down(e as PointerEvent));
    this.on('pointermove', (e) => this.move(e as PointerEvent));
    this.on('pointerup', (e) => this.up(e as PointerEvent));
    this.on('pointercancel', () => this.cancel());
    this.on('pointerleave', (e) => {
      if ((e as PointerEvent).pointerType === 'mouse' && this.dragStart === null) cb.hover(null);
    });
    this.on('dblclick', () => cb.reset());
    this.on('wheel', (e) => this.wheel(e as WheelEvent), { passive: false });
  }

  destroy(): void {
    this.clearTimer();
    for (const [type, fn, opts] of this.listeners) this.el.removeEventListener(type, fn, opts);
  }

  private on(type: string, fn: EventListener, opts?: AddEventListenerOptions): void {
    this.el.addEventListener(type, fn, opts);
    this.listeners.push([type, fn, opts]);
  }

  private x(e: PointerEvent | WheelEvent): number {
    return e.clientX - this.el.getBoundingClientRect().left;
  }

  private down(e: PointerEvent): void {
    const x = this.x(e);
    if (e.pointerType === 'mouse') {
      if (e.button !== 0) return;
      this.dragStart = x;
      this.dragging = false;
      this.el.setPointerCapture(e.pointerId);
      return;
    }
    this.touch = { x, y: e.clientY, selecting: false };
    this.cb.hover(x);
    this.clearTimer();
    this.timer = setTimeout(() => {
      if (!this.touch) return;
      this.touch.selecting = true;
      this.dragStart = this.touch.x;
      navigator.vibrate?.(8);
      this.cb.select(this.dragStart, this.dragStart, false);
    }, LONG_PRESS_MS);
  }

  private move(e: PointerEvent): void {
    const x = this.x(e);
    if (e.pointerType === 'mouse') {
      if (this.dragStart !== null) {
        if (!this.dragging && Math.abs(x - this.dragStart) > DRAG_THRESHOLD_PX)
          this.dragging = true;
        if (this.dragging) this.cb.select(this.dragStart, x, false);
      }
      this.cb.hover(x);
      return;
    }
    if (!this.touch) return;
    if (this.touch.selecting && this.dragStart !== null) {
      this.cb.select(this.dragStart, x, false);
      this.cb.hover(x);
      return;
    }
    if (Math.hypot(x - this.touch.x, e.clientY - this.touch.y) > TOUCH_SLOP_PX) this.clearTimer();
    this.cb.hover(x);
  }

  private up(e: PointerEvent): void {
    const x = this.x(e);
    this.clearTimer();
    if (e.pointerType === 'mouse') {
      if (this.dragStart !== null && this.dragging) this.cb.select(this.dragStart, x, true);
      else if (this.dragStart !== null) this.cb.tap(x);
      this.dragStart = null;
      this.dragging = false;
      return;
    }
    if (this.touch?.selecting && this.dragStart !== null) this.cb.select(this.dragStart, x, true);
    else if (this.touch) this.cb.tap(x);
    this.touch = null;
    this.dragStart = null;
  }

  private cancel(): void {
    // The browser took over (vertical scroll): drop the gesture, keep the last cursor.
    this.clearTimer();
    this.touch = null;
    this.dragStart = null;
    this.dragging = false;
  }

  private wheel(e: WheelEvent): void {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      this.cb.zoom(this.x(e), Math.exp(e.deltaY * 0.002));
      return;
    }
    const dx = e.shiftKey ? e.deltaY : Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : 0;
    if (dx !== 0 && this.cb.pan(dx)) e.preventDefault();
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
