import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { BehaviorSubject, firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { Training, TRAINING_PAGE_SIZE, TrainingService } from './training.service';
import { AuthService } from './auth.service';
import { User } from '../models/user.model';

const summary = (id: string, extra: Partial<Training> = {}): Training =>
  ({ id, title: id, description: '', sportType: 'CYCLING', ...extra }) as Training;

/** Spring `PagedModel` (VIA_DTO) as the backend serialises it. */
const pageOf = (ids: string[], number: number, totalElements: number) => ({
  content: ids.map((id) => summary(id)),
  page: {
    size: TRAINING_PAGE_SIZE,
    number,
    totalElements,
    totalPages: Math.ceil(totalElements / TRAINING_PAGE_SIZE),
  },
});

describe('TrainingService library paging', () => {
  let service: TrainingService;
  let http: HttpTestingController;

  const isPage = (n: number) => (req: { url: string; urlWithParams: string }) =>
    req.url.includes('/api/trainings/summary') && req.urlWithParams.includes(`page=${n}&`);

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { user$: new BehaviorSubject<User | null>(null) } },
      ],
    });
    service = TestBed.inject(TrainingService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads the first summary page sorted favorites first, then newest', async () => {
    service.loadTrainings();
    const req = http.expectOne(isPage(0));
    expect(req.request.urlWithParams).toContain(`size=${TRAINING_PAGE_SIZE}`);
    expect(req.request.urlWithParams).toContain('sort=favorite,desc&sort=createdAt,desc');
    req.flush(pageOf(['a', 'b'], 0, 120));

    expect((await firstValueFrom(service.trainings$)).map((t) => t.id)).toEqual(['a', 'b']);
    expect(await firstValueFrom(service.hasMoreTrainings$)).toBe(true);
    expect(await firstValueFrom(service.trainingsTotal$)).toBe(120);
  });

  it('appends the next page and stops when the last one is loaded', async () => {
    service.loadTrainings();
    http.expectOne(isPage(0)).flush(pageOf(['a'], 0, 60));

    service.loadMoreTrainings();
    service.loadMoreTrainings(); // in flight: no second request
    http.expectOne(isPage(1)).flush(pageOf(['b'], 1, 60));

    expect((await firstValueFrom(service.trainings$)).map((t) => t.id)).toEqual(['a', 'b']);
    expect(await firstValueFrom(service.hasMoreTrainings$)).toBe(false);
    service.loadMoreTrainings();
    http.expectNone(isPage(2));
  });

  it('loadAllTrainings fetches every remaining page once the first one is in', async () => {
    const all = service.loadAllTrainings();
    http.expectOne(isPage(0)).flush(pageOf(['a'], 0, 140));
    http.expectOne(isPage(1)).flush(pageOf(['b'], 1, 140));
    http.expectOne(isPage(2)).flush(pageOf(['c'], 2, 140));

    expect((await firstValueFrom(all)).map((t) => t.id)).toEqual(['a', 'b', 'c']);
    expect(await firstValueFrom(service.hasMoreTrainings$)).toBe(false);
  });

  it('a refresh reloads every page already loaded', async () => {
    service.loadTrainings();
    http.expectOne(isPage(0)).flush(pageOf(['a'], 0, 60));
    service.loadMoreTrainings();
    http.expectOne(isPage(1)).flush(pageOf(['b'], 1, 60));

    service.loadTrainings();
    http.expectOne(isPage(0)).flush(pageOf(['a', 'new'], 0, 61));
    http.expectOne(isPage(1)).flush(pageOf(['b'], 1, 61));

    expect((await firstValueFrom(service.trainings$)).map((t) => t.id)).toEqual(['a', 'new', 'b']);
  });

  it('getTrainingById fetches the full workout when the list only has its summary', async () => {
    service.loadTrainings();
    http.expectOne(isPage(0)).flush(pageOf(['a'], 0, 1));

    const full = summary('a', { blocks: [] });
    const result = firstValueFrom(service.getTrainingById('a'));
    http.expectOne((r) => r.url.endsWith('/api/trainings/a')).flush(full);
    expect(await result).toEqual(full);

    // Cached afterwards: no second request.
    expect(await firstValueFrom(service.getTrainingById('a'))).toEqual(full);
  });

  it('a created workout is listed and served from the cache', async () => {
    const created = summary('n', { blocks: [] });
    const done = firstValueFrom(service.createTraining({ title: 'n' }));
    http.expectOne((r) => r.method === 'POST').flush(created);
    await done;

    expect((await firstValueFrom(service.trainings$))[0].id).toBe('n');
    expect(await firstValueFrom(service.trainingsTotal$)).toBe(1);
    expect(await firstValueFrom(service.getTrainingById('n'))).toEqual(created);
  });

  it('tells a library that could not be loaded from an empty one', async () => {
    service.loadTrainings();
    expect(await firstValueFrom(service.trainingsPhase$)).toBe('loading');
    http.expectOne(isPage(0)).flush(null, { status: 503, statusText: 'x' });
    expect(await firstValueFrom(service.trainingsPhase$)).toBe('failed');

    service.loadTrainings();
    http.expectOne(isPage(0)).flush(pageOf([], 0, 0));
    expect(await firstValueFrom(service.trainingsPhase$)).toBe('ready');
  });

  it('keeps the workouts on screen when a refresh fails', async () => {
    service.loadTrainings();
    http.expectOne(isPage(0)).flush(pageOf(['a'], 0, 1));
    service.loadTrainings();
    http.expectOne(isPage(0)).flush(null, { status: 503, statusText: 'x' });
    expect((await firstValueFrom(service.trainings$)).map((t) => t.id)).toEqual(['a']);
    expect(await firstValueFrom(service.trainingsPhase$)).toBe('ready');
  });
});
