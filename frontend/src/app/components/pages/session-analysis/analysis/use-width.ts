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

/** `5 s`, `1 min`, `1 h 30` — for log-duration axes and tooltips. */
export function formatDuration(sec: number): string {
  if (sec < 60) return `${sec} s`;
  if (sec < 3600) return `${Math.round(sec / 60)} min`;
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}
