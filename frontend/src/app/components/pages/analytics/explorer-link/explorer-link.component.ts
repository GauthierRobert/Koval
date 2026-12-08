import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../shared/icon/icon.component';

/**
 * Entry point to the metric explorer from the analytics pages. The explorer is a power-user
 * tool, so it is not in the sidebar: it is reached from here and from the command palette.
 */
@Component({
  selector: 'app-explorer-link',
  standalone: true,
  imports: [RouterLink, TranslatePipe, IconComponent],
  template: `
    <a class="explorer-link glass" routerLink="/analytics/explorer" data-testid="explorer-link">
      <svg appIcon="chart" width="20" height="20" stroke-width="1.75" aria-hidden="true"></svg>
      <span class="explorer-link__text">
        <span class="explorer-link__title">{{ 'ANALYTICS.EXPLORER_LINK_TITLE' | translate }}</span>
        <span class="explorer-link__sub">{{ 'ANALYTICS.EXPLORER_LINK_SUB' | translate }}</span>
      </span>
      <span class="explorer-link__arrow" aria-hidden="true">→</span>
    </a>
  `,
  styles: `
    :host {
      display: block;
    }
    .explorer-link {
      display: flex;
      align-items: center;
      gap: var(--space-md);
      padding: var(--space-md) var(--card-padding);
      border-radius: var(--card-radius);
      color: var(--text-color);
      text-decoration: none;
      transition:
        transform 150ms ease,
        box-shadow 150ms ease;
    }
    .explorer-link:hover {
      transform: translateY(-1px);
      box-shadow: var(--shadow-sm);
    }
    .explorer-link svg {
      flex-shrink: 0;
      color: var(--text-muted);
    }
    .explorer-link__text {
      display: flex;
      flex-direction: column;
      gap: 2px;
      flex: 1;
      min-width: 0;
    }
    .explorer-link__title {
      font-size: var(--text-sm);
      font-weight: 600;
    }
    .explorer-link__sub {
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .explorer-link__arrow {
      color: var(--text-dim);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExplorerLinkComponent {}
