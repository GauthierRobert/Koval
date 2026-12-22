import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CoachService } from './coach.service';

describe('CoachService', () => {
  let service: CoachService;
  let http: HttpTestingController;
  const base = 'http://localhost:8080/api/coach';

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(CoachService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('assigns a training to several athletes with the scheduledDate field', () => {
    service.assignTraining('t1', ['a1', 'a2'], '2026-12-10', 'go hard', 'club1', 'g1').subscribe();
    const req = http.expectOne(`${base}/assign`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      trainingId: 't1',
      athleteIds: ['a1', 'a2'],
      scheduledDate: '2026-12-10',
      notes: 'go hard',
      clubId: 'club1',
      groupId: 'g1',
    });
    req.flush([]);
  });

  it('lets a failed read through: an empty list would say "no athletes"', async () => {
    const cases: [() => Promise<unknown>, string][] = [
      [() => firstValueFrom(service.getAthletes()), `${base}/athletes`],
      [() => firstValueFrom(service.getAllGroups()), `${base}/athletes/groups`],
      [() => firstValueFrom(service.getInviteCodes()), `${base}/invite-codes`],
      [() => firstValueFrom(service.getAthletePlans('a1')), `${base}/athlete/a1/plans`],
    ];
    for (const [call, url] of cases) {
      const result = call();
      http.expectOne(url).flush(null, { status: 500, statusText: 'x' });
      await expect(result).rejects.toMatchObject({ status: 500 });
    }
  });

  it('shows no reminders when they cannot be read', async () => {
    const result = firstValueFrom(service.getSessionReminders());
    http.expectOne(`${base}/session-reminders`).flush(null, { status: 500, statusText: 'x' });
    expect(await result).toEqual([]);
  });

  it('passes date range and paging params to athlete endpoints', () => {
    service.getAthleteSchedule('a1', '2026-12-01', '2026-12-07').subscribe();
    const sched = http.expectOne((r) => r.url === `${base}/schedule/a1`);
    expect(sched.request.params.get('start')).toBe('2026-12-01');
    expect(sched.request.params.get('end')).toBe('2026-12-07');
    sched.flush([]);

    service.getAthleteSessions('a1').subscribe();
    const sessions = http.expectOne((r) => r.url === `${base}/athletes/a1/sessions`);
    expect(sessions.request.params.get('limit')).toBe('50');
    expect(sessions.request.params.get('page')).toBe('0');
    sessions.flush([]);

    service.getAthleteVolume('a1', 'f', 't').subscribe();
    const volume = http.expectOne((r) => r.url === `${base}/athletes/a1/volume`);
    expect(volume.request.params.get('groupBy')).toBe('week');
    volume.flush([]);
  });

  it('encodes group names when removing an athlete group', () => {
    service.removeAthleteGroup('a1', 'Tri / Elite').subscribe();
    const req = http.expectOne(`${base}/athletes/a1/groups/Tri%20%2F%20Elite`);
    expect(req.request.method).toBe('DELETE');
    req.flush({});
  });

  it('maps group payload field names for update and add', () => {
    service.updateAthleteGroups('a1', ['g1']).subscribe();
    const put = http.expectOne(`${base}/athletes/a1/groups`);
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({ groups: ['g1'] });
    put.flush({});

    service.addAthleteGroup('a1', 'Elite').subscribe();
    const post = http.expectOne(`${base}/athletes/a1/groups`);
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual({ group: 'Elite' });
    post.flush({});
  });

  it('creates, redeems and deactivates invite codes', async () => {
    service.generateInviteCode(['g1'], 10, 'KOVAL').subscribe();
    expect(http.expectOne(`${base}/invite-codes`).request.body).toEqual({
      groups: ['g1'],
      maxUses: 10,
      code: 'KOVAL',
    });

    const redeemed = firstValueFrom(service.redeemInviteCode('KOVAL'));
    const redeem = http.expectOne(`${base}/redeem-invite`);
    expect(redeem.request.body).toEqual({ code: 'KOVAL' });
    redeem.flush({ type: 'GROUP', message: 'ok' });
    expect(await redeemed).toEqual({ type: 'GROUP', message: 'ok' });

    service.deactivateInviteCode('c1').subscribe();
    expect(http.expectOne(`${base}/invite-codes/c1`).request.method).toBe('DELETE');
  });

  it('propagates errors on write endpoints instead of swallowing them', async () => {
    const result = firstValueFrom(service.redeemInviteCode('BAD'));
    http.expectOne(`${base}/redeem-invite`).flush(null, { status: 404, statusText: 'x' });
    await expect(result).rejects.toMatchObject({ status: 404 });
  });

  it('uploads the athlete import file as multipart form data', () => {
    const file = new File(['email\na@b.c'], 'athletes.csv', { type: 'text/csv' });
    service.importAthletes(file).subscribe();
    const req = http.expectOne(`${base}/athletes/import`);
    expect(req.request.body).toBeInstanceOf(FormData);
    expect((req.request.body as FormData).get('file')).toBeInstanceOf(File);
    req.flush({});
  });
});
