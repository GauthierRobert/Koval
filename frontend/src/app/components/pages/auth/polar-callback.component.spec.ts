import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../services/auth.service';
import { PolarSyncService } from '../../../services/polar-sync.service';
import { issueOAuthState } from '../../../utils/oauth-state';
import { PolarCallbackComponent } from './polar-callback.component';

describe('PolarCallbackComponent', () => {
  const navigate = vi.fn();
  const handlePolarCallback = vi.fn();
  const completeOAuth = vi.fn();

  function land(params: Record<string, string>): void {
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { queryParams: of(params) } },
        { provide: Router, useValue: { navigate } },
        { provide: AuthService, useValue: { handlePolarCallback } },
        { provide: PolarSyncService, useValue: { completeOAuth } },
      ],
    });
    TestBed.runInInjectionContext(() => new PolarCallbackComponent()).ngOnInit();
  }

  beforeEach(() => {
    localStorage.clear();
    vi.resetAllMocks();
    handlePolarCallback.mockReturnValue(of({ user: { needsOnboarding: false } }));
    completeOAuth.mockReturnValue(of({}));
  });

  afterEach(() => localStorage.clear());

  it('signs in when the state is the nonce this browser issued', () => {
    const state = issueOAuthState('login');

    land({ code: 'c1', state });

    expect(handlePolarCallback).toHaveBeenCalledWith('c1');
    expect(navigate).toHaveBeenCalledWith(['/']);
  });

  it('refuses a sign-in this browser did not start (login CSRF)', () => {
    land({ code: 'attacker-code', state: 'login.0123456789abcdef' });

    expect(handlePolarCallback).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/login'], expect.anything());
  });

  it('no longer treats the bare legacy "login" state as a sign-in', () => {
    land({ code: 'attacker-code', state: 'login' });

    expect(handlePolarCallback).not.toHaveBeenCalled();
    // Falls through to linking, where the backend rejects any state it did not sign.
    expect(completeOAuth).toHaveBeenCalledWith('attacker-code', 'login');
  });

  it('completes an account link with the backend-signed state', () => {
    land({ code: 'c2', state: 'user-1.1765000000.sig' });

    expect(completeOAuth).toHaveBeenCalledWith('c2', 'user-1.1765000000.sig');
    expect(handlePolarCallback).not.toHaveBeenCalled();
  });
});
