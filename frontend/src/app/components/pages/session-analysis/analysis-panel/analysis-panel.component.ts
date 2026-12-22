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
        <h3 class="ui-head__title" [class.sr-only]="alone()" [id]="headingId()">
          {{ heading() }}
        </h3>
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
      padding: var(--card-padding);
      border-radius: var(--card-radius);
    }
    .panel-head {
      align-items: flex-start;
    }
    /* One step under the title of the section it stands in. */
    .ui-head__title {
      font-size: var(--text-base);
    }
    .ui-head__actions:empty {
      display: none;
    }
  `,
  host: { class: 'glass', role: 'region', '[attr.aria-labelledby]': 'headingId()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnalysisPanelComponent {
  readonly heading = input.required<string>();
  readonly subtitle = input<string | null>(null);
  /** The section's only panel: its heading would repeat the section's, so it is read, not shown. */
  readonly alone = input(false);
  readonly headingId = input<string>(`panel-${Math.random().toString(36).slice(2, 8)}`);
}
