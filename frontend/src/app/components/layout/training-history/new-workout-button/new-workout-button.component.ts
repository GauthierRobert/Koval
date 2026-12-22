import { ChangeDetectionStrategy, Component, output } from '@angular/core';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { ConnectedPosition } from '@angular/cdk/overlay';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../shared/icon/icon.component';

/**
 * "New workout": the button opens the builder, the arrow next to it lists the other ways to add
 * workouts (described to the AI, written as text, sent by Claude), each named and explained.
 */
@Component({
  selector: 'app-new-workout-button',
  standalone: true,
  imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger, RouterLink, TranslatePipe, IconComponent],
  template: `
    <a class="btn-primary main" routerLink="/trainings/new">
      <svg appIcon="plus" width="16" height="16" stroke-width="2.4" aria-hidden="true"></svg>
      {{ 'TRAINING_HISTORY.BTN_NEW' | translate }}
    </a>
    <button
      type="button"
      class="btn-primary caret"
      [attr.aria-label]="'TRAINING_HISTORY.MORE_WAYS' | translate"
      [title]="'TRAINING_HISTORY.MORE_WAYS' | translate"
      data-testid="new-workout-more"
      [cdkMenuTriggerFor]="ways"
      [cdkMenuPosition]="positions"
    >
      <svg
        appIcon="chevron-down"
        width="16"
        height="16"
        stroke-width="2.4"
        aria-hidden="true"
      ></svg>
    </button>
    <ng-template #ways>
      <div class="ui-menu" cdkMenu>
        <button
          type="button"
          class="ui-menu__item"
          cdkMenuItem
          data-testid="create-ai-btn"
          (cdkMenuItemTriggered)="createWithAi.emit()"
        >
          <svg appIcon="sparkles" aria-hidden="true"></svg>
          <span class="way">
            <strong>{{ 'WORKOUT_SELECTION.BTN_CREATE_WITH_AI' | translate }}</strong>
            <span>{{ 'TRAINING_HISTORY.WAY_AI_DESC' | translate }}</span>
          </span>
        </button>
        <button
          type="button"
          class="ui-menu__item"
          cdkMenuItem
          data-testid="import-workouts-btn"
          (cdkMenuItemTriggered)="importWorkouts.emit()"
        >
          <svg appIcon="file" aria-hidden="true"></svg>
          <span class="way">
            <strong>{{ 'TRAINING_HISTORY.BTN_IMPORT' | translate }}</strong>
            <span>{{ 'TRAINING_HISTORY.WAY_TEXT_DESC' | translate }}</span>
          </span>
        </button>
        <a class="ui-menu__item" cdkMenuItem routerLink="/oauth-clients">
          <svg appIcon="plug" aria-hidden="true"></svg>
          <span class="way">
            <strong>{{ 'TRAINING_HISTORY.WAY_CLAUDE' | translate }}</strong>
            <span>{{ 'TRAINING_HISTORY.WAY_CLAUDE_DESC' | translate }}</span>
          </span>
        </a>
      </div>
    </ng-template>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex-shrink: 0;
      gap: 1px;
    }

    .main {
      padding-right: var(--space-md);
      border-top-right-radius: 0;
      border-bottom-right-radius: 0;
      text-decoration: none;
      white-space: nowrap;
    }

    .caret {
      min-width: 36px;
      padding-inline: var(--space-sm);
      border-top-left-radius: 0;
      border-bottom-left-radius: 0;
    }

    .way {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding-block: var(--space-xs);
    }

    .way strong {
      font-weight: var(--weight-semibold);
    }

    .way > span {
      color: var(--text-muted);
      line-height: var(--leading-snug);
    }

    @media (pointer: coarse) {
      .caret {
        min-width: 44px;
      }
    }

    /* Narrow phones: leaves the page title its room. */
    @media (max-width: 360px) {
      .main {
        padding-left: var(--space-md);
        font-size: var(--text-sm);
      }

      .main svg {
        display: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewWorkoutButtonComponent {
  readonly createWithAi = output<void>();
  readonly importWorkouts = output<void>();

  readonly positions: ConnectedPosition[] = [
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6 },
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 6 },
  ];
}
