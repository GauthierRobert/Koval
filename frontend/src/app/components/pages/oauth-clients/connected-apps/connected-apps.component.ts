import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { OAuthClientItem } from '../../../../services/oauth-client.service';
import { KeepFocusDirective } from '../../../shared/keep-focus/keep-focus.directive';
import { IconComponent } from '../../../shared/icon/icon.component';
import { formatDayHeader } from '../../../../utils/date.utils';

interface ConnectedAppRow {
  client: OAuthClientItem;
  initial: string;
  connectedOn: string;
  lastUsedOn: string | null;
}

/** Assistants that hold a Koval access token, with a revoke action per app. */
@Component({
  selector: 'app-connected-apps',
  standalone: true,
  imports: [TranslatePipe, IconComponent, KeepFocusDirective],
  templateUrl: './connected-apps.component.html',
  styleUrl: './connected-apps.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectedAppsComponent {
  /** Null while loading. */
  readonly clients = input.required<OAuthClientItem[] | null>();
  readonly revokingId = input<string | null>(null);
  readonly revoke = output<OAuthClientItem>();

  readonly rows = computed<ConnectedAppRow[] | null>(() => {
    const clients = this.clients();
    if (clients === null) return null;
    return clients.map((client) => ({
      client,
      initial: (client.clientName.trim()[0] ?? '?').toUpperCase(),
      connectedOn: formatDayHeader(client.createdAt, 'dateYear'),
      lastUsedOn: client.lastUsedAt ? formatDayHeader(client.lastUsedAt, 'dateYear') : null,
    }));
  });
}
