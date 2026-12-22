import { DestroyRef, Directive, ElementRef, inject, NgZone } from '@angular/core';
import { DOCUMENT } from '@angular/common';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]';
/** While a dialog or menu has the focus, how often and how long to look whether it closed. */
const OVERLAY_CHECK_MS = 100;
const OVERLAY_CHECKS = 100;

/** Not in jsdom, where nothing has a layout: everything counts as shown there. */
const isShown = (element: HTMLElement) => element.checkVisibility?.() ?? true;

/**
 * Put it on a list or a group of buttons whose content changes when it is used: a "Join" that
 * becomes "Leave", a row that is deleted, a button greyed out while it saves. The browser then
 * drops the focus on the page body, and a keyboard or screen reader user starts again from the
 * top. This directive gives it back: to the same control when it can be used again, else to the
 * one that took its place, else to the element itself.
 */
@Directive({
  selector: '[appKeepFocus]',
  standalone: true,
})
export class KeepFocusDirective {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly document = inject(DOCUMENT);

  /** The control last used in here. */
  private last: HTMLElement | null = null;
  /** Where it was: from its closest parent up to the host, its place among their controls. */
  private places: { parent: HTMLElement; index: number }[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    inject(NgZone).runOutsideAngular(() => {
      const onFocusIn = (event: FocusEvent) => this.remember(event.target as HTMLElement);
      const onFocusOut = (event: FocusEvent) => this.forgetIfLeft(event);
      const observer = new MutationObserver(() => this.check());
      this.document.addEventListener('focusin', onFocusIn);
      this.host.addEventListener('focusout', onFocusOut);
      observer.observe(this.host, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['disabled'],
      });
      inject(DestroyRef).onDestroy(() => {
        this.document.removeEventListener('focusin', onFocusIn);
        this.host.removeEventListener('focusout', onFocusOut);
        observer.disconnect();
        if (this.timer) clearTimeout(this.timer);
      });
    });
  }

  private remember(target: HTMLElement): void {
    if (this.host.contains(target)) {
      if (target === this.host) return;
      this.last = target;
      this.places = [];
      for (let parent = target.parentElement; parent; parent = parent.parentElement) {
        const index = this.focusable(parent).indexOf(target);
        this.places.push({ parent, index: Math.max(index, 0) });
        if (parent === this.host) break;
      }
    } else if (!this.isOverlay(target)) {
      // The user went somewhere else on the page.
      this.last = null;
    }
  }

  /**
   * A control that is still usable lost the focus to nothing: the user pressed an empty part of the
   * page or closed the phone keyboard. Giving it back at the next change would reopen the keyboard.
   */
  private forgetIfLeft(event: FocusEvent): void {
    const { last } = this;
    if (event.relatedTarget || event.target !== last || !last) return;
    setTimeout(() => {
      const nowhere = this.document.activeElement === this.document.body;
      const windowLeft = !this.document.hasFocus();
      const usable = last.isConnected && isShown(last) && last.matches(FOCUSABLE);
      if (this.last === last && nowhere && usable && !windowLeft) this.last = null;
    });
  }

  private check(checksLeft = OVERLAY_CHECKS): void {
    const { last } = this;
    if (!last) return;
    const active = this.document.activeElement as HTMLElement | null;
    // On the frame of the dialog around the host: that is where the dialog catches a lost focus.
    const onFrame = active !== this.host && !!active?.contains(this.host);
    const lost = !active || active === this.document.body || onFrame;
    if (!lost) {
      // A dialog that removed its own opener has nothing to give the focus back to.
      if (!last.isConnected && this.isOverlay(active) && checksLeft > 0) {
        if (this.timer) clearTimeout(this.timer);
        this.timer = setTimeout(() => this.check(checksLeft - 1), OVERLAY_CHECK_MS);
      }
      return;
    }
    if (!last.isConnected || !isShown(last)) this.takeOver().focus({ preventScroll: true });
    else if (last.matches(FOCUSABLE)) last.focus({ preventScroll: true });
    // Else it is greyed out for now: enabling it again calls back here.
  }

  /** The neighbour in the smallest part that is still there: the next row, not the next section. */
  private takeOver(): HTMLElement {
    for (const { parent, index } of this.places) {
      if (!parent.isConnected || !this.host.contains(parent)) continue;
      const all = this.focusable(parent);
      const next = all[Math.min(index, all.length - 1)];
      if (next) return next;
    }
    if (!this.host.hasAttribute('tabindex')) this.host.tabIndex = -1;
    return this.host;
  }

  private focusable(within: HTMLElement): HTMLElement[] {
    return Array.from(within.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(isShown);
  }

  private isOverlay(element: Element): boolean {
    return !!element.closest('[role="dialog"], [role="alertdialog"], .cdk-overlay-container');
  }
}
