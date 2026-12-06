import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot } from '@angular/router';
import { BehaviorSubject, firstValueFrom, isObservable, Observable } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { coachGuard } from './coach.guard';
import { AuthService } from '../services/auth.service';
import { User } from '../models/user.model';

describe('coachGuard', () => {
  const navigate = vi.fn();
  let user$: BehaviorSubject<User | null>;

  const authStub = {
    get user$() {
      return user$.asObservable();
    },
    get currentUser() {
      return user$.value;
    },
    isCoach: () => user$.value?.role === 'COACH',
  };

  const asUser = (role: 'COACH' | 'ATHLETE') => ({ id: 'u1', role }) as unknown as User;

  function run() {
    return TestBed.runInInjectionContext(() =>
      coachGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );
  }

  beforeEach(() => {
    navigate.mockReset();
    user$ = new BehaviorSubject<User | null>(null);
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { navigate } },
        { provide: AuthService, useValue: authStub },
      ],
    });
  });

  afterEach(() => vi.useRealTimers());

  it('allows a coach synchronously when the user is already loaded', () => {
    user$.next(asUser('COACH'));

    expect(run()).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('sends an already-loaded athlete to the dashboard', () => {
    user$.next(asUser('ATHLETE'));

    expect(run()).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/dashboard']);
  });

  it('waits for the user to load, then allows a coach', async () => {
    const result = run();
    expect(isObservable(result)).toBe(true);

    const decision = firstValueFrom(result as Observable<boolean>);
    user$.next(asUser('COACH'));

    await expect(decision).resolves.toBe(true);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('waits for the user to load, then redirects an athlete', async () => {
    const decision = firstValueFrom(run() as Observable<boolean>);
    user$.next(asUser('ATHLETE'));

    await expect(decision).resolves.toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/dashboard']);
  });

  it('gives up after 5 s without a user and redirects to the dashboard', async () => {
    vi.useFakeTimers();
    const decision = firstValueFrom(run() as Observable<boolean>);

    await vi.advanceTimersByTimeAsync(5000);

    await expect(decision).resolves.toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/dashboard']);
  });
});
