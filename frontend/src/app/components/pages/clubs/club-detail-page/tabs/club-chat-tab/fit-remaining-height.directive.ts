import { afterNextRender, DestroyRef, Directive, ElementRef, inject } from '@angular/core';

/**
 * Sets `--fit-height` on the host to the space left below it in its scroll container,
 * so a full-height panel (the club chat) shows its composer without scrolling the page.
 */
@Directive({ selector: '[appFitRemainingHeight]', standalone: true })
export class FitRemainingHeightDirective {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    const fit = () => this.fit();
    afterNextRender(fit);
    window.addEventListener('resize', fit, { passive: true });
    inject(DestroyRef).onDestroy(() => window.removeEventListener('resize', fit));
  }

  private fit(): void {
    const container = this.scrollParent();
    const containerTop = container ? container.getBoundingClientRect().top : 0;
    const scrollTop = container ? container.scrollTop : window.scrollY;
    const viewport = container ? container.clientHeight : window.innerHeight;
    const top = this.el.getBoundingClientRect().top - containerTop + scrollTop;
    this.el.style.setProperty('--fit-height', `${viewport - top}px`);
    // Trailing padding below the host would still make the page scroll: take it off too.
    const overflow = container ? container.scrollHeight - container.clientHeight : 0;
    if (overflow > 0) this.el.style.setProperty('--fit-height', `${viewport - top - overflow}px`);
  }

  private scrollParent(): HTMLElement | null {
    for (let p = this.el.parentElement; p; p = p.parentElement) {
      const { overflowY } = getComputedStyle(p);
      if ((overflowY === 'auto' || overflowY === 'scroll') && p.scrollHeight >= p.clientHeight) {
        return p;
      }
    }
    return null;
  }
}
