import { Directive, EventEmitter, OnDestroy, OnInit, Output, inject } from '@angular/core';
import { ModalStackRef, ModalStackService } from '../modal-shell/modal-stack.service';

/**
 * Emits when Escape is pressed while this element is the top-most open overlay.
 * For lightweight overlays that are not dialogs (drawers, palettes, popovers); real
 * dialogs use `<app-modal-shell>`, which shares the same stack.
 *
 *   <div class="drawer-backdrop" (click)="close()" (appCloseOnEscape)="close()">
 */
@Directive({
  selector: '[appCloseOnEscape]',
  standalone: true,
})
export class CloseOnEscapeDirective implements OnInit, OnDestroy {
  private readonly stack = inject(ModalStackService);
  private ref: ModalStackRef | null = null;

  @Output() readonly appCloseOnEscape = new EventEmitter<void>();

  ngOnInit(): void {
    this.ref = this.stack.register({
      dismiss: () => this.appCloseOnEscape.emit(),
      history: false,
      lockScroll: false,
    });
  }

  ngOnDestroy(): void {
    this.ref?.release();
  }
}
