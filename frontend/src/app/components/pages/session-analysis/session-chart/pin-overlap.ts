import {
  afterNextRender,
  afterRenderEffect,
  DestroyRef,
  ElementRef,
  inject,
  Signal,
  signal,
} from '@angular/core';

const HYSTERESIS_PX = 8;

/**
 * True once the block under the pinned header (`below`) has scrolled up behind it, i.e. the
 * header is stuck and floats over the page. Listens to scrolls of any ancestor (capture),
 * throttled to one check per frame; `pinnedNow` is a signal read, checked again when it changes
 * (on a phone the header is only sticky while something is selected).
 * Call in an injection context.
 */
export function pinOverlapped(
  pinned: () => ElementRef<HTMLElement> | undefined,
  below: () => ElementRef<HTMLElement> | undefined,
  pinnedNow: () => boolean,
): Signal<boolean> {
  const overlapped = signal(false);
  const destroyRef = inject(DestroyRef);
  let recheck: (() => void) | null = null;
  afterRenderEffect(() => {
    pinnedNow();
    recheck?.();
  });
  afterNextRender(() => {
    let frame = 0;
    const check = () => {
      frame = 0;
      const pin = pinned()?.nativeElement;
      const rest = below()?.nativeElement;
      if (!pin || !rest) return;
      const pinBottom = pin.getBoundingClientRect().bottom;
      const restBottom = rest.getBoundingClientRect().bottom;
      if (!overlapped() && restBottom < pinBottom - HYSTERESIS_PX) overlapped.set(true);
      else if (overlapped() && restBottom > pinBottom + HYSTERESIS_PX) overlapped.set(false);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    recheck = onScroll;
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    destroyRef.onDestroy(() => {
      document.removeEventListener('scroll', onScroll, { capture: true });
      if (frame) cancelAnimationFrame(frame);
    });
  });
  return overlapped.asReadonly();
}
