import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { ConnectedPosition } from '@angular/cdk/overlay';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../shared/icon/icon.component';

const POSITIONS: ConnectedPosition[] = [
  { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6 },
];

/**
 * What can be done with a session: Compare in view (in the menu on phones), the rest named in
 * one menu.
 */
@Component({
  selector: 'app-session-actions',
  standalone: true,
  imports: [IconComponent, TranslatePipe, CdkMenu, CdkMenuItem, CdkMenuTrigger],
  template: `
    <button
      type="button"
      class="btn-ghost-neutral compare desktop-only"
      (click)="compareClicked.emit()"
    >
      <svg appIcon="columns" width="16" height="16" aria-hidden="true"></svg>
      {{ 'ANALYSIS.HERO.COMPARE' | translate }}
    </button>
    <button
      type="button"
      class="more"
      data-testid="session-more-btn"
      [cdkMenuTriggerFor]="actions"
      [cdkMenuPosition]="positions"
      [attr.aria-label]="'ANALYSIS.HERO.MORE' | translate"
      [title]="'ANALYSIS.HERO.MORE' | translate"
    >
      <svg appIcon="more" width="18" height="18" aria-hidden="true"></svg>
    </button>

    <ng-template #actions>
      <div class="ui-menu" cdkMenu>
        <button
          type="button"
          cdkMenuItem
          class="ui-menu__item mobile-only"
          (cdkMenuItemTriggered)="compareClicked.emit()"
        >
          <svg appIcon="columns" aria-hidden="true"></svg>
          {{ 'ANALYSIS.HERO.COMPARE_MENU' | translate }}
        </button>
        <button
          type="button"
          class="ui-menu__item"
          cdkMenuItem
          (cdkMenuItemTriggered)="planLinkClicked.emit()"
        >
          <svg appIcon="calendar-check" aria-hidden="true"></svg>
          {{
            (planned()
              ? 'WORKOUT_HISTORY.BTN_UNLINK_FROM_PLAN'
              : 'WORKOUT_HISTORY.BTN_LINK_TO_PLAN'
            ) | translate
          }}
        </button>
        <button
          type="button"
          class="ui-menu__item"
          cdkMenuItem
          (cdkMenuItemTriggered)="linkClicked.emit()"
        >
          <svg appIcon="link" aria-hidden="true"></svg>
          {{ 'ANALYSIS.HERO.LINK' | translate }}
        </button>
        <button
          type="button"
          class="ui-menu__item"
          cdkMenuItem
          (cdkMenuItemTriggered)="downloadClicked.emit()"
        >
          <svg appIcon="download" aria-hidden="true"></svg>
          {{ 'ANALYSIS.HERO.DOWNLOAD' | translate }}
        </button>
        <div class="ui-menu__sep" role="separator"></div>
        <button
          type="button"
          cdkMenuItem
          class="ui-menu__item ui-menu__item--danger"
          data-testid="session-delete-btn"
          (cdkMenuItemTriggered)="deleteClicked.emit()"
        >
          <svg appIcon="trash" aria-hidden="true"></svg>
          {{ 'ANALYSIS.HERO.DELETE' | translate }}
        </button>
      </div>
    </ng-template>
  `,
  styles: `
    :host {
      flex: none;
      display: flex;
      align-items: center;
      gap: var(--space-xs);
    }

    .compare {
      gap: var(--space-xs);
      align-items: center;
    }

    .more {
      display: grid;
      place-items: center;
      width: 36px;
      height: 36px;
      padding: 0;
      background: var(--overlay-5);
      border: none;
      border-radius: var(--radius-pill);
      color: var(--text-muted);
      cursor: pointer;
      transition:
        color var(--transition-fast),
        background var(--transition-fast);
    }

    .more:hover {
      background: var(--surface-hover);
      color: var(--text-color);
    }

    @media (max-width: 768px) {
      .more {
        width: 44px;
        height: 44px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionActionsComponent {
  /** The activity is linked to a planned workout: the menu offers to unlink it. */
  readonly planned = input(false);

  /** Link to a planned workout, or unlink from it. */
  readonly planLinkClicked = output<void>();
  readonly compareClicked = output<void>();
  readonly linkClicked = output<void>();
  readonly downloadClicked = output<void>();
  readonly deleteClicked = output<void>();

  readonly positions = POSITIONS;
}
