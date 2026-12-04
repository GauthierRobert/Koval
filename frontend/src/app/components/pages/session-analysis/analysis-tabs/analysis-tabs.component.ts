import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  inject,
  Input,
  Output,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';

export type AnalysisTabId = 'overview' | 'intervals' | 'power' | 'endurance' | 'terrain';

export interface AnalysisTab {
  id: AnalysisTabId;
  /** i18n key of the tab label. */
  labelKey: string;
  /** Optional count badge (e.g. number of climbs or intervals). */
  badge?: number | null;
}

/**
 * Segmented section switcher for the session analysis deep-dive panels.
 * WAI-ARIA tabs pattern: arrow keys / Home / End move between tabs.
 */
@Component({
  selector: 'app-analysis-tabs',
  standalone: true,
  imports: [TranslateModule],
  template: `
    <div
      class="analysis-tabs"
      role="tablist"
      [attr.aria-label]="'SESSION_ANALYSIS.TABS_LABEL' | translate"
      (keydown)="onKeydown($event)"
    >
      @for (tab of tabs; track tab.id) {
        <button
          type="button"
          role="tab"
          class="analysis-tab"
          [id]="'analysis-tab-' + tab.id"
          [attr.data-testid]="'analysis-tab-' + tab.id"
          [attr.aria-selected]="tab.id === active"
          [attr.aria-controls]="'analysis-panel-' + tab.id"
          [attr.tabindex]="tab.id === active ? 0 : -1"
          [class.active]="tab.id === active"
          (click)="select(tab.id)"
        >
          <span class="tab-icon" aria-hidden="true">
            @switch (tab.id) {
              @case ('overview') {
                <svg viewBox="0 0 24 24">
                  <path d="M4 13h6V4H4zM14 20h6v-9h-6zM14 4v4h6V4zM4 20h6v-4H4z" />
                </svg>
              }
              @case ('intervals') {
                <svg viewBox="0 0 24 24"><path d="M3 20V13h4v7M10 20V6h4v14M17 20v-9h4v9" /></svg>
              }
              @case ('power') {
                <svg viewBox="0 0 24 24"><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></svg>
              }
              @case ('endurance') {
                <svg viewBox="0 0 24 24">
                  <path
                    d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z"
                  />
                </svg>
              }
              @case ('terrain') {
                <svg viewBox="0 0 24 24"><path d="m3 20 6-10 4 6 3-4 5 8z" /></svg>
              }
            }
          </span>
          <span class="tab-label">{{ tab.labelKey | translate }}</span>
          @if (tab.badge) {
            <span class="tab-badge">{{ tab.badge }}</span>
          }
        </button>
      }
    </div>
  `,
  styleUrl: './analysis-tabs.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnalysisTabsComponent {
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  @Input({ required: true }) tabs: AnalysisTab[] = [];
  @Input({ required: true }) active: AnalysisTabId = 'overview';
  @Output() activeChange = new EventEmitter<AnalysisTabId>();

  select(id: AnalysisTabId): void {
    if (id !== this.active) this.activeChange.emit(id);
  }

  onKeydown(event: KeyboardEvent): void {
    const idx = this.tabs.findIndex((t) => t.id === this.active);
    if (idx < 0) return;
    const n = this.tabs.length;
    const targets: Record<string, number> = {
      ArrowRight: (idx + 1) % n,
      ArrowLeft: (idx - 1 + n) % n,
      Home: 0,
      End: n - 1,
    };
    const next = targets[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const id = this.tabs[next].id;
    this.select(id);
    queueMicrotask(() =>
      this.host.nativeElement.querySelector<HTMLButtonElement>(`#analysis-tab-${id}`)?.focus(),
    );
  }
}
