import { describe, expect, it } from 'vitest';
import type { User } from './auth.service';
import { connectedSyncProviders, libraryProviders } from './workout-sync.service';

const user = {
  linkedAccounts: { garmin: true, wahoo: true, suunto: true, nolioWrite: true },
} as User;

describe('connectedSyncProviders', () => {
  it('lists every linked app that takes the sport, whatever its auto-push', () => {
    expect(connectedSyncProviders(user, 'CYCLING')).toEqual(['garmin', 'wahoo', 'suunto', 'nolio']);
  });

  it('leaves Wahoo out for a swim', () => {
    expect(connectedSyncProviders(user, 'SWIMMING')).toEqual(['garmin', 'suunto', 'nolio']);
  });

  it('is empty without a user', () => {
    expect(connectedSyncProviders(null, 'CYCLING')).toEqual([]);
  });
});

describe('libraryProviders', () => {
  it('leaves Nolio out: it has no workout library', () => {
    expect(libraryProviders(user, 'RUNNING')).toEqual(['garmin', 'wahoo', 'suunto']);
  });
});
