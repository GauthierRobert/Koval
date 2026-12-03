import { Directive, EventEmitter, HostListener, OnDestroy, OnInit, Output } from '@angular/core';

/** Open instances, oldest first — only the most recently opened dialog reacts to Escape. */
const openStack: CloseOnEscapeDirective[] = [];

/**
 * Emits when Escape is pressed while this element is the top-most open dialog.
 * Put it on a modal backdrop next to its click-to-close handler:
 *
 *   <div class="modal-backdrop" (click)="close()" (appCloseOnEscape)="close()">
 */
@Directive({
  selector: '[appCloseOnEscape]',
  standalone: true,
})
export class CloseOnEscapeDirective implements OnInit, OnDestroy {
  @Output() readonly appCloseOnEscape = new EventEmitter<void>();

  ngOnInit(): void {
    openStack.push(this);
  }

  ngOnDestroy(): void {
    const i = openStack.indexOf(this);
    if (i >= 0) openStack.splice(i, 1);
  }

  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: Event): void {
    if (openStack[openStack.length - 1] !== this || event.defaultPrevented) return;
    event.preventDefault();
    this.appCloseOnEscape.emit();
  }
}
