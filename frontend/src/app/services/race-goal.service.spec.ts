import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { BehaviorSubject, firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { goalDate, RaceGoal, RaceGoalService } from './race-goal.service';
import { AuthService } from './auth.service';
import { Race } from './race.service';
import { User } from '../models/user.model';

const goal = (id: string, date?: string): RaceGoal =>
  ({
    id,
    athleteId: 'a1',
    title: id,
    sport: 'RUNNING',
    priority: 'A',
    race: date ? ({ scheduledDate: date } as Race) : undefined,
  }) as RaceGoal;

describe('RaceGoalService', () => {
  let service: RaceGoalService;
  let http: HttpTestingController;
  let user$: BehaviorSubject<User | null>;
  const goalsUrl = 'http://localhost:8080/api/goals';

  beforeEach(() => {
    user$ = new BehaviorSubject<User | null>(null);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { user$ } },
      ],
    });
    service = TestBed.inject(RaceGoalService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function seed(goals: RaceGoal[]) {
    service.loadGoals();
    http.expectOne(goalsUrl).flush(goals);
  }

  it('does not load goals until a user is signed in, then loads them', async () => {
    http.expectNone(goalsUrl);
    expect(await firstValueFrom(service.loading$)).toBe(true);

    user$.next({ id: 'u1' } as User);
    http.expectOne(goalsUrl).flush([goal('g1', '2099-05-01')]);

    expect(await firstValueFrom(service.goals$)).toHaveLength(1);
    expect(await firstValueFrom(service.loading$)).toBe(false);
  });

  it('clears loading when the load fails', async () => {
    service.loadGoals();
    http.expectOne(goalsUrl).flush(null, { status: 500, statusText: 'x' });
    expect(await firstValueFrom(service.loading$)).toBe(false);
    expect(await firstValueFrom(service.goals$)).toEqual([]);
  });

  it('says the goals are unknown after a failed load, until one succeeds', async () => {
    service.loadGoals();
    http.expectOne(goalsUrl).flush(null, { status: 503, statusText: 'x' });
    expect(await firstValueFrom(service.goalsFailed$)).toBe(true);

    seed([goal('a', '2099-01-01')]);
    expect(await firstValueFrom(service.goalsFailed$)).toBe(false);
  });

  it('keeps the loaded goals when a refresh fails', async () => {
    seed([goal('a', '2099-01-01')]);
    service.loadGoals();
    http.expectOne(goalsUrl).flush(null, { status: 503, statusText: 'x' });
    expect(await firstValueFrom(service.goalsFailed$)).toBe(false);
    expect(await firstValueFrom(service.goals$)).toHaveLength(1);
  });

  it('nextGoal$ picks the soonest future goal, ignoring past and undated ones', async () => {
    seed([
      goal('later', '2099-09-01'),
      goal('past', '2000-01-01'),
      goal('undated'),
      goal('sooner', '2099-03-01'),
    ]);
    expect((await firstValueFrom(service.nextGoal$))?.id).toBe('sooner');
  });

  it('nextGoal$ is null when there is no upcoming goal', async () => {
    seed([goal('past', '2000-01-01')]);
    expect(await firstValueFrom(service.nextGoal$)).toBeNull();
  });

  it('createGoal inserts the created goal in date order and emits it', async () => {
    seed([goal('a', '2099-01-01'), goal('c', '2099-12-01')]);

    const created = firstValueFrom(service.createGoal({ title: 'b' }));
    const req = http.expectOne(goalsUrl);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ title: 'b' });
    req.flush(goal('b', '2099-06-01'));

    expect((await created).id).toBe('b');
    expect((await firstValueFrom(service.goals$)).map((g) => g.id)).toEqual(['a', 'b', 'c']);
  });

  it('createGoal propagates errors without touching the list', async () => {
    seed([goal('a', '2099-01-01')]);
    const created = firstValueFrom(service.createGoal({ title: 'x' }));
    http.expectOne(goalsUrl).flush(null, { status: 400, statusText: 'x' });
    await expect(created).rejects.toMatchObject({ status: 400 });
    expect((await firstValueFrom(service.goals$)).map((g) => g.id)).toEqual(['a']);
  });

  it('updateGoal replaces the goal and re-sorts by date', async () => {
    seed([goal('a', '2099-01-01'), goal('b', '2099-06-01')]);
    const updated = firstValueFrom(service.updateGoal('a', { title: 'moved' }));
    const req = http.expectOne(`${goalsUrl}/a`);
    expect(req.request.method).toBe('PUT');
    req.flush(goal('a', '2099-12-01'));
    await updated;
    expect((await firstValueFrom(service.goals$)).map((g) => g.id)).toEqual(['b', 'a']);
  });

  it('deleteGoal removes the goal only after the server confirms', async () => {
    seed([goal('a', '2099-01-01'), goal('b', '2099-06-01')]);
    service.deleteGoal('a').subscribe();
    expect(await firstValueFrom(service.goals$)).toHaveLength(2);
    http.expectOne(`${goalsUrl}/a`).flush(null);
    expect((await firstValueFrom(service.goals$)).map((g) => g.id)).toEqual(['b']);
  });

  it('linkToRace swaps in the server goal', async () => {
    seed([goal('a', '2099-01-01')]);
    const linked = firstValueFrom(service.linkToRace('a', 'r9'));
    http
      .expectOne(`${goalsUrl}/a/link-race/r9`)
      .flush({ ...goal('a', '2099-02-02'), raceId: 'r9' });
    expect((await linked).raceId).toBe('r9');
    expect(goalDate((await firstValueFrom(service.goals$))[0])).toBe('2099-02-02');
  });

  it('maps priorities to colors with a grey fallback', () => {
    expect(service.getPriorityColor('A')).toBe('#F59E0B');
    expect(service.getPriorityColor('Z')).toBe('#9CA3AF');
  });
});
