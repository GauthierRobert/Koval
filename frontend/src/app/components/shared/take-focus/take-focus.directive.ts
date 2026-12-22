import { afterNextRender, Directive, ElementRef, inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';

/**
 * On a message that replaces the control that was just used ("Saved" instead of the save bar): it
 * takes the keyboard focus over when that control left with it. Otherwise the focus falls back to
 * the page body and Tab starts again from the top. A focus that is elsewhere stays there.
 */
@Directive({
  selector: '[appTakeFocus]',
  standalone: true,
  host: { tabindex: '-1' },
})
export class TakeFocusDirective {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly document = inject(DOCUMENT);

  constructor() {
    afterNextRender(() => {
      const active = this.document.activeElement;
      if (!active || active === this.document.body) this.host.focus({ preventScroll: true });
    });
  }
}
