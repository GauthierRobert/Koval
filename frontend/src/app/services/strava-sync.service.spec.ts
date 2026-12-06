import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { StravaSyncService, SyncStatus } from './strava-sync.service';
import { AuthService } from './auth.service';
import { HistoryService } from './history.service';
import { User } from '../models/user.model';

const STATUS: SyncStatus = {
  stravaConnected: true,
  lastSyncAt: '2026-11-30T08:00:00',
  memberSince: '2026-01-01T00:00:00',
};

describe('StravaSyncService', () => {
  let service: StravaSyncService;
  let http: HttpTestingController;
  let user$: BehaviorSubject<User | null>;
  const reload = vi.fn();

  const withStrava = (strava: boolean) => ({ linkedAccounts: { strava } }) as unknown as User;
  const statusUrl = (url: string) => url.endsWith('/api/integration/strava/status');

  beforeEach(() => {
    user$ = new BehaviorSubject<User | null>(null);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { user$ } },
        { provide: HistoryService, useValue: { reload } },
      ],
    });
    service = TestBed.inject(StravaSyncService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('emits null without calling the API while Strava is not linked', () => {
    const values: unknown[] = [];
    service.status$.subscribe((s) => values.push(s));
    user$.next(withStrava(false));

    http.expectNone((req) => statusUrl(req.url));
    expect(values).toEqual([null]);
  });

  it('loads the status once Strava gets linked', () => {
    let latest: SyncStatus | null = null;
    service.status$.subscribe((s) => (latest = s));

    user$.next(withStrava(true));
    http.expectOne((req) => statusUrl(req.url)).flush(STATUS);

    expect(latest).toEqual(STATUS);
  });

  it('refreshes the status and the history after an import that brought activities', () => {
    let latest: SyncStatus | null = null;
    service.status$.subscribe((s) => (latest = s));
    user$.next(withStrava(true));
    http.expectOne((req) => statusUrl(req.url)).flush(STATUS);

    service.importHistory(30).subscribe();
    const importReq = http.expectOne((req) => req.url.includes('/import-history?days=30'));
    expect(importReq.request.method).toBe('POST');
    importReq.flush({ totalFetched: 3, newlyImported: 2, skippedDuplicates: 1, skippedErrors: 0 });

    const refreshed = { ...STATUS, lastSyncAt: '2026-12-04T10:00:00' };
    http.expectOne((req) => statusUrl(req.url)).flush(refreshed);

    expect(latest).toEqual(refreshed);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('flags the import while it runs and clears the flag when it fails', () => {
    const flags: boolean[] = [];
    service.syncing$.subscribe((v) => flags.push(v));

    service.importHistory(7).subscribe({ error: () => undefined });
    http
      .expectOne((req) => req.url.endsWith('/api/integration/strava/import-history?days=7'))
      .flush('x', { status: 502, statusText: 'Bad Gateway' });

    expect(flags).toEqual([false, true, false]);
  });
});
