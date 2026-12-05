import { DOCUMENT } from '@angular/common';
import { Injectable, NgZone, OnDestroy, inject } from '@angular/core';
import { Router } from '@angular/router';

/** History-state key marking an entry pushed for an open dialog. */
export const MODAL_HISTORY_KEY = 'kovalModal';

export interface ModalStackOptions {
  /** Called when Escape or the back button asks the top dialog to close. */
  dismiss: () => void;
  /** Return false to refuse a dismissal (e.g. while a save is in flight). */
  canDismiss?: () => boolean;
  /**
   * Push a browser-history entry so the phone / browser back button closes this dialog
   * instead of leaving the page. Default true.
   */
  history?: boolean;
  /** Stop the page behind from scrolling while open. Default true. */
  lockScroll?: boolean;
}

export interface ModalStackRef {
  readonly id: number;
  /** True while this dialog is the top-most one. */
  isTop(): boolean;
  /** Remove the dialog from the stack. Safe to call more than once. */
  release(): void;
}

interface Entry {
  id: number;
  options: ModalStackOptions;
}

/**
 * Single owner of the cross-cutting behaviour every dialog shares:
 * - Escape closes only the top-most dialog,
 * - the back button (Android, iOS swipe-back, browser) closes the top dialog,
 * - the page behind stops scrolling while any dialog is open.
 */
@Injectable({ providedIn: 'root' })
export class ModalStackService implements OnDestroy {
  private readonly document = inject(DOCUMENT);
  private readonly zone = inject(NgZone);
  private readonly router = inject(Router, { optional: true });

  private readonly stack: Entry[] = [];
  /** Ids of open dialogs that own a history entry, oldest first. */
  private readonly historyIds: number[] = [];
  private nextId = 1;
  private listening = false;

  private readonly onKeydown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    const top = this.stack[this.stack.length - 1];
    if (!top) return;
    event.preventDefault();
    this.zone.run(() => this.tryDismiss(top));
  };

  private readonly onPopState = (event: PopStateEvent): void => {
    const target = (event.state as Record<string, unknown> | null)?.[MODAL_HISTORY_KEY];
    this.zone.run(() => this.unwindHistoryTo(typeof target === 'number' ? target : null));
  };

  ngOnDestroy(): void {
    this.stack.length = 0;
    this.historyIds.length = 0;
    this.stopListening();
    this.syncScrollLock();
  }

  get openCount(): number {
    return this.stack.length;
  }

  register(options: ModalStackOptions): ModalStackRef {
    const entry: Entry = { id: this.nextId++, options };
    this.stack.push(entry);
    this.ensureListening();
    this.syncScrollLock();
    // A dialog opened by a navigation guard must not add an entry the router then overwrites.
    if (options.history !== false && !this.isNavigating()) this.pushHistory(entry.id);

    let released = false;
    return {
      id: entry.id,
      isTop: () => this.stack[this.stack.length - 1] === entry,
      release: () => {
        if (released) return;
        released = true;
        this.release(entry);
      },
    };
  }

  private release(entry: Entry): void {
    const i = this.stack.indexOf(entry);
    if (i >= 0) this.stack.splice(i, 1);
    this.syncScrollLock();
    this.dropHistory(entry.id);
    if (this.stack.length === 0) this.stopListening();
  }

  private tryDismiss(entry: Entry): boolean {
    if (entry.options.canDismiss && !entry.options.canDismiss()) return false;
    entry.options.dismiss();
    return true;
  }

  // ── History (back button) ──────────────────────────────────────

  private pushHistory(id: number): void {
    const win = this.document.defaultView;
    if (!win?.history) return;
    try {
      // Keep the router's own state so Angular treats the entry as the same page.
      const state = { ...(win.history.state ?? {}), [MODAL_HISTORY_KEY]: id };
      win.history.pushState(state, '', win.location.href);
      this.historyIds.push(id);
    } catch {
      // Sandboxed iframes can refuse pushState: the dialog still works, back just leaves.
    }
  }

  /** The dialog closed by itself (button, backdrop, save): drop its history entry. */
  private dropHistory(id: number): void {
    const i = this.historyIds.indexOf(id);
    if (i < 0) return;
    const wasTop = i === this.historyIds.length - 1;
    this.historyIds.splice(i, 1);
    if (!wasTop) return;
    const win = this.document.defaultView;
    // Defer: a navigation started by the same click must win, and its new entry must stay.
    setTimeout(() => {
      if (!win || this.currentHistoryModalId() !== id || this.isNavigating()) return;
      win.history.back();
    });
  }

  /** Back was pressed: close every dialog opened after the entry we landed on. */
  private unwindHistoryTo(targetId: number | null): void {
    while (this.historyIds.length > 0) {
      const topId = this.historyIds[this.historyIds.length - 1];
      if (topId === targetId) return;
      const entry = this.stack.find((e) => e.id === topId);
      if (entry && !this.tryDismiss(entry)) {
        // Refused (busy): put the entry back so the next back press tries again.
        this.historyIds.pop();
        this.pushHistory(topId);
        return;
      }
      // tryDismiss released the entry already when the parent closed it synchronously.
      if (this.historyIds[this.historyIds.length - 1] === topId) this.historyIds.pop();
    }
  }

  private currentHistoryModalId(): number | null {
    const state = this.document.defaultView?.history.state as Record<string, unknown> | null;
    const id = state?.[MODAL_HISTORY_KEY];
    return typeof id === 'number' ? id : null;
  }

  private isNavigating(): boolean {
    return !!this.router?.currentNavigation();
  }

  // ── Listeners & scroll lock ────────────────────────────────────

  private ensureListening(): void {
    if (this.listening) return;
    this.listening = true;
    this.zone.runOutsideAngular(() => {
      this.document.addEventListener('keydown', this.onKeydown);
      this.document.defaultView?.addEventListener('popstate', this.onPopState);
    });
  }

  private stopListening(): void {
    if (!this.listening) return;
    this.listening = false;
    this.document.removeEventListener('keydown', this.onKeydown);
    this.document.defaultView?.removeEventListener('popstate', this.onPopState);
  }

  private syncScrollLock(): void {
    const locked = this.stack.some((e) => e.options.lockScroll !== false);
    this.document.documentElement.classList.toggle('modal-open', locked);
  }
}
