import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

export type AnalysisTabId = 'overview' | 'intervals' | 'power' | 'endurance' | 'terrain';

export interface AnalysisTab {
  id: AnalysisTabId;
  /** i18n key of the tab label. */
  labelKey: string;
  /** Optional count shown next to the label (laps, climbs). */
  count?: number | null;
}

/**
 * Section switcher for the deep-dive analyses (WAI-ARIA tabs: arrows / Home / End move the
 * focus and the selection). Scrolls sideways on narrow screens instead of wrapping.
 */
@Component({
  selector: 'app-analysis-tabs',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    <nav
      class="ui-tabs"
      role="tablist"
      [attr.aria-label]="'ANALYSIS.TABS_LABEL' | translate"
      (keydown)="onKeydown($event)"
    >
      @for (tab of tabs(); track tab.id) {
        <button
          type="button"
          role="tab"
          class="ui-tab"
          [id]="'analysis-tab-' + tab.id"
          [attr.aria-selected]="tab.id === active()"
          [attr.aria-controls]="'analysis-panel-' + tab.id"
          [tabindex]="tab.id === active() ? 0 : -1"
          (click)="activeChange.emit(tab.id)"
        >
          {{ tab.labelKey | translate }}
          @if (tab.count) {
            <span class="ui-tab__count">{{ tab.count }}</span>
          }
        </button>
      }
    </nav>
  `,
  styles: `
    :host {
      display: block;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnalysisTabsComponent {
  readonly tabs = input.required<AnalysisTab[]>();
  readonly active = input.required<AnalysisTabId>();
  readonly activeChange = output<AnalysisTabId>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  onKeydown(e: KeyboardEvent): void {
    const tabs = this.tabs();
    const i = tabs.findIndex((t) => t.id === this.active());
    const next =
      e.key === 'ArrowRight'
        ? (i + 1) % tabs.length
        : e.key === 'ArrowLeft'
          ? (i - 1 + tabs.length) % tabs.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? tabs.length - 1
              : -1;
    if (next < 0) return;
    e.preventDefault();
    this.activeChange.emit(tabs[next].id);
    queueMicrotask(() =>
      this.host.nativeElement.querySelector<HTMLElement>(`#analysis-tab-${tabs[next].id}`)?.focus(),
    );
  }
}
