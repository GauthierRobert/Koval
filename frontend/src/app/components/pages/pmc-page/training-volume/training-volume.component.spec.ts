import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { beforeEach, describe, expect, it } from 'vitest';

import { VolumeEntry } from '../../../../services/analytics.service';
import { TrainingVolumeComponent } from './training-volume.component';

const ENTRY: VolumeEntry = {
  period: '2026-W48',
  totalTss: 420,
  totalDurationSeconds: 36000,
  totalDistanceMeters: 250000,
  sportTss: { CYCLING: 420 },
  sportDurationSeconds: { CYCLING: 36000 },
  sportDistanceMeters: { CYCLING: 250000 },
};

describe('TrainingVolumeComponent', () => {
  let http: HttpTestingController;
  let component: TrainingVolumeComponent;
  let shown: { status: string; entries: VolumeEntry[] } | undefined;

  const volume = (): TestRequest => http.expectOne((r) => r.url.endsWith('/api/sessions/volume'));

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TrainingVolumeComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideTranslateService(),
      ],
    });
    // The state is what is tested here; the chart needs a real browser.
    TestBed.overrideComponent(TrainingVolumeComponent, { set: { template: '', imports: [] } });
    component = TestBed.createComponent(TrainingVolumeComponent).componentInstance;
    http = TestBed.inject(HttpTestingController);
    component.volume$.subscribe((vm) => (shown = vm));
    TestBed.tick();
  });

  it('shows a skeleton, then the volume of the range', () => {
    const req = volume();
    expect(shown?.status).toBe('loading');
    req.flush([ENTRY]);
    expect(shown).toMatchObject({ status: 'ready', entries: [ENTRY] });
  });

  it('says a new range failed instead of keeping the old figures, and tries again', () => {
    volume().flush([ENTRY]);
    component.updateSpan({ from: '2026-01-01', to: '2026-02-01' });
    TestBed.tick();
    volume().flush(null, { status: 500, statusText: 'Server Error' });
    expect(shown).toMatchObject({ status: 'failed', entries: [] });

    component.retry$.next();
    volume().flush([ENTRY]);
    expect(shown?.status).toBe('ready');
  });

  it('explains typed dates that make no range and keeps the figures on screen', () => {
    volume().flush([ENTRY]);
    component.setDates('2026-03-01', '2026-02-01');
    expect(component.datesProblem()).toBe('ORDER');
    component.setDates('', '2026-02-01');
    expect(component.datesProblem()).toBe('MISSING');
    TestBed.tick();
    http.expectNone((r) => r.url.endsWith('/api/sessions/volume'));

    component.setDates('2026-01-01', '2026-02-01');
    TestBed.tick();
    expect(component.datesProblem()).toBeNull();
    expect(volume().request.params.get('from')).toBe('2026-01-01');
  });
});
