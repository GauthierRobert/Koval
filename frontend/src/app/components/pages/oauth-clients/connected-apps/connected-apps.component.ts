import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { OAuthClientItem } from '../../../../services/oauth-client.service';
import { IconComponent } from '../../../shared/icon/icon.component';
import { uiLocale } from '../../../../utils/locale.util';

interface ConnectedAppRow {
  client: OAuthClientItem;
  initial: string;
  connectedOn: string;
  lastUsedOn: string | null;
}

function formatDate(date: string): string {
  return new Date(date).toLocaleDateString(uiLocale(), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/** Assistants that hold a Koval access token, with a revoke action per app. */
@Component({
  selector: 'app-connected-apps',
  standalone: true,
  imports: [TranslatePipe, IconComponent],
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
      connectedOn: formatDate(client.createdAt),
      lastUsedOn: client.lastUsedAt ? formatDate(client.lastUsedAt) : null,
    }));
  });
}
