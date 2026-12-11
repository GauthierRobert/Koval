/** Distance to the viewport edges, gap above the head, tail kept off the corners. */
const MARGIN_PX = 8;
const GAP_PX = 8;
const TAIL_INSET_PX = 14;

/**
 * Keeps grandma's speech bubble over her head with direct style writes (no change
 * detection). Its size is measured only when it changes (a new line, a resized window) and
 * the styles are written only when she moved on screen: a still frame costs the browser no
 * style or layout work.
 */
export class SpeechBubblePlacer {
  private readonly size = { width: 0, height: 0, viewport: 0 };
  private observer?: ResizeObserver;
  private observed?: HTMLElement;
  private placement = '';

  /** `head`: grandma's head in CSS pixels of the viewport, or null when she is off screen. */
  place(el: HTMLElement | undefined, head: { x: number; y: number } | null): void {
    if (!el) return;
    this.observe(el);
    if (!head) {
      this.write(el, 'hidden', '', '');
      return;
    }
    // Kept inside the viewport (on a phone grandma is often near an edge); the tail still
    // points at her head.
    const { width, height, viewport } = this.size;
    const maxX = (viewport || width) - MARGIN_PX - width;
    const left = clamp(head.x - width / 2, MARGIN_PX, Math.max(MARGIN_PX, maxX));
    const top = Math.max(MARGIN_PX, head.y - height - GAP_PX);
    const tail = clamp(head.x - left, TAIL_INSET_PX, width - TAIL_INSET_PX);
    this.write(
      el,
      'visible',
      `translate(${Math.round(left)}px, ${Math.round(top)}px)`,
      `${Math.round(tail)}px`,
    );
  }

  dispose(): void {
    this.observer?.disconnect();
    this.observed = undefined;
  }

  private write(el: HTMLElement, visibility: string, transform: string, tail: string): void {
    const placement = visibility + transform + tail;
    if (placement === this.placement) return;
    this.placement = placement;
    el.style.visibility = visibility;
    if (!transform) return;
    el.style.transform = transform;
    el.style.setProperty('--tail-x', tail);
  }

  /** The bubble element comes and goes with the template: follow the current one. */
  private observe(el: HTMLElement): void {
    if (el === this.observed) return;
    this.observed = el;
    this.placement = '';
    this.observer?.disconnect();
    const measure = () => {
      this.size.width = el.offsetWidth;
      this.size.height = el.offsetHeight;
      this.size.viewport = el.parentElement?.clientWidth ?? 0;
    };
    measure();
    this.observer = new ResizeObserver(measure);
    this.observer.observe(el);
    if (el.parentElement) this.observer.observe(el.parentElement);
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
