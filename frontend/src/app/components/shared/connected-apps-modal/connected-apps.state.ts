import type { User } from '../../../models/user.model';
import type { IntegrationAvailability } from '../../../services/integration-availability.service';
import type { NolioPersonalApp } from '../../../services/nolio-personal-app.service';
import type {
  ConnectedAppProvider,
  ConnectedAppState,
} from './connected-app-row/connected-app-row.component';

export interface ConnectedAppView {
  state: ConnectedAppState;
  /** Translation key explaining a limitation, or '' when there is none. */
  noteKey: string;
}

export type ConnectedAppsView = Record<ConnectedAppProvider, ConnectedAppView>;

/** Providers linked through OAuth whose server credentials may be missing. */
const OAUTH_PROVIDERS = ['garmin', 'polar', 'coros', 'wahoo', 'suunto'] as const;

/**
 * What each row of the Connected apps panel shows. `availability` null means unknown (the request
 * failed): every provider is then offered and the connect call reports its own error.
 */
export function buildConnectedApps(
  user: User,
  availability: IntegrationAvailability | null,
  nolioApp: NolioPersonalApp | null,
): ConnectedAppsView {
  const linked = user.linkedAccounts;
  const view = (connected: boolean, available: boolean, noteKey = ''): ConnectedAppView => ({
    state: connected ? 'connected' : available ? 'available' : 'unavailable',
    noteKey,
  });

  // Strava and Google are sign-in methods: the last one cannot be removed.
  const signInNote = (self: boolean, other: boolean) =>
    self && !other ? 'SETTINGS.UNLINK_DISABLED_HINT' : '';
  const strava = !!linked?.strava;
  const google = !!linked?.google;

  const result = {
    strava: view(strava, availability?.strava ?? true, signInNote(strava, google)),
    google: view(google, availability?.google ?? true, signInNote(google, strava)),
  } as ConnectedAppsView;

  for (const provider of OAUTH_PROVIDERS) {
    result[provider] = view(!!linked?.[provider], availability?.[provider] ?? true);
  }

  result.nolio = nolioView(!!linked?.nolioWrite, availability, nolioApp);
  result.zwift = linked?.zwift
    ? { state: 'connected', noteKey: 'SETTINGS.ZWIFT_LEGACY_LINK' }
    : { state: 'file', noteKey: '' };
  return result;
}

/** Nolio works through Koval's shared app or, without it, through the user's own API app. */
function nolioView(
  connected: boolean,
  availability: IntegrationAvailability | null,
  nolioApp: NolioPersonalApp | null,
): ConnectedAppView {
  if (connected) return { state: 'connected', noteKey: '' };
  const sharedApp = availability?.nolioSharedApp ?? nolioApp?.sharedAppAvailable ?? true;
  if (sharedApp || nolioApp?.configured) return { state: 'available', noteKey: '' };
  return { state: 'blocked', noteKey: 'SETTINGS.NOLIO_NEEDS_OWN_APP' };
}

export function countConnected(user: User): number {
  const linked = user.linkedAccounts;
  if (!linked) return 0;
  return [
    linked.strava,
    linked.google,
    linked.garmin,
    linked.polar,
    linked.suunto,
    linked.coros,
    linked.wahoo,
    linked.nolioWrite,
  ].filter(Boolean).length;
}
