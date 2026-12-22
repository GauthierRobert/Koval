import { afterNextRender, Directive, ElementRef, inject, Injector, Input } from '@angular/core';
import { ModalStackService } from '../../shared/modal-shell/modal-stack.service';

/**
 * Brings the keyboard focus onto its host when the condition turns true: a ride surface
 * that just took over the screen (the game after Start, the data screen after a switch).
 * The control that was focused is gone by then, and Tab would start again from the top of
 * a page nobody sees. Leaves the focus alone when it is already inside, or in a dialog.
 */
@Directive({
  selector: '[appFocusWhen]',
  standalone: true,
  host: { tabindex: '-1', '[style.outline]': '"none"' },
})
export class FocusWhenDirective {
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector = inject(Injector);
  private readonly modals = inject(ModalStackService);
  private on: unknown = false;

  /** True, or the name of what the host shows: another name takes the focus again. */
  @Input() set appFocusWhen(on: unknown) {
    if (on && on !== this.on) afterNextRender(() => this.focus(), { injector: this.injector });
    this.on = on;
  }

  private focus(): void {
    const el = this.host.nativeElement;
    if (!this.on || this.modals.openCount > 0 || el.contains(document.activeElement)) return;
    el.focus({ preventScroll: true });
  }
}
