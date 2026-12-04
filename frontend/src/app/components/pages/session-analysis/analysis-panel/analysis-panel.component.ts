import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Frame shared by every analysis section: a title, an optional one-line explanation, an
 * actions slot (`[panelActions]`) and the body. Keeps headings, spacing and surfaces identical
 * across the page.
 */
@Component({
  selector: 'app-analysis-panel',
  standalone: true,
  template: `
    <header class="ui-head panel-head">
      <div class="ui-head__text">
        <h3 class="ui-head__title" [id]="headingId()">{{ heading() }}</h3>
        @if (subtitle()) {
          <p class="ui-head__sub">{{ subtitle() }}</p>
        }
      </div>
      <div class="ui-head__actions"><ng-content select="[panelActions]" /></div>
    </header>
    <ng-content />
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
      padding: var(--space-lg);
      border-radius: var(--radius-xl);
    }
    .panel-head {
      align-items: flex-start;
    }
    .panel-head .ui-head__title {
      font-size: var(--text-base);
    }
    .panel-head .ui-head__sub {
      max-width: 62ch;
    }
    .ui-head__actions:empty {
      display: none;
    }
    @media (max-width: 768px) {
      :host {
        padding: var(--space-md);
        border-radius: var(--radius-lg);
      }
    }
  `,
  host: { class: 'glass', role: 'region', '[attr.aria-labelledby]': 'headingId()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnalysisPanelComponent {
  readonly heading = input.required<string>();
  readonly subtitle = input<string | null>(null);
  readonly headingId = input<string>(`panel-${Math.random().toString(36).slice(2, 8)}`);
}
