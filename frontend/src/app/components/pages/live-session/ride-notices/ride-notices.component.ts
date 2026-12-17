import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * What the rider must know while riding and cannot see otherwise: the trainer stopped
 * holding the target (ERG suspended or failing), or this ride was recovered after a crash
 * and waits to be resumed. Shown on the data screen and over the game.
 */
@Component({
  selector: 'app-ride-notices',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (erg) {
      <p class="notice" role="status">
        {{ 'DEVICE_MANAGER.ERG_' + erg.toUpperCase() | translate }}
      </p>
    }
    @if (recovered) {
      <p class="notice" role="status">{{ 'LIVE_SESSION.RECOVERED_NOTICE' | translate }}</p>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-sm);
    }

    :host:empty {
      display: none;
    }

    .notice {
      margin: 0;
      padding: var(--space-sm) var(--space-md);
      border-radius: var(--radius-md);
      background: color-mix(in srgb, var(--accent-color) 14%, var(--surface-color));
      border: 1px solid var(--accent-border);
      color: var(--text-color);
      font-size: var(--text-sm);
    }
  `,
})
export class RideNoticesComponent {
  /** The trainer's ERG trouble to tell about, if any. */
  @Input() erg: 'suspended' | 'error' | null = null;
  /** The ride was recovered and is paused until the rider resumes it. */
  @Input() recovered = false;
}
