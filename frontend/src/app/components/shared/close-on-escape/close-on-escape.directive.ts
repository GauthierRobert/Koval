import { DOCUMENT } from '@angular/common';
import {
  booleanAttribute,
  Directive,
  EventEmitter,
  inject,
  input,
  OnDestroy,
  OnInit,
  Output,
} from '@angular/core';
import { returnFocus } from '../../../utils/return-focus.util';
import { ModalStackRef, ModalStackService } from '../modal-shell/modal-stack.service';

/**
 * Emits when Escape is pressed while this element is the top-most open overlay.
 * For lightweight overlays that are not dialogs (drawers, palettes, popovers); real
 * dialogs use `<app-modal-shell>`, which shares the same stack.
 *
 *   <div class="drawer-backdrop" (click)="close()" (appCloseOnEscape)="close()">
 *
 * With `closeOnBack` it behaves as a dialog towards the user: the phone back button closes it
 * instead of leaving the page, the page behind does not scroll, and the focus goes back to what
 * opened it.
 */
@Directive({
  selector: '[appCloseOnEscape]',
  standalone: true,
})
export class CloseOnEscapeDirective implements OnInit, OnDestroy {
  private readonly stack = inject(ModalStackService);
  private readonly document = inject(DOCUMENT);
  private ref: ModalStackRef | null = null;
  private opener: HTMLElement | null = null;

  readonly closeOnBack = input(false, { transform: booleanAttribute });

  @Output() readonly appCloseOnEscape = new EventEmitter<void>();

  ngOnInit(): void {
    const modal = this.closeOnBack();
    if (modal) this.opener = this.document.activeElement as HTMLElement | null;
    this.ref = this.stack.register({
      dismiss: () => this.appCloseOnEscape.emit(),
      history: modal,
      lockScroll: modal,
    });
  }

  ngOnDestroy(): void {
    this.ref?.release();
    const inDialog = this.document.activeElement?.closest('.modal-shell-host');
    if (this.opener && !inDialog) returnFocus(this.opener, this.document);
  }
}
