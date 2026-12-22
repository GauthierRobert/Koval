import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ClubSessionService } from './club-session.service';

describe('ClubSessionService lists', () => {
  let service: ClubSessionService;
  let http: HttpTestingController;
  let ids: string[] = [];
  let failed = false;
  let loading = false;

  const answer = (club: string) =>
    http.expectOne((r) => r.url === `http://localhost:8080/api/clubs/${club}/sessions`);
  const fail = { status: 503, statusText: 'x' };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ClubSessionService);
    http = TestBed.inject(HttpTestingController);
    service.sessions$.subscribe((list) => (ids = list.map((s) => s.id)));
    service.sessionsFailed$.subscribe((value) => (failed = value));
    service.sessionsLoading$.subscribe((value) => (loading = value));
  });

  afterEach(() => http.verify());

  it('tells a week that failed from a week without sessions, and recovers', () => {
    service.loadSessionsForRange('c1', 'mon', 'sun');
    expect(loading).toBe(true);
    answer('c1').flush(null, fail);
    expect([ids, failed, loading]).toEqual([[], true, false]);

    service.loadSessions('c1');
    expect(failed).toBe(false);
    answer('c1').flush([{ id: 's1' }]);
    expect([ids, failed]).toEqual([['s1'], false]);
  });

  it('keeps the week on screen when its refresh fails, but not under another week', () => {
    service.loadSessionsForRange('c1', 'mon', 'sun');
    answer('c1').flush([{ id: 's1' }]);
    service.loadSessions('c1');
    answer('c1').flush(null, fail);
    expect([ids, failed]).toEqual([['s1'], false]);

    service.loadSessionsForRange('c1', 'next-mon', 'next-sun');
    answer('c1').flush(null, fail);
    expect([ids, failed]).toEqual([[], true]);
  });

  it('ignores the answer of a week left meanwhile', () => {
    service.loadSessionsForRange('c1', 'mon', 'sun');
    const slow = answer('c1');
    service.loadSessionsForRange('c2', 'mon', 'sun');
    answer('c2').flush([{ id: 's2' }]);
    slow.flush([{ id: 's1' }]);
    expect(ids).toEqual(['s2']);
  });
});
