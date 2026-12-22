import { afterNextRender, DestroyRef, ElementRef, inject, Signal, signal } from '@angular/core';

/**
 * Live content width of an element (ResizeObserver), for charts drawn at their real pixel size
 * rather than scaled from a viewBox (which would also scale their text). Call in an injection
 * context; the element is read after the first render.
 */
export function elementWidth(el: () => ElementRef<HTMLElement> | undefined): Signal<number> {
  const width = signal(0);
  const destroyRef = inject(DestroyRef);
  afterNextRender(() => {
    const node = el()?.nativeElement;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([entry]) => width.set(Math.round(entry.contentRect.width)));
    ro.observe(node);
    destroyRef.onDestroy(() => ro.disconnect());
  });
  return width.asReadonly();
}
