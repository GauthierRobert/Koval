import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

export type ConnectedAppProvider =
  'strava' | 'google' | 'garmin' | 'polar' | 'coros' | 'suunto' | 'zwift' | 'nolio';

const PROVIDER_NAMES: Record<ConnectedAppProvider, string> = {
  strava: 'Strava',
  google: 'Google',
  garmin: 'Garmin',
  polar: 'Polar',
  coros: 'COROS',
  suunto: 'Suunto',
  zwift: 'Zwift',
  nolio: 'Nolio',
};

/**
 * One provider of the Connected apps list: logo, name, status tag and a single action
 * (Connect or Unlink). Provider-specific options (auto-push, history import) are projected
 * under the row.
 */
@Component({
  selector: 'app-connected-app-row',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './connected-app-row.component.html',
  styleUrl: './connected-app-row.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'listitem', class: 'connected-app-row' },
})
export class ConnectedAppRowComponent {
  readonly provider = input.required<ConnectedAppProvider>();
  readonly connected = input(false);
  /** Busy, or the provider is the only way to sign in. */
  readonly unlinkDisabled = input(false);
  readonly connectDisabled = input(false);
  /** Short explanation under the status (why an action is unavailable). */
  readonly note = input('');

  readonly connect = output<void>();
  readonly unlink = output<void>();

  readonly name = computed(() => PROVIDER_NAMES[this.provider()]);
}
