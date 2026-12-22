import { afterRenderEffect, DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';

/**
 * On a `.ui-tabs` row that scrolls sideways on phones: brings the selected tab to the middle when
 * it changes, so opening a page on a later tab never leaves that tab cut or out of sight.
 */
@Directive({ selector: '[appActiveTabInView]', standalone: true })
export class ActiveTabInViewDirective {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Id of the selected tab; its `aria-selected` button is the one shown. */
  readonly appActiveTabInView = input.required<string | null>();

  constructor() {
    // The labels get their width when the translations arrive, after the first render.
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.center());
    inject(DestroyRef).onDestroy(() => observer?.disconnect());
    afterRenderEffect(() => {
      this.appActiveTabInView();
      observer?.disconnect();
      for (const tab of Array.from(this.host.nativeElement.children)) observer?.observe(tab);
    });
  }

  private center(): void {
    const row = this.host.nativeElement;
    const tab = row.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!tab || row.scrollWidth <= row.clientWidth) return;
    const offset = tab.getBoundingClientRect().left - row.getBoundingClientRect().left;
    row.scrollLeft += offset - (row.clientWidth - tab.offsetWidth) / 2;
  }
}
