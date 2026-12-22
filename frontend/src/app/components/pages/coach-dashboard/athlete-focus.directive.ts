import {
  afterNextRender,
  Directive,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
} from '@angular/core';

/**
 * Opening an athlete replaces the list they were picked in (always on phones, from the weekly
 * overview elsewhere): the focus goes to their name, and back to their row when they are closed.
 * The roster of a wide screen stays, and keeps the focus.
 */
@Directive({
  selector: '[appAthleteFocus]',
  standalone: true,
})
export class AthleteFocusDirective {
  /** The id of the open athlete, or null. */
  readonly openAthlete = input.required<string | null>({ alias: 'appAthleteFocus' });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private before: string | null | undefined;

  constructor() {
    effect(() => {
      const now = this.openAthlete();
      const before = this.before;
      this.before = now;
      if (before === undefined || before === now) return;
      afterNextRender(() => requestAnimationFrame(() => this.move(now, before)), {
        injector: this.injector,
      });
    });
  }

  private move(now: string | null, before: string | null): void {
    const active = document.activeElement;
    const inRoster = active?.closest('.coach-roster');
    if (inRoster && isShown(active!)) return;
    if (active?.closest('[role="dialog"], [role="alertdialog"], .cdk-overlay-container')) return;
    const target = now
      ? this.host.querySelector<HTMLElement>('[data-athlete-name]')
      : (Array.from(this.host.querySelectorAll<HTMLElement>(`[data-athlete="${before}"]`)).find(
          isShown,
        ) ?? this.host.querySelector<HTMLElement>('h1'));
    if (!target) return;
    if (target.tabIndex < 0) target.tabIndex = -1;
    target.focus({ preventScroll: !!now });
  }
}

const isShown = (element: Element) => element.getClientRects().length > 0;
