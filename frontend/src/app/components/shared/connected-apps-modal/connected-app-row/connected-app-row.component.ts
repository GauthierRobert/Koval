import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

export type ConnectedAppProvider =
  'strava' | 'google' | 'garmin' | 'polar' | 'coros' | 'wahoo' | 'suunto' | 'zwift' | 'nolio';

/**
 * - `connected`: linked, offers Disconnect.
 * - `available`: not linked, offers Connect.
 * - `blocked`: not linked and Connect is not possible yet (see `note`), no action.
 * - `unavailable`: the server is not configured for this provider, no action.
 * - `file`: no account link exists (Zwift), the row only hosts its projected guide.
 */
export type ConnectedAppState = 'connected' | 'available' | 'blocked' | 'unavailable' | 'file';

export const PROVIDER_NAMES: Record<ConnectedAppProvider, string> = {
  strava: 'Strava',
  google: 'Google',
  garmin: 'Garmin',
  polar: 'Polar',
  coros: 'COROS',
  wahoo: 'Wahoo',
  suunto: 'Suunto',
  zwift: 'Zwift',
  nolio: 'Nolio',
};

/**
 * One provider of the Connected apps list: logo, name, what it does, status and a single action.
 * Provider options (auto-push, history import, guides) are projected under the row.
 */
@Component({
  selector: 'app-connected-app-row',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './connected-app-row.component.html',
  styleUrl: './connected-app-row.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'listitem',
    class: 'connected-app-row',
    '[class.connected-app-row--muted]': "state() === 'unavailable'",
  },
})
export class ConnectedAppRowComponent {
  readonly provider = input.required<ConnectedAppProvider>();
  readonly state = input.required<ConnectedAppState>();
  /** What the integration does, e.g. "Imports your activities · Sends your planned workouts". */
  readonly descriptionKey = input.required<string>();
  /** Why an action is limited (only login method, needs setup first…). */
  readonly note = input('');
  /** Busy, or the provider is the only way to sign in. */
  readonly unlinkDisabled = input(false);
  /** Offers Reconnect next to Disconnect, to grant permissions the first connection did not. */
  readonly reconnectable = input(false);

  /** Connect, or reconnect an app that is already connected. */
  readonly connect = output<void>();
  readonly unlink = output<void>();

  readonly name = computed(() => PROVIDER_NAMES[this.provider()]);

  readonly statusKey = computed(() => {
    switch (this.state()) {
      case 'connected':
        return 'SETTINGS.APP_CONNECTED';
      case 'unavailable':
        return 'SETTINGS.APP_UNAVAILABLE';
      case 'file':
        return 'SETTINGS.APP_FILE_BASED';
      default:
        return '';
    }
  });
}
