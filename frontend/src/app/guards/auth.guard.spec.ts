import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { authGuard } from './auth.guard';

describe('authGuard', () => {
  const navigate = vi.fn();

  function run(url: string) {
    return TestBed.runInInjectionContext(() =>
      authGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
    );
  }

  beforeEach(() => {
    localStorage.clear();
    navigate.mockReset();
    TestBed.configureTestingModule({
      providers: [{ provide: Router, useValue: { navigate } }],
    });
  });

  afterEach(() => localStorage.clear());

  it('lets a request through when a token is stored, without redirecting', () => {
    localStorage.setItem('token', 'jwt');

    expect(run('/calendar')).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
    expect(localStorage.getItem('post_login_redirect')).toBeNull();
  });

  it('redirects to /login and remembers the requested url when there is no token', () => {
    expect(run('/plans/42?tab=weeks')).toBe(false);

    expect(navigate).toHaveBeenCalledWith(['/login']);
    expect(localStorage.getItem('post_login_redirect')).toBe('/plans/42?tab=weeks');
  });

  it('does not store /login itself as the post-login redirect', () => {
    localStorage.setItem('post_login_redirect', '/history');

    expect(run('/login')).toBe(false);

    expect(localStorage.getItem('post_login_redirect')).toBe('/history');
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });
});
