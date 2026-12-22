import { ChangeDetectionStrategy, Component, output, OutputEmitterRef } from '@angular/core';
import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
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
  imports: [IconComponent, TranslatePipe, CdkConnectedOverlay, CdkOverlayOrigin],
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
      cdkOverlayOrigin
      #origin="cdkOverlayOrigin"
      aria-haspopup="menu"
      [attr.aria-expanded]="open"
      [attr.aria-label]="'ANALYSIS.HERO.MORE' | translate"
      [title]="'ANALYSIS.HERO.MORE' | translate"
      (click)="open = !open"
    >
      <svg appIcon="more" width="18" height="18" aria-hidden="true"></svg>
    </button>

    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="origin"
      [cdkConnectedOverlayOpen]="open"
      [cdkConnectedOverlayPositions]="positions"
      [cdkConnectedOverlayHasBackdrop]="true"
      cdkConnectedOverlayBackdropClass="cdk-overlay-transparent-backdrop"
      (backdropClick)="open = false"
      (overlayKeydown)="$event.key === 'Escape' && (open = false)"
      (detach)="open = false"
    >
      <div class="ui-menu" role="menu">
        <button
          type="button"
          role="menuitem"
          class="ui-menu__item mobile-only"
          (click)="run(compareClicked)"
        >
          <svg appIcon="columns" aria-hidden="true"></svg>
          {{ 'ANALYSIS.HERO.COMPARE_MENU' | translate }}
        </button>
        <button type="button" role="menuitem" class="ui-menu__item" (click)="run(planLinkClicked)">
          <svg appIcon="calendar-check" aria-hidden="true"></svg>
          {{ 'WORKOUT_HISTORY.BTN_LINK_TO_PLAN' | translate }}
        </button>
        <button type="button" role="menuitem" class="ui-menu__item" (click)="run(linkClicked)">
          <svg appIcon="link" aria-hidden="true"></svg>
          {{ 'ANALYSIS.HERO.LINK' | translate }}
        </button>
        <button type="button" role="menuitem" class="ui-menu__item" (click)="run(downloadClicked)">
          <svg appIcon="download" aria-hidden="true"></svg>
          {{ 'ANALYSIS.HERO.DOWNLOAD' | translate }}
        </button>
        <div class="ui-menu__sep" role="separator"></div>
        <button
          type="button"
          role="menuitem"
          class="ui-menu__item ui-menu__item--danger"
          data-testid="session-delete-btn"
          (click)="run(deleteClicked)"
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
  readonly compareClicked = output<void>();
  /** Link to a planned workout. */
  readonly planLinkClicked = output<void>();
  readonly linkClicked = output<void>();
  readonly downloadClicked = output<void>();
  readonly deleteClicked = output<void>();

  readonly positions = POSITIONS;
  open = false;

  run(action: OutputEmitterRef<void>): void {
    this.open = false;
    action.emit();
  }
}
