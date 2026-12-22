import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CalendarService } from './calendar.service';

describe('CalendarService', () => {
  let service: CalendarService;
  let http: HttpTestingController;
  const scheduleUrl = 'http://localhost:8080/api/schedule';

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(CalendarService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('only asks for club sessions when requested', () => {
    service.getMySchedule('2026-12-01', '2026-12-07').subscribe();
    const plain = http.expectOne((r) => r.url === scheduleUrl);
    expect(plain.request.params.keys().sort()).toEqual(['end', 'start']);
    plain.flush([]);

    service.getMySchedule('2026-12-01', '2026-12-07', true).subscribe();
    const withClub = http.expectOne((r) => r.url === scheduleUrl);
    expect(withClub.request.params.get('includeClubSessions')).toBe('true');
    withClub.flush([]);
  });

  it('falls back to an empty schedule when the request fails', async () => {
    const result = firstValueFrom(service.getMySchedule('a', 'b'));
    http.expectOne((r) => r.url === scheduleUrl).flush(null, { status: 500, statusText: 'x' });
    expect(await result).toEqual([]);
  });

  it('sends schedule mutations with the expected verbs and bodies', () => {
    service.scheduleWorkout('t1', '2026-12-10', 'easy').subscribe();
    const create = http.expectOne(scheduleUrl);
    expect(create.request.method).toBe('POST');
    expect(create.request.body).toEqual({
      trainingId: 't1',
      scheduledDate: '2026-12-10',
      notes: 'easy',
    });
    create.flush({});

    service.rescheduleWorkout('w1', '2026-12-12').subscribe();
    const move = http.expectOne(`${scheduleUrl}/w1/reschedule`);
    expect(move.request.method).toBe('PATCH');
    expect(move.request.body).toEqual({ scheduledDate: '2026-12-12' });
    move.flush({});

    service.markCompleted('w1').subscribe();
    expect(http.expectOne(`${scheduleUrl}/w1/complete`).request.method).toBe('POST');
    service.markSkipped('w1').subscribe();
    expect(http.expectOne(`${scheduleUrl}/w1/skip`).request.method).toBe('POST');
    service.deleteScheduledWorkout('w1').subscribe();
    expect(http.expectOne(`${scheduleUrl}/w1`).request.method).toBe('DELETE');
  });

  it('normalises calendar sessions from the wire format', async () => {
    const result = firstValueFrom(service.getSessionsForCalendar('a', 'b'));
    const req = http.expectOne((r) => r.url.endsWith('/api/sessions/calendar'));
    expect(req.request.params.get('start')).toBe('a');
    req.flush([
      {
        id: 's1',
        title: 'Ride',
        totalDurationSeconds: 3600,
        movingTimeSeconds: 3420,
        avgPower: 200,
        avgHR: 140,
        avgCadence: 88,
        sportType: 'CYCLING',
        completedAt: '2026-12-01T10:00:00',
        tss: null,
        scheduledWorkoutId: 'w1',
      },
    ]);

    const [session] = await result;
    expect(session.totalDuration).toBe(3600);
    expect(session.movingTime).toBe(3420);
    expect(session.avgSpeed).toBe(0);
    expect(session.blockSummaries).toEqual([]);
    expect(session.date).toBeInstanceOf(Date);
    expect(session.date.getTime()).toBe(new Date('2026-12-01T10:00:00').getTime());
    expect(session.tss).toBeUndefined();
    expect(session.scheduledWorkoutId).toBe('w1');
    expect(session.clubSessionId).toBeUndefined();
  });

  it('returns empty lists when calendar sessions or club sessions fail', async () => {
    const sessions = firstValueFrom(service.getSessionsForCalendar('a', 'b'));
    http
      .expectOne((r) => r.url.endsWith('/api/sessions/calendar'))
      .flush(null, { status: 503, statusText: 'x' });
    expect(await sessions).toEqual([]);

    const club = firstValueFrom(service.getClubSessionsForCalendar('a', 'b'));
    http
      .expectOne((r) => r.url === `${scheduleUrl}/club-sessions`)
      .flush(null, { status: 500, statusText: 'x' });
    expect(await club).toEqual([]);
  });

  it('links a session to a scheduled workout or club session', () => {
    service.linkSessionToSchedule('s1', 'w1').subscribe();
    http.expectOne('http://localhost:8080/api/sessions/s1/link/w1').flush(null);
    service.linkSessionToClubSession('s1', 'c1').subscribe();
    http.expectOne('http://localhost:8080/api/sessions/s1/link-club-session/c1').flush(null);
  });
});
