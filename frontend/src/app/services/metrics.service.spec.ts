import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FitParseResult, FitRecord, MetricsService } from './metrics.service';

const RECORD: FitRecord = {
  timestamp: 1,
  power: 250,
  heartRate: 150,
  cadence: 90,
  speed: 9,
  distance: 9,
};

const parsed = (records: FitRecord[]): FitParseResult => ({
  records,
  timerEvents: [],
  laps: [],
  totalTimerTime: 0,
  totalElapsedTime: 0,
});

describe('MetricsService', () => {
  let service: MetricsService;
  let http: HttpTestingController;
  const fitUrl = (id: string) => `http://localhost:8080/api/sessions/${id}/fit`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(MetricsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('delegates TSS / IF math', () => {
    expect(service.computeIF(250, 250)).toBeCloseTo(1, 5);
    // One hour at FTP is 100 TSS by definition.
    expect(service.computeTss(3600, 250, 250)).toBeCloseTo(100, 0);
  });

  it('requests own and athlete PMC with the date range', () => {
    service.getPmc('2026-01-01', '2026-02-01').subscribe();
    const own = http.expectOne((r) => r.url.endsWith('/api/sessions/pmc'));
    expect(own.request.params.get('from')).toBe('2026-01-01');
    expect(own.request.params.get('to')).toBe('2026-02-01');
    own.flush([]);

    service.getAthletePmc('a1', 'f', 't').subscribe();
    http.expectOne((r) => r.url.endsWith('/api/coach/athletes/a1/pmc')).flush([]);
  });

  it('uploads a FIT buffer as a multipart file named after the session', () => {
    service.uploadFit('s1', new ArrayBuffer(4)).subscribe();
    const req = http.expectOne(fitUrl('s1'));
    expect(req.request.method).toBe('POST');
    const file = (req.request.body as FormData).get('file') as File;
    expect(file.name).toBe('s1.fit');
    req.flush(null);
  });

  it('downloads the stored FIT as an ArrayBuffer', () => {
    service.downloadStoredFit('s1').subscribe();
    const req = http.expectOne(fitUrl('s1'));
    expect(req.request.method).toBe('GET');
    expect(req.request.responseType).toBe('arraybuffer');
    req.flush(new ArrayBuffer(2));
  });

  it('downloads and parses a session FIT once, then serves it from cache', async () => {
    const parse = vi.spyOn(service, 'parseFitFile').mockResolvedValue(parsed([RECORD]));

    const first = firstValueFrom(service.getCachedFitRecords('s1'));
    http.expectOne(fitUrl('s1')).flush(new ArrayBuffer(8));
    expect(await first).toEqual([RECORD]);

    expect(await firstValueFrom(service.getCachedFitRecords('s1'))).toEqual([RECORD]);
    http.expectNone(fitUrl('s1'));
    expect(parse).toHaveBeenCalledTimes(1);
  });

  it('shares a single in-flight download between concurrent callers', async () => {
    vi.spyOn(service, 'parseFitFile').mockResolvedValue(parsed([RECORD]));

    const a = firstValueFrom(service.getCachedFitRecords('s2'));
    const b = firstValueFrom(service.getCachedFitRecords('s2'));
    http.expectOne(fitUrl('s2')).flush(new ArrayBuffer(8));

    expect(await a).toEqual([RECORD]);
    expect(await b).toEqual([RECORD]);
  });

  it('does not cache a failed download: the next call retries', async () => {
    vi.spyOn(service, 'parseFitFile').mockResolvedValue(parsed([RECORD]));

    const failed = firstValueFrom(service.getCachedFitRecords('s3'));
    http.expectOne(fitUrl('s3')).flush(null, { status: 500, statusText: 'x' });
    await expect(failed).rejects.toMatchObject({ status: 500 });

    const retry = firstValueFrom(service.getCachedFitRecords('s3'));
    http.expectOne(fitUrl('s3')).flush(new ArrayBuffer(8));
    expect(await retry).toEqual([RECORD]);
  });
});
