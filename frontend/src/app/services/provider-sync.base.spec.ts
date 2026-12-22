import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom, of } from 'rxjs';
import { AuthService } from './auth.service';
import { CorosSyncService } from './coros-sync.service';
import { WahooSyncService } from './wahoo-sync.service';
import { GarminSyncService } from './garmin-sync.service';
import { PolarSyncService } from './polar-sync.service';
import { SuuntoSyncService } from './suunto-sync.service';
import { StravaSyncService } from './strava-sync.service';
import { NolioSyncService } from './nolio-sync.service';
import { HistoryService } from './history.service';

describe('ProviderSyncService subclasses', () => {
  let http: HttpTestingController;
  const updateUser = vi.fn();
  const refreshUser = vi.fn();

  beforeEach(() => {
    updateUser.mockReset();
    refreshUser.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { updateUser, refreshUser, user$: of(null) } },
        { provide: HistoryService, useValue: { reload: vi.fn() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  it('completes OAuth on the provider callback and publishes the user', async () => {
    const service = TestBed.inject(CorosSyncService);
    const result = firstValueFrom(service.completeOAuth('c 1', 's'));

    const req = http.expectOne((r) =>
      r.url.endsWith('/api/integration/coros/callback?code=c+1&state=s'),
    );
    expect(req.request.method).toBe('POST');
    req.flush({ id: 'u1' });

    await expect(result).resolves.toEqual({ id: 'u1' });
    expect(updateUser).toHaveBeenCalledWith({ id: 'u1' });
  });

  it('imports once when the button is pressed twice', () => {
    const service = TestBed.inject(PolarSyncService);
    const done = vi.fn();
    service.importHistory().subscribe(done);
    service.importHistory().subscribe(done);
    http
      .expectOne((r) => r.url.endsWith('/api/integration/polar/import-history'))
      .flush({ totalFetched: 0 });
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('flags the history import while it runs, also when it fails', async () => {
    const service = TestBed.inject(SuuntoSyncService);
    const flags: boolean[] = [];
    service.importing$.subscribe((v) => flags.push(v));

    service.importHistory().subscribe({ error: () => undefined });
    http
      .expectOne((r) => r.url.endsWith('/api/integration/suunto/import-history'))
      .flush('x', {
        status: 502,
        statusText: 'Bad Gateway',
      });

    expect(flags).toEqual([false, true, false]);
  });

  it('disconnects every provider through the uniform endpoint and publishes the user', () => {
    TestBed.inject(CorosSyncService).disconnect().subscribe();
    TestBed.inject(WahooSyncService).disconnect().subscribe();
    TestBed.inject(GarminSyncService).disconnect().subscribe();
    TestBed.inject(PolarSyncService).disconnect().subscribe();
    TestBed.inject(SuuntoSyncService).disconnect().subscribe();
    TestBed.inject(StravaSyncService).disconnect().subscribe();
    TestBed.inject(NolioSyncService).disconnectWrite().subscribe();

    for (const provider of ['coros', 'wahoo', 'garmin', 'polar', 'suunto', 'strava', 'nolio']) {
      const req = http.expectOne((r) => r.url.endsWith(`/api/integration/${provider}`));
      expect(req.request.method).toBe('DELETE');
      req.flush({ id: 'u1' });
    }
    expect(updateUser).toHaveBeenCalledTimes(7);
  });

  it('reloads the user after a Nolio change that does not return it', () => {
    TestBed.inject(NolioSyncService).setAutoSync(true).subscribe();
    const req = http.expectOne((r) => r.url.endsWith('/api/integration/nolio/settings'));
    expect(req.request.method).toBe('PATCH');
    req.flush(null);
    expect(refreshUser).toHaveBeenCalledTimes(1);
  });

  it('sets auto-push for Garmin', () => {
    TestBed.inject(GarminSyncService).setAutoPush(true).subscribe();
    const req = http.expectOne((r) => r.url.endsWith('/api/integration/garmin/auto-push'));
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ enabled: true });
  });
});
