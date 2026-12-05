import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NotationService } from './notation.service';

describe('NotationService', () => {
  let service: NotationService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(NotationService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('parses one workout with its sport', async () => {
    const result = firstValueFrom(service.parse('10min 85%', 'RUNNING'));
    const req = http.expectOne((r) => r.url.endsWith('/api/trainings/notation/parse'));
    expect(req.request.body).toEqual({ notation: '10min 85%', sportType: 'RUNNING' });
    req.flush({ blocks: [{ type: 'STEADY', label: 'Steady 85%' }] });
    expect((await result).blocks).toHaveLength(1);
  });

  it('previews and imports a batch', () => {
    service.previewBatch('RUN | 30min Z2').subscribe();
    http.expectOne((r) => r.url.endsWith('/api/trainings/notation/batch/preview')).flush({});
    service.importBatch('RUN | 30min Z2', ['g1']).subscribe();
    const req = http.expectOne((r) => r.url.endsWith('/api/trainings/notation/batch'));
    expect(req.request.body).toEqual({ text: 'RUN | 30min Z2', groupIds: ['g1'] });
    req.flush({ trainings: [] });
  });

  it('previews and creates a plan', () => {
    service.previewPlan('PLAN x').subscribe();
    http.expectOne((r) => r.url.endsWith('/api/plans/notation/preview')).flush({});
    service.createPlan('PLAN x').subscribe();
    const req = http.expectOne((r) => r.url.endsWith('/api/plans/notation'));
    expect(req.request.method).toBe('POST');
    req.flush({});
  });
});
