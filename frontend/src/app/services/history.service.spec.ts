import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, firstValueFrom, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  HistoryService,
  SavedSession,
  sessionDistanceMeters,
  sessionMovingSeconds,
} from './history.service';
import { AuthService } from './auth.service';
import { FitExportService } from './fit-export.service';
import { MetricsService } from './metrics.service';
import { ErrorToastService } from './error-toast.service';
import { SessionSummary } from './workout-session.util';
import { User } from '../models/user.model';

const raw = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: `Session ${id}`,
  totalDurationSeconds: 3600,
  avgPower: 200,
  avgHR: 140,
  avgCadence: 90,
  sportType: 'CYCLING',
  completedAt: '2026-12-01T10:00:00',
  ...extra,
});

const windowResp = (ids: string[], hasMore = false, windowStart = '2026-10-01') => ({
  sessions: ids.map((id) => raw(id)),
  windowStart,
  windowEnd: '2026-12-06',
  hasMore,
});

describe('HistoryService', () => {
  let service: HistoryService;
  let http: HttpTestingController;
  let user$: BehaviorSubject<User | null>;
  const base = 'http://localhost:8080/api/sessions';
  const uploadFit = vi.fn();
  const buildFit = vi.fn();
  const showWithAction = vi.fn();
  const dismissMessage = vi.fn();

  const isWindow = (r: { url: string }) => r.url === `${base}/window`;
  const state = () => firstValueFrom(service.historyState$);
  const sessions = () => firstValueFrom(service.sessions$);

  beforeEach(() => {
    uploadFit.mockReset();
    buildFit.mockReset();
    showWithAction.mockReset();
    user$ = new BehaviorSubject<User | null>(null);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { user$ } },
        { provide: FitExportService, useValue: { buildFit } },
        { provide: MetricsService, useValue: { uploadFit } },
        { provide: ErrorToastService, useValue: { showWithAction, dismissMessage } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
      ],
    });
    service = TestBed.inject(HistoryService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function signIn(ids: string[] = ['s1', 's2'], hasMore = true): TestRequest {
    user$.next({ id: 'u1' } as User);
    const req = http.expectOne(isWindow);
    req.flush(windowResp(ids, hasMore));
    return req;
  }

  describe('loading windows', () => {
    it('loads the last 8 weeks once a user signs in and seeds both views', async () => {
      http.expectNone(isWindow);
      const req = signIn(['s1'], true);

      expect(req.request.params.get('weeks')).toBe('8');
      expect(req.request.params.has('before')).toBe(false);
      const s = await state();
      expect(s.sessions.map((x) => x.id)).toEqual(['s1']);
      expect(s.hasMore).toBe(true);
      expect(s.loading).toBe(false);
      expect(s.oldestWindowStart).toBe('2026-10-01');
      expect((await sessions())[0].date).toBeInstanceOf(Date);
      expect(await firstValueFrom(service.loading$)).toBe(false);
    });

    it('normalises the wire session (nulls to undefined, moving time, defaults)', async () => {
      user$.next({ id: 'u1' } as User);
      http.expectOne(isWindow).flush({
        ...windowResp([]),
        sessions: [raw('s1', { tss: null, movingTimeSeconds: 3000, totalDistance: 30000 })],
      });
      const [s] = await sessions();
      expect(s.totalDuration).toBe(3600);
      expect(s.tss).toBeUndefined();
      expect(s.movingTime).toBe(3000);
      expect(s.avgSpeed).toBe(0);
      expect(s.blockSummaries).toEqual([]);
    });

    it('applies filters as query params without touching the dashboard sessions', async () => {
      signIn(['s1', 's2']);

      service.setHistoryFilters({ sport: 'RUNNING', from: '', tssMin: 0, durationMaxSec: 3600 });
      expect((await state()).sessions).toEqual([]);
      expect((await state()).loading).toBe(true);

      const req = http.expectOne(isWindow);
      expect(req.request.params.get('sport')).toBe('RUNNING');
      expect(req.request.params.has('from')).toBe(false);
      expect(req.request.params.get('tssMin')).toBe('0');
      expect(req.request.params.get('durationMaxSec')).toBe('3600');
      req.flush(windowResp(['r1']));

      expect((await state()).sessions.map((s) => s.id)).toEqual(['r1']);
      expect((await sessions()).map((s) => s.id)).toEqual(['s1', 's2']);
    });

    it('drops a superseded filter response', async () => {
      signIn();
      service.setHistoryFilters({ sport: 'RUNNING' });
      const stale = http.expectOne(isWindow);
      service.setHistoryFilters({ sport: 'SWIMMING' });
      const fresh = http.expectOne(isWindow);

      fresh.flush(windowResp(['swim']));
      stale.flush(windowResp(['run']));

      const s = await state();
      expect(s.sessions.map((x) => x.id)).toEqual(['swim']);
      expect(s.filters.sport).toBe('SWIMMING');
    });

    it('appends older windows using the oldest window start and current filters', async () => {
      signIn(['s1'], true);
      service.loadOlderHistory();
      const req = http.expectOne(isWindow);
      expect(req.request.params.get('before')).toBe('2026-10-01');
      req.flush(windowResp(['old'], false, '2026-08-01'));

      const s = await state();
      expect(s.sessions.map((x) => x.id)).toEqual(['s1', 'old']);
      expect(s.hasMore).toBe(false);
      expect(s.oldestWindowStart).toBe('2026-08-01');
    });

    it('does not fetch older history when there is no more data or a load is running', () => {
      signIn(['s1'], false);
      service.loadOlderHistory();
      http.expectNone(isWindow);

      service.reload();
      service.loadOlderHistory(); // still loading
      http.expectOne(isWindow).flush(windowResp([]));
    });

    it('ignores an older-page response that lands after filters changed', async () => {
      signIn(['s1'], true);
      service.loadOlderHistory();
      const older = http.expectOne(isWindow);
      service.setHistoryFilters({ sport: 'RUNNING' });
      const filtered = http.expectOne(isWindow);

      older.flush(windowResp(['old']));
      filtered.flush(windowResp(['r1']));

      expect((await state()).sessions.map((x) => x.id)).toEqual(['r1']);
    });

    it('clears the loading flags when the initial load fails', async () => {
      user$.next({ id: 'u1' } as User);
      http.expectOne(isWindow).flush(null, { status: 500, statusText: 'x' });
      expect(await firstValueFrom(service.loading$)).toBe(false);
      expect((await state()).loading).toBe(false);
    });
  });

  describe('selection', () => {
    it('selects a loaded session without HTTP and fetches an unknown one', async () => {
      signIn(['s1']);
      service.selectSessionById('s1');
      expect((await firstValueFrom(service.selectedSession$))?.id).toBe('s1');

      service.selectSessionById('far');
      http.expectOne(`${base}/far`).flush(raw('far'));
      expect((await firstValueFrom(service.selectedSession$))?.id).toBe('far');
    });

    it('clears the selection when a deep-linked session cannot be fetched', async () => {
      service.selectSessionById('gone');
      http.expectOne(`${base}/gone`).flush(null, { status: 404, statusText: 'x' });
      expect(await firstValueFrom(service.selectedSession$)).toBeNull();
      expect(await firstValueFrom(service.selectionError$)).toBe('missing');
    });

    it('tells a server that is down from a deleted session, and can be asked again', async () => {
      service.selectSessionById('far');
      http.expectOne(`${base}/far`).flush(null, { status: 503, statusText: 'x' });
      expect(await firstValueFrom(service.selectionError$)).toBe('failed');

      service.selectSessionById('far');
      http.expectOne(`${base}/far`).flush(raw('far'));
      expect(await firstValueFrom(service.selectionError$)).toBeNull();
      expect((await firstValueFrom(service.selectedSession$))?.id).toBe('far');
    });
  });

  describe('failed loads', () => {
    const fail = { status: 503, statusText: 'x' };

    it('keeps what is shown when older weeks fail, and retries those weeks', async () => {
      signIn(['s1'], true);
      service.loadOlderHistory();
      http.expectOne(isWindow).flush(null, fail);
      expect(await state()).toMatchObject({ failed: true, loading: false });
      expect((await state()).sessions.map((s) => s.id)).toEqual(['s1']);

      service.retryHistory();
      const again = http.expectOne(isWindow);
      expect(again.request.params.get('before')).toBe('2026-10-01');
      again.flush(windowResp(['s2']));
      expect((await state()).failed).toBe(false);
      expect((await state()).sessions.map((s) => s.id)).toEqual(['s1', 's2']);
    });

    it('retries the filters that failed', async () => {
      signIn(['s1']);
      service.setHistoryFilters({ sport: 'RUNNING' });
      http.expectOne(isWindow).flush(null, fail);
      expect((await state()).failed).toBe(true);

      service.retryHistory();
      const again = http.expectOne(isWindow);
      expect(again.request.params.get('sport')).toBe('RUNNING');
      again.flush(windowResp(['r1']));
      expect((await state()).sessions.map((s) => s.id)).toEqual(['r1']);
    });

    it('starts at the end of a period that is over', () => {
      signIn(['s1']);
      service.setHistoryFilters({ from: '2020-06-01', to: '2020-06-10' });
      const req = http.expectOne(isWindow);
      expect(req.request.params.get('before')).toBe('2020-06-11');
      req.flush(windowResp([]));
    });
  });

  describe('saving', () => {
    const summary = (extra: Partial<SessionSummary> = {}) =>
      ({
        title: 'Ride',
        totalDuration: 1800,
        avgPower: 210,
        avgHR: 150,
        avgCadence: 85,
        avgSpeed: 9,
        sportType: 'CYCLING',
        blockSummaries: [],
        history: [],
        ...extra,
      }) as SessionSummary;

    it('posts the summary, prepends it and selects it when there is no FIT', async () => {
      signIn(['s1']);
      const saved = firstValueFrom(service.saveSession(summary()));
      const req = http.expectOne((r) => r.url === base && r.method === 'POST');
      expect(req.request.body).toMatchObject({ title: 'Ride', totalDurationSeconds: 1800 });
      expect(req.request.body.completedAt).toBeUndefined();
      req.flush(raw('new', { tss: 40 }));

      expect((await saved).id).toBe('new');
      expect((await sessions()).map((s) => s.id)).toEqual(['new', 's1']);
      expect((await state()).sessions[0].id).toBe('new');
      expect((await firstValueFrom(service.selectedSession$))?.id).toBe('new');
      expect(uploadFit).not.toHaveBeenCalled();
      expect(showWithAction).not.toHaveBeenCalled();
    });

    it('does not prepend into a history view filtered on another sport', async () => {
      signIn(['s1']);
      service.setHistoryFilters({ sport: 'RUNNING' });
      http.expectOne(isWindow).flush(windowResp(['r1']));

      service.saveSession(summary()).subscribe();
      http.expectOne((r) => r.url === base && r.method === 'POST').flush(raw('new'));

      expect((await state()).sessions.map((s) => s.id)).toEqual(['r1']);
      expect((await sessions())[0].id).toBe('new');
    });

    it('uploads the FIT and emits the server-refreshed session', async () => {
      uploadFit.mockReturnValue(of(undefined));
      const result = firstValueFrom(service.saveSession(summary(), new ArrayBuffer(4)));
      http.expectOne((r) => r.url === base && r.method === 'POST').flush(raw('new'));

      expect(uploadFit).toHaveBeenCalledWith('new', expect.any(ArrayBuffer));
      http.expectOne(`${base}/new`).flush(raw('new', { tss: 77 }));

      expect((await result).tss).toBe(77);
      expect((await sessions())[0].tss).toBe(77);
    });

    it('builds a FIT from recorded history when none was given', () => {
      const built = new ArrayBuffer(2);
      buildFit.mockReturnValue(built);
      uploadFit.mockReturnValue(throwError(() => new Error('upload failed')));
      const s = summary({ history: [{}] as unknown as SessionSummary['history'] });

      service.saveSession(s).subscribe();
      http.expectOne((r) => r.url === base && r.method === 'POST').flush(raw('new'));

      expect(buildFit).toHaveBeenCalled();
      expect(uploadFit).toHaveBeenCalledWith('new', built);
    });

    it('says when the session is stored without its FIT file', async () => {
      uploadFit.mockReturnValue(throwError(() => new Error('nope')));
      const result = firstValueFrom(service.saveSession(summary(), new ArrayBuffer(4)));
      http.expectOne((r) => r.url === base && r.method === 'POST').flush(raw('new', { tss: 10 }));
      expect(await result).toMatchObject({ id: 'new', tss: 10, detailsMissing: true });
      expect(dismissMessage).toHaveBeenCalled();
    });

    it('sends only the missing file when an earlier save was cut short', async () => {
      const completedAt = new Date('2026-12-01T10:00:00');
      uploadFit.mockReturnValue(of(undefined));
      const result = firstValueFrom(
        service.saveSession(summary({ totalDuration: 3600 }), new ArrayBuffer(4), completedAt),
      );
      http
        .expectOne((r) => r.url === base && r.method === 'POST')
        .flush({ code: 'SESSION_DUPLICATE' }, { status: 400, statusText: 'x' });
      const day = http.expectOne(isWindow);
      expect(day.request.params.get('from')).toBe('2026-12-01');
      day.flush(windowResp(['stored']));

      expect(uploadFit).toHaveBeenCalledWith('stored', expect.any(ArrayBuffer));
      http.expectOne(`${base}/stored`).flush(raw('stored', { fitFileId: 'f1' }));
      expect((await result).detailsMissing).toBeFalsy();
    });

    it('reports a real duplicate as such', async () => {
      const completedAt = new Date('2026-12-01T10:00:00');
      const result = firstValueFrom(
        service.saveSession(summary({ totalDuration: 3600 }), new ArrayBuffer(4), completedAt),
      );
      http
        .expectOne((r) => r.url === base && r.method === 'POST')
        .flush({ code: 'SESSION_DUPLICATE' }, { status: 400, statusText: 'x' });
      http.expectOne(isWindow).flush({
        ...windowResp([]),
        sessions: [raw('stored', { fitFileId: 'f1' })],
      });
      await expect(result).rejects.toMatchObject({ status: 400 });
      expect(uploadFit).not.toHaveBeenCalled();
    });

    it('propagates a failed save', async () => {
      const result = firstValueFrom(service.saveSession(summary()));
      http
        .expectOne((r) => r.url === base && r.method === 'POST')
        .flush(null, { status: 500, statusText: 'x' });
      await expect(result).rejects.toMatchObject({ status: 500 });
    });

    it('offers an undo toast when the backend auto-linked the save', async () => {
      service.saveSession(summary()).subscribe();
      http
        .expectOne((r) => r.url === base && r.method === 'POST')
        .flush(raw('new', { scheduledWorkoutId: 'w1' }));

      expect(showWithAction).toHaveBeenCalledTimes(1);
      const [message, action, severity] = showWithAction.mock.calls[0];
      expect(message).toBe('WORKOUT_HISTORY.AUTO_LINKED_TOAST');
      expect(severity).toBe('success');

      action.onClick();
      http.expectOne(`${base}/new/unlink-schedule`).flush(raw('new'));
    });

    it('does not offer undo when the caller supplied the scheduled workout', () => {
      service.saveSession(summary({ scheduledWorkoutId: 'w1' })).subscribe();
      http
        .expectOne((r) => r.url === base && r.method === 'POST')
        .flush(raw('new', { scheduledWorkoutId: 'w1' }));
      expect(showWithAction).not.toHaveBeenCalled();
    });
  });

  describe('mutations', () => {
    it('removes a session only after the delete succeeds and clears its selection', async () => {
      signIn(['s1', 's2']);
      service.selectSessionById('s1');

      service.deleteSession('s1').subscribe();
      const req = http.expectOne(`${base}/s1`);
      expect(req.request.method).toBe('DELETE');
      expect((await sessions()).length).toBe(2);
      req.flush(null);

      expect((await sessions()).map((s) => s.id)).toEqual(['s2']);
      expect((await state()).sessions.map((s) => s.id)).toEqual(['s2']);
      expect(await firstValueFrom(service.selectedSession$)).toBeNull();
    });

    it('keeps the session when the delete fails', async () => {
      signIn(['s1']);
      service.deleteSession('s1').subscribe({ error: () => {} });
      http.expectOne(`${base}/s1`).flush(null, { status: 403, statusText: 'x' });
      expect((await sessions()).map((s) => s.id)).toEqual(['s1']);
    });

    it('mirrors link/classify responses into both views and the selection', async () => {
      signIn(['s1']);
      service.selectSessionById('s1');

      service.linkToScheduledWorkout('s1', 'w9').subscribe();
      http.expectOne(`${base}/s1/link/w9`).flush(raw('s1', { scheduledWorkoutId: 'w9' }));
      expect((await sessions())[0].scheduledWorkoutId).toBe('w9');
      expect((await firstValueFrom(service.selectedSession$))?.scheduledWorkoutId).toBe('w9');

      service.classifyRace('s1', 'r1', 'RACE').subscribe();
      const classify = http.expectOne(`${base}/s1/classify-race`);
      expect(classify.request.body).toEqual({ raceId: 'r1', role: 'RACE' });
      classify.flush(raw('s1', { raceId: 'r1', raceRole: 'RACE' }));
      expect((await state()).sessions[0].raceRole).toBe('RACE');
    });

    it('patches a session and merges the response', async () => {
      signIn(['s1']);
      service.updateSession('s1', { rpe: 7 }).subscribe();
      const req = http.expectOne(`${base}/s1`);
      expect(req.request.method).toBe('PATCH');
      expect(req.request.body).toEqual({ rpe: 7 });
      req.flush({ rpe: 7 });

      const [s] = await sessions();
      expect(s.rpe).toBe(7);
      expect(s.title).toBe('Session s1');
    });

    it('creates a manual session with zero defaults for missing metrics', async () => {
      service
        .createManualSession({
          title: 'Run',
          sportType: 'RUNNING',
          completedAt: '2026-12-05T08:00:00',
          totalDurationSeconds: 1800,
          totalDistance: 5000,
          avgPower: null,
          avgHR: null,
          avgCadence: null,
          rpe: 5,
        })
        .subscribe();
      const req = http.expectOne(base);
      expect(req.request.body).toMatchObject({
        avgPower: 0,
        avgHR: 0,
        avgCadence: 0,
        manuallyCreated: true,
        rpe: 5,
      });
      req.flush(raw('m1', { sportType: 'RUNNING', manuallyCreated: true }));
      expect((await sessions())[0].manuallyCreated).toBe(true);
    });

    it('applies an alignment score locally', async () => {
      signIn(['s1']);
      const score = { athleteScore: 4 } as unknown as SavedSession['alignmentScore'];
      service.applyAlignment('s1', score!);
      expect((await sessions())[0].alignmentScore).toEqual(score);
    });
  });
});

describe('session distance helpers', () => {
  const base = { totalDuration: 4000, avgSpeed: 5 } as SavedSession;

  it('prefers moving time and falls back to elapsed', () => {
    expect(sessionMovingSeconds({ ...base, movingTime: 3600 })).toBe(3600);
    expect(sessionMovingSeconds({ ...base, movingTime: 0 })).toBe(4000);
  });

  it('prefers recorded distance, else speed times moving time, else 0', () => {
    expect(sessionDistanceMeters({ ...base, totalDistance: 12345 })).toBe(12345);
    expect(sessionDistanceMeters({ ...base, movingTime: 3600 })).toBe(18000);
    expect(sessionDistanceMeters({ ...base, avgSpeed: 0 })).toBe(0);
  });
});
