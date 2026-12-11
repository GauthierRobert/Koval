import { describe, expect, it } from 'vitest';
import type { User } from '../../../models/user.model';
import type { IntegrationAvailability } from '../../../services/integration-availability.service';
import type { NolioPersonalApp } from '../../../services/nolio-personal-app.service';
import { buildConnectedApps, countConnected } from './connected-apps.state';

const ALL_ON: IntegrationAvailability = {
  strava: true,
  google: true,
  garmin: true,
  polar: true,
  coros: true,
  wahoo: true,
  suunto: true,
  nolioSharedApp: true,
  zwiftAccount: false,
};

function user(linked: Partial<NonNullable<User['linkedAccounts']>> = {}): User {
  return {
    linkedAccounts: {
      strava: false,
      google: false,
      garmin: false,
      polar: false,
      suunto: false,
      zwift: false,
      nolioWrite: false,
      ...linked,
    },
  } as User;
}

function nolioApp(configured: boolean, sharedAppAvailable: boolean): NolioPersonalApp {
  return {
    configured,
    sharedAppAvailable,
    clientId: null,
    hasWebhookSecret: false,
    webhookPath: null,
    redirectUri: '',
    scopes: '',
  };
}

describe('buildConnectedApps', () => {
  it('offers Connect for configured providers and marks the others unavailable', () => {
    const apps = buildConnectedApps(user(), { ...ALL_ON, garmin: false, coros: false }, null);

    expect(apps.polar.state).toBe('available');
    expect(apps.garmin.state).toBe('unavailable');
    expect(apps.coros.state).toBe('unavailable');
  });

  it('keeps a linked provider unlinkable even when the server lost its credentials', () => {
    const apps = buildConnectedApps(user({ garmin: true }), { ...ALL_ON, garmin: false }, null);

    expect(apps.garmin.state).toBe('connected');
  });

  it('offers every provider when availability is unknown', () => {
    const apps = buildConnectedApps(user(), null, null);

    expect(apps.garmin.state).toBe('available');
    expect(apps.suunto.state).toBe('available');
  });

  it('prevents unlinking the only sign-in method', () => {
    const apps = buildConnectedApps(user({ strava: true }), ALL_ON, null);

    expect(apps.strava.noteKey).toBe('SETTINGS.UNLINK_DISABLED_HINT');
    expect(
      buildConnectedApps(user({ strava: true, google: true }), ALL_ON, null).strava.noteKey,
    ).toBe('');
  });

  it('counts Garmin as a sign-in method', () => {
    const both = buildConnectedApps(user({ strava: true, garmin: true }), ALL_ON, null);
    expect(both.strava.noteKey).toBe('');
    expect(both.garmin.noteKey).toBe('');

    const garminOnly = buildConnectedApps(user({ garmin: true }), ALL_ON, null);
    expect(garminOnly.garmin.noteKey).toBe('SETTINGS.UNLINK_DISABLED_HINT');
  });

  it('blocks Nolio without the shared app until a personal app is configured', () => {
    const noShared = { ...ALL_ON, nolioSharedApp: false };

    expect(buildConnectedApps(user(), noShared, nolioApp(false, false)).nolio.state).toBe(
      'blocked',
    );
    expect(buildConnectedApps(user(), noShared, nolioApp(true, false)).nolio.state).toBe(
      'available',
    );
  });

  it('shows Zwift as a file integration, and flags a legacy account link', () => {
    expect(buildConnectedApps(user(), ALL_ON, null).zwift.state).toBe('file');

    const legacy = buildConnectedApps(user({ zwift: true }), ALL_ON, null).zwift;
    expect(legacy.state).toBe('connected');
    expect(legacy.noteKey).toBe('SETTINGS.ZWIFT_LEGACY_LINK');
  });
});

describe('countConnected', () => {
  it('ignores the legacy Zwift link', () => {
    expect(countConnected(user({ strava: true, zwift: true, nolioWrite: true }))).toBe(2);
  });
});
