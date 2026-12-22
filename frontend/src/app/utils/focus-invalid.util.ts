import { afterNextRender, ElementRef, Injector } from '@angular/core';

const INVALID = '[aria-invalid="true"]';

/** The first field marked `aria-invalid` in the form, wherever its dialog was moved to. */
export function firstInvalid(host: HTMLElement): HTMLElement | null {
  const inside = host.querySelector<HTMLElement>(INVALID);
  if (inside) return inside;
  // An open dialog hangs on <body>, not in its component: the last one is on top.
  const dialogs = host.ownerDocument.querySelectorAll('app-modal-shell');
  return dialogs[dialogs.length - 1]?.querySelector<HTMLElement>(INVALID) ?? null;
}

/**
 * After a submit that was refused, puts the cursor in the first field marked `aria-invalid`, once
 * the marks are on screen. `host` is the form's component.
 */
export function focusFirstInvalid(
  host: ElementRef<HTMLElement> | HTMLElement,
  injector: Injector,
): void {
  const root = host instanceof ElementRef ? host.nativeElement : host;
  afterNextRender({ read: () => firstInvalid(root)?.focus() }, { injector });
}
