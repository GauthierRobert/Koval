import {
  Directive,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  inject,
} from '@angular/core';

/**
 * Emits whenever the host element is in view — put it on the "load more" control at the end of
 * a paged list so the next page loads on its own. The observer has no root, so it also works
 * inside a nested scroll container (ancestors clip the intersection).
 *
 * An observer only reports changes, so bind `infiniteScrollKey` to something that changes when
 * a page arrives (e.g. the list length): the host is then checked again and keeps loading while
 * it is still visible. Without IntersectionObserver the host stays a plain clickable control.
 *
 *   <button (click)="more()" (appInfiniteScroll)="more()" [infiniteScrollKey]="list.length">
 */
@Directive({
  selector: '[appInfiniteScroll]',
  standalone: true,
})
export class InfiniteScrollDirective implements OnInit, OnChanges, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private observer: IntersectionObserver | null = null;

  @Input() infiniteScrollKey: unknown;
  @Output() readonly appInfiniteScroll = new EventEmitter<void>();

  ngOnInit(): void {
    if (typeof IntersectionObserver === 'undefined') return;
    this.observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) this.appInfiniteScroll.emit();
    });
    this.observer.observe(this.host.nativeElement);
  }

  ngOnChanges(): void {
    if (!this.observer) return;
    // Re-observing delivers a fresh initial entry for the current position.
    this.observer.unobserve(this.host.nativeElement);
    this.observer.observe(this.host.nativeElement);
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }
}
