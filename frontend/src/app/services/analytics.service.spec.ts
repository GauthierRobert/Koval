import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AnalyticsService, VolumeEntry } from './analytics.service';

const ENTRY: VolumeEntry = {
  period: '2026-W48',
  totalTss: 420,
  totalDurationSeconds: 36000,
  totalDistanceMeters: 250000,
  sportTss: { CYCLING: 420 },
  sportDurationSeconds: { CYCLING: 36000 },
  sportDistanceMeters: { CYCLING: 250000 },
};

describe('AnalyticsService', () => {
  let service: AnalyticsService;
  let http: HttpTestingController;
  const volumeUrl = (url: string) => url.endsWith('/api/sessions/volume');

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AnalyticsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('requests volume with from/to and a weekly default grouping', () => {
    service.getVolume('2026-01-01', '2026-03-01').subscribe();
    const req = http.expectOne((r) => volumeUrl(r.url));
    expect(req.request.params.get('from')).toBe('2026-01-01');
    expect(req.request.params.get('to')).toBe('2026-03-01');
    expect(req.request.params.get('groupBy')).toBe('week');
    req.flush([]);
  });

  it('loadVolume flips loading on, then publishes the data and clears loading', async () => {
    service.loadVolume('2026-01-01', '2026-12-31', 'month');
    expect(await firstValueFrom(service.loading$)).toBe(true);

    const req = http.expectOne((r) => volumeUrl(r.url));
    expect(req.request.params.get('groupBy')).toBe('month');
    req.flush([ENTRY]);

    expect(await firstValueFrom(service.volume$)).toEqual([ENTRY]);
    expect(await firstValueFrom(service.loading$)).toBe(false);
  });

  it('loadVolume clears loading on failure and keeps the previous data', async () => {
    service.loadVolume('a', 'b');
    http.expectOne((r) => volumeUrl(r.url)).flush([ENTRY]);

    service.loadVolume('c', 'd');
    http
      .expectOne((r) => volumeUrl(r.url))
      .flush(null, { status: 500, statusText: 'Server Error' });

    expect(await firstValueFrom(service.loading$)).toBe(false);
    expect(await firstValueFrom(service.volume$)).toEqual([ENTRY]);
  });

  it('fetches power records and a session power curve', async () => {
    service.getPowerRecords('2026-01-01', '2026-02-01').subscribe();
    const records = http.expectOne((r) => r.url.endsWith('/api/sessions/power-records'));
    expect(records.request.params.get('from')).toBe('2026-01-01');
    records.flush([]);

    const curve = firstValueFrom(service.getSessionPowerCurve('s1'));
    http.expectOne((r) => r.url.endsWith('/api/sessions/s1/power-curve')).flush({ 5: 900 });
    expect(await curve).toEqual({ 5: 900 });
  });
});
