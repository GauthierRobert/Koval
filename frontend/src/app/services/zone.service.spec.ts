import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ZoneService } from './zone.service';
import { ZoneSystem } from './zone';

const SYSTEM: ZoneSystem = {
  id: 'z1',
  name: 'Coggan',
  coachId: 'c1',
  sportType: 'CYCLING',
  referenceType: 'FTP',
  zones: [{ label: 'Z1', low: 0, high: 55 }],
};

describe('ZoneService', () => {
  let service: ZoneService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ZoneService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists coach and visible zone systems', async () => {
    const coach = firstValueFrom(service.getCoachZoneSystems());
    http.expectOne({ method: 'GET', url: 'http://localhost:8080/api/zones/coach' }).flush([SYSTEM]);
    expect(await coach).toEqual([SYSTEM]);

    const mine = firstValueFrom(service.getMyZoneSystems());
    http.expectOne({ method: 'GET', url: 'http://localhost:8080/api/zones/my-zones' }).flush([]);
    expect(await mine).toEqual([]);
  });

  it('creates, updates and deletes with the right verbs and bodies', () => {
    service.createZoneSystem(SYSTEM).subscribe();
    const create = http.expectOne((r) => r.url.endsWith('/api/zones/coach'));
    expect(create.request.method).toBe('POST');
    expect(create.request.body).toEqual(SYSTEM);
    create.flush(SYSTEM);

    service.updateZoneSystem('z1', SYSTEM).subscribe();
    const update = http.expectOne((r) => r.url.endsWith('/api/zones/coach/z1'));
    expect(update.request.method).toBe('PUT');
    update.flush(SYSTEM);

    service.deleteZoneSystem('z1').subscribe();
    expect(http.expectOne((r) => r.url.endsWith('/api/zones/coach/z1')).request.method).toBe(
      'DELETE',
    );
  });

  it('fetches a single system by id', () => {
    service.getZoneSystemById('abc').subscribe();
    http.expectOne({ method: 'GET', url: 'http://localhost:8080/api/zones/abc' }).flush(SYSTEM);
  });

  it('toggles the sport default through a query parameter', () => {
    service.setDefaultForSport('z1', false).subscribe();
    const req = http.expectOne((r) => r.url.endsWith('/api/zones/coach/z1/default?value=false'));
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({});
    req.flush(SYSTEM);
  });
});
