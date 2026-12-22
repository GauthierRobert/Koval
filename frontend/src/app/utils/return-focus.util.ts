/** After this long without a focus, nobody else gave it back (see KeepFocusDirective). */
const FALLBACK_MS = 200;

/**
 * Gives the focus back to what opened a dialog, a drawer or a menu. When the opener is gone (the
 * row was deleted, the drawer is closed) the browser would leave it on the page body, and a
 * keyboard or screen reader user would start again from the top of the app: it then goes to the
 * content of the page.
 */
export function returnFocus(opener: HTMLElement | null, document: Document): void {
  if (opener?.isConnected && typeof opener.focus === 'function') {
    opener.focus({ preventScroll: true });
    if (document.activeElement === opener) return;
  }
  rescueFocus(document);
}

/** For a button that disappears when it is used and has no obvious successor. */
export function rescueFocus(document: Document): void {
  setTimeout(() => focusPageIfLost(document), FALLBACK_MS);
}

/** Puts the focus on the page content when nothing has it any more. */
export function focusPageIfLost(document: Document): void {
  const active = document.activeElement;
  if (active && active !== document.body && active.isConnected) return;
  document.getElementById('main-content')?.focus({ preventScroll: true });
}
