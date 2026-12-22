import { DOCUMENT } from '@angular/common';
import { Injectable, NgZone, OnDestroy, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router } from '@angular/router';

/** History-state key marking an entry pushed for an open dialog. */
export const MODAL_HISTORY_KEY = 'kovalModal';

export interface ModalStackOptions {
  /**
   * Called when Escape or the back button asks the top dialog to close. Return false when it stays
   * open for now (it first asks whether to discard what was typed).
   */
  dismiss: () => boolean | void;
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
  /** Leaving the history entries of closed dialogs: keep listening until done. */
  private settling = false;
  /** Told once the entries are left, see {@link whenSettled}. */
  private readonly settledCallbacks: (() => void)[] = [];
  /** Clicks made meanwhile, see {@link holdClick}. */
  private readonly heldClicks: MouseEvent[] = [];
  /** `history.back()` was called and has not landed yet. */
  private steppingBack = false;
  /** Dialogs opened during such a step: their history entry is added once it has landed. */
  private waitingForEntry: number[] = [];

  private readonly onKeydown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    const top = this.stack[this.stack.length - 1];
    if (!top) return;
    event.preventDefault();
    this.zone.run(() => this.tryDismiss(top));
  };

  private readonly onPopState = (event: PopStateEvent): void => {
    // Our own step back is not the user's: it must not close a dialog opened meanwhile.
    const ownStep = this.steppingBack;
    this.steppingBack = false;
    const target = (event.state as Record<string, unknown> | null)?.[MODAL_HISTORY_KEY];
    if (!ownStep) {
      this.zone.run(() => this.unwindHistoryTo(typeof target === 'number' ? target : null));
      // Landed on the entry of a dialog closed earlier: step over it, or back would seem dead.
      if (typeof target === 'number' && !this.historyIds.includes(target)) this.startSettling();
    }
    // After the router's own (same page) reaction to this event, which it also defers.
    if (this.settling) setTimeout(() => this.leaveClosedEntry(), 20);
  };

  /**
   * A link followed while the entry of a closed dialog is being left (some 30 ms after it closed)
   * would be undone when that step lands: the click is done again right after.
   */
  private readonly holdClick = (event: MouseEvent): void => {
    // Only the user's own: code that clicks a download link must find it done at once. With a
    // modifier the link opens elsewhere and this page stays.
    if (!event.isTrusted || event.button !== 0) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.heldClicks.push(event);
    if (this.heldClicks.length === 1) setTimeout(() => this.releaseClicks(), 500); // never lost
  };

  constructor() {
    // A dialog that leads to another page: the page takes the place of the dialog's own history
    // entry, else the back button would first land on a dialog that is gone and seem dead.
    this.router?.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (!(event instanceof NavigationStart) || event.navigationTrigger !== 'imperative') return;
      const navigation = this.router?.currentNavigation();
      if (navigation && this.currentHistoryModalId() !== null) {
        navigation.extras.replaceUrl = true;
      }
    });
  }

  ngOnDestroy(): void {
    this.stack.length = 0;
    this.historyIds.length = 0;
    this.waitingForEntry.length = 0;
    this.heldClicks.length = 0;
    this.stopHolding();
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
    if (options.history !== false && !this.isNavigating()) {
      if (this.steppingBack) this.waitingForEntry.push(entry.id);
      else this.pushHistory(entry.id);
    }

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

  /**
   * Resolves once the history entry of the dialog that is closing is left (some 30 ms). A page
   * change started in the meantime would be taken back by that step.
   */
  whenSettled(): Promise<void> {
    return new Promise((resolve) => {
      // The dialog leaves with the next change detection, and its entry a task later.
      setTimeout(() => {
        if (!this.settling) return resolve();
        this.settledCallbacks.push(resolve);
        setTimeout(resolve, 500); // a step back that never lands must not block the answer
      });
    });
  }

  private release(entry: Entry): void {
    const i = this.stack.indexOf(entry);
    if (i >= 0) this.stack.splice(i, 1);
    this.syncScrollLock();
    this.dropHistory(entry.id);
    this.stopListeningWhenIdle();
  }

  private tryDismiss(entry: Entry): boolean {
    if (entry.options.canDismiss && !entry.options.canDismiss()) return false;
    return entry.options.dismiss() !== false;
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
    this.historyIds.splice(i, 1);
    this.startSettling();
    // Defer: a navigation started by the same click must win, and its new entry must stay.
    setTimeout(() => this.leaveClosedEntry());
  }

  /**
   * Steps back while the current history entry belongs to a dialog that is gone. One step at a
   * time (each lands with a popstate): dialogs closed together leave several entries behind.
   */
  private leaveClosedEntry(): void {
    if (this.steppingBack) return;
    const id = this.currentHistoryModalId();
    if (id !== null && !this.historyIds.includes(id) && !this.isNavigating()) {
      this.steppingBack = true;
      this.document.defaultView?.history.back();
      return;
    }
    this.settling = false;
    this.stopHolding();
    this.settledCallbacks.splice(0).forEach((settled) => settled());
    const waiting = this.waitingForEntry.splice(0);
    waiting.filter((w) => this.stack.some((e) => e.id === w)).forEach((w) => this.pushHistory(w));
    this.stopListeningWhenIdle();
    this.releaseClicks();
  }

  private startSettling(): void {
    this.settling = true;
    this.zone.runOutsideAngular(() =>
      this.document.addEventListener('click', this.holdClick, true),
    );
  }

  private stopHolding(): void {
    this.document.removeEventListener('click', this.holdClick, true);
  }

  private releaseClicks(): void {
    for (const click of this.heldClicks.splice(0)) {
      if (!(click.target instanceof Element) || !click.target.isConnected) continue;
      const { detail, clientX, clientY, screenX, screenY } = click;
      const place = { detail, clientX, clientY, screenX, screenY, view: click.view };
      click.target.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, ...place }),
      );
    }
  }

  /** Back was pressed: close every dialog opened after the entry we landed on. */
  private unwindHistoryTo(targetId: number | null): void {
    while (this.historyIds.length > 0) {
      const topId = this.historyIds[this.historyIds.length - 1];
      if (targetId !== null && topId <= targetId) return; // opened before the entry we landed on
      const entry = this.stack.find((e) => e.id === topId);
      if (entry && !this.tryDismiss(entry)) {
        // Refused (busy, or asking first): put the entry back so the next back press tries again.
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

  private stopListeningWhenIdle(): void {
    if (this.stack.length === 0 && !this.settling) this.stopListening();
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
