import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom, take } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ErrorToastService } from '../services/error-toast.service';
import { authInterceptor } from './auth.interceptor';

describe('authInterceptor', () => {
  const navigate = vi.fn();
  const routerAsked = vi.fn();
  let http: HttpClient;
  let backend: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    navigate.mockReset();
    routerAsked.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        {
          provide: Router,
          useFactory: () => {
            routerAsked();
            return { navigate, currentNavigation: () => null, url: '/goals?tab=past' };
          },
        },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    backend.verify();
    localStorage.clear();
  });

  it('adds the stored token as a Bearer Authorization header', () => {
    localStorage.setItem('token', 'abc.def');
    http.get('/api/x').subscribe();

    const req = backend.expectOne('/api/x');
    expect(req.request.headers.get('Authorization')).toBe('Bearer abc.def');
    req.flush({});
  });

  it('does not ask for the Router on a request that succeeds', () => {
    // Requests may start while the Router is still being built (translations loaded by the
    // title strategy): injecting it then is a circular dependency.
    localStorage.setItem('token', 'abc.def');
    http.get('/api/x').subscribe();

    backend.expectOne('/api/x').flush({});
    expect(routerAsked).not.toHaveBeenCalled();
  });

  it('sends the request untouched when no token is stored', () => {
    http.get('/api/x').subscribe();

    const req = backend.expectOne('/api/x');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
  });

  it('clears the token and goes to /login on a 401, still propagating the error', async () => {
    localStorage.setItem('token', 'expired');
    const result = firstValueFrom(http.get('/api/x'));

    backend.expectOne('/api/x').flush(null, { status: 401, statusText: 'Unauthorized' });

    await expect(result).rejects.toMatchObject({ status: 401 });
    expect(localStorage.getItem('token')).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('says it once and remembers the page to come back to', async () => {
    localStorage.setItem('token', 'expired');
    const first = firstValueFrom(http.get('/api/a'));
    const second = firstValueFrom(http.get('/api/b'));
    for (const url of ['/api/a', '/api/b']) {
      backend.expectOne(url).flush(null, { status: 401, statusText: 'Unauthorized' });
    }
    await expect(first).rejects.toMatchObject({ status: 401 });
    await expect(second).rejects.toMatchObject({ status: 401 });

    expect(localStorage.getItem('post_login_redirect')).toBe('/goals?tab=past');
    const toasts = await firstValueFrom(TestBed.inject(ErrorToastService).toasts$.pipe(take(1)));
    expect(toasts).toHaveLength(1);
  });

  it('keeps the session on other errors (e.g. 403, 503)', async () => {
    localStorage.setItem('token', 'valid');
    const forbidden = firstValueFrom(http.get('/api/a'));
    backend.expectOne('/api/a').flush(null, { status: 403, statusText: 'Forbidden' });
    await expect(forbidden).rejects.toMatchObject({ status: 403 });

    const unavailable = firstValueFrom(http.get('/api/b'));
    backend.expectOne('/api/b').flush(null, { status: 503, statusText: 'Unavailable' });
    await expect(unavailable).rejects.toMatchObject({ status: 503 });

    expect(localStorage.getItem('token')).toBe('valid');
    expect(navigate).not.toHaveBeenCalled();
  });
});
