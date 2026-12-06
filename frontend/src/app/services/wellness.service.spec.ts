import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WellnessService, WellnessTrend } from './wellness.service';

const TREND: WellnessTrend = {
  asOf: '2026-12-06',
  latest: { id: 'w1', date: '2026-12-06', hrvRmssd: 60 },
  last7: emptyAverages(1),
  last28: emptyAverages(1),
  hrvBaseline: null,
  hrvDeviationPct: null,
  restingHrBaseline: null,
  restingHrDeviation: null,
  signal: null,
  entries: [{ id: 'w1', date: '2026-12-06', hrvRmssd: 60 }],
};

function emptyAverages(entries: number) {
  return {
    entries,
    hrvRmssd: null,
    restingHr: null,
    sleepHours: null,
    sleepQuality: null,
    fatigue: null,
    soreness: null,
    stress: null,
    mood: null,
  };
}

describe('WellnessService', () => {
  let service: WellnessService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(WellnessService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('starts undefined and emits the loaded trend', async () => {
    expect(await firstValueFrom(service.trend$)).toBeUndefined();
    service.loadTrend();
    const req = http.expectOne((r) => r.url.endsWith('/api/wellness/trend'));
    expect(req.request.params.get('asOf')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    req.flush(TREND);
    expect(await firstValueFrom(service.trend$)).toEqual(TREND);
  });

  it('emits null when the trend fails to load', async () => {
    service.loadTrend();
    http
      .expectOne((r) => r.url.endsWith('/api/wellness/trend'))
      .flush('boom', { status: 500, statusText: 'Server Error' });
    expect(await firstValueFrom(service.trend$)).toBeNull();
  });

  it('saves an entry by date and refreshes the trend', async () => {
    const saved = firstValueFrom(service.saveEntry('2026-12-06', { hrvRmssd: 61, mood: 4 }));
    const put = http.expectOne((r) => r.url.endsWith('/api/wellness/2026-12-06'));
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({ hrvRmssd: 61, mood: 4 });
    put.flush({ id: 'w1', date: '2026-12-06', hrvRmssd: 61, mood: 4 });
    expect((await saved).hrvRmssd).toBe(61);
    http.expectOne((r) => r.url.endsWith('/api/wellness/trend')).flush(TREND);
  });

  it('reads a coached athlete trend', () => {
    service.getAthleteTrend('a 1').subscribe();
    http.expectOne((r) => r.url.endsWith('/api/wellness/athletes/a%201/trend')).flush(TREND);
  });
});
