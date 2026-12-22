import {
  AfterViewInit,
  Directive,
  ElementRef,
  inject,
  input,
  NgZone,
  OnDestroy,
  output,
} from '@angular/core';

/** How far a finger goes before it is clear whether it reads the chart or scrolls the page. */
const DECIDED_PX = 4;

/**
 * Reads a bar chart with a finger: `(barScrub)` gives the index of the bar under it, null once it is
 * lifted. A sideways move stays on the chart; a vertical one is left to the page, which scrolls.
 *
 *   <div appBarScrub=".bar" (barScrub)="active.set($event)"> … <div class="bar"> … </div>
 */
@Directive({
  selector: '[appBarScrub]',
  standalone: true,
  host: {
    '(touchstart)': 'onTouchStart($event)',
    '(touchend)': 'end()',
    '(touchcancel)': 'end()',
  },
})
export class BarScrubDirective implements AfterViewInit, OnDestroy {
  /** CSS selector of the bars, in reading order. */
  readonly bars = input.required<string>({ alias: 'appBarScrub' });
  readonly barScrub = output<number | null>();

  private readonly host: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly zone = inject(NgZone);
  private readonly moveListener = (e: TouchEvent) => this.onTouchMove(e);

  private startX = 0;
  private startY = 0;
  private gesture: 'undecided' | 'scrub' | 'scroll' = 'undecided';

  ngAfterViewInit(): void {
    // Native listener (passive: false) so scrubbing can preventDefault to block page scroll.
    this.zone.runOutsideAngular(() => {
      this.host.addEventListener('touchmove', this.moveListener, { passive: false });
    });
  }

  ngOnDestroy(): void {
    this.host.removeEventListener('touchmove', this.moveListener);
  }

  onTouchStart(event: TouchEvent): void {
    const touch = event.touches[0];
    if (!touch) return;
    this.startX = touch.clientX;
    this.startY = touch.clientY;
    this.gesture = 'undecided';
    this.pointAt(touch.clientX);
  }

  end(): void {
    this.gesture = 'undecided';
    this.barScrub.emit(null);
  }

  private onTouchMove(event: TouchEvent): void {
    const touch = event.touches[0];
    if (!touch || this.gesture === 'scroll') return;

    if (this.gesture === 'undecided') {
      const dx = Math.abs(touch.clientX - this.startX);
      const dy = Math.abs(touch.clientY - this.startY);
      if (dx >= DECIDED_PX || dy >= DECIDED_PX) {
        this.gesture = dx >= dy ? 'scrub' : 'scroll';
        if (this.gesture === 'scroll') return this.barScrub.emit(null);
      }
    }

    this.pointAt(touch.clientX);
    if (this.gesture === 'scrub' && event.cancelable) event.preventDefault();
  }

  /** The bar under `clientX`, or the nearest end of the chart. The gaps belong to their bar. */
  private pointAt(clientX: number): void {
    const bars = Array.from(this.host.querySelectorAll<HTMLElement>(this.bars()));
    if (!bars.length) return;
    const under = bars.findIndex((bar) => {
      const r = bar.getBoundingClientRect();
      return clientX >= r.left - 1 && clientX <= r.right + 1;
    });
    const beyond = clientX < bars[0].getBoundingClientRect().left ? 0 : bars.length - 1;
    this.barScrub.emit(under >= 0 ? under : beyond);
  }
}
