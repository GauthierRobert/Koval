import { BreakpointObserver } from '@angular/cdk/layout';
import { DOCUMENT, inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { MOBILE_BREAKPOINT } from '../../../services/responsive.service';

/** How many frames to wait for a page that is still loading its activity (about 3 s). */
const MAX_FRAMES = 180;

/**
 * Where the keyboard goes when the history page changes: to the title of the activity that was
 * opened, and back to its row in the list. Without it the focus stays behind in the list, some
 * hundred Tab presses away from what was opened, or is lost with the control that was used.
 *
 * Shared by the instances of the page: on a phone the list and the activity are two of them.
 */
@Injectable({ providedIn: 'root' })
export class HistoryFocus {
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly breakpoints = inject(BreakpointObserver);
  /** The activity last opened from the list: its row is where the way back leads. */
  private openedId: string | null = null;
  /** The latest request wins over one still waiting for its target. */
  private request = 0;

  /** True while the list, or a menu or dialog it opened that gave the focus back, is in use. */
  inList(): boolean {
    return !!this.document.activeElement?.closest('app-workout-history .list');
  }

  /** To the activity's title, as soon as it is on screen. */
  toActivity(id?: string): void {
    if (id) this.openedId = id;
    this.when(
      () => this.page('.history-main h1'),
      (title) => {
        title.tabIndex = -1;
        title.focus({ preventScroll: true });
      },
    );
  }

  /** The page is on screen. The list of a phone, back from an activity: to its row. */
  arrived(): void {
    // The page is created once the navigation is over.
    const navigation = this.router.currentNavigation() ?? this.router.lastSuccessfulNavigation();
    const from = navigation?.previousNavigation?.finalUrl?.toString();
    const isList = navigation?.extractedUrl.toString().split('?')[0] === '/history';
    if (!isList || !from?.startsWith('/history/')) return;
    if (this.breakpoints.isMatched(MOBILE_BREAKPOINT)) this.toList();
  }

  /** To the row of the open activity, else the one it was opened from, else the first one. */
  toList(): void {
    const opened = this.openedId;
    this.openedId = null;
    this.when(
      () =>
        this.page('.list [aria-current="true"]') ??
        (opened ? this.page(`.list [data-session="${CSS.escape(opened)}"]`) : null) ??
        this.page('.list .row__main'),
      (row) => row.focus(),
    );
  }

  private page(selector: string): HTMLElement | null {
    return this.document.querySelector(`app-workout-history ${selector}`);
  }

  private when(find: () => HTMLElement | null, use: (el: HTMLElement) => void): void {
    const request = ++this.request;
    const look = (framesLeft: number) =>
      requestAnimationFrame(() => {
        if (request !== this.request) return;
        const el = find();
        if (el) use(el);
        // Nothing there yet, or still hidden: a hidden element does not take the focus.
        if ((!el || this.document.activeElement !== el) && framesLeft > 0) look(framesLeft - 1);
      });
    look(MAX_FRAMES);
  }
}
