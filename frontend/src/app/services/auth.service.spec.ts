import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from './auth.service';
import { ModalStackService } from '../components/shared/modal-shell/modal-stack.service';
import { NotificationService } from './notification.service';
import { SILENT_ERRORS } from '../interceptors/error.interceptor';
import { User } from '../models/user.model';

const COACH = { id: 'c1', role: 'COACH' } as unknown as User;
const ATHLETE = { id: 'a1', role: 'ATHLETE' } as unknown as User;

describe('AuthService', () => {
  let service: AuthService;
  let http: HttpTestingController;
  const navigate = vi.fn();
  const notifications = {
    requestPermissionAndRegisterToken: vi.fn(),
    unregisterToken: vi.fn(),
  };
  const base = 'http://localhost:8080/api/auth';

  function create() {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigate } },
        { provide: ModalStackService, useValue: { whenSettled: () => Promise.resolve() } },
        { provide: NotificationService, useValue: notifications },
      ],
    });
    service = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  }

  beforeEach(() => {
    localStorage.clear();
    navigate.mockReset();
    notifications.requestPermissionAndRegisterToken.mockReset();
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  describe('restoring the session from a stored token', () => {
    it('makes no request without a token', async () => {
      create();
      http.expectNone(`${base}/me`);
      expect(await firstValueFrom(service.user$)).toBeNull();
      expect(service.isAuthenticated()).toBe(false);
    });

    it('says the account could not be loaded when the server is down, then retries', async () => {
      localStorage.setItem('token', 'jwt1');
      create();
      http.expectOne(`${base}/me`).flush(null, { status: 503, statusText: 'Down' });
      expect(await firstValueFrom(service.userFailed$)).toBe(true);
      expect(localStorage.getItem('token')).toBe('jwt1');

      service.retryUser();
      expect(await firstValueFrom(service.userFailed$)).toBe(false);
      http.expectOne(`${base}/me`).flush(null, { status: 0, statusText: 'Offline' });
      expect(await firstValueFrom(service.userFailed$)).toBe(true);

      service.retryUser();
      http.expectOne(`${base}/me`).flush(ATHLETE);
      expect(await firstValueFrom(service.userFailed$)).toBe(false);
      expect(await firstValueFrom(service.user$)).toEqual(ATHLETE);
    });

    it('sends a refused session to the login page, not to a retry', async () => {
      localStorage.setItem('token', 'old');
      create();
      http.expectOne(`${base}/me`).flush(null, { status: 401, statusText: 'Unauthorized' });
      expect(await firstValueFrom(service.userFailed$)).toBe(false);
      expect(navigate).toHaveBeenCalledWith(['/login']);
    });

    it('loads /me with the token and publishes the user', async () => {
      localStorage.setItem('token', 'jwt1');
      create();

      const req = http.expectOne(`${base}/me`);
      expect(req.request.headers.get('Authorization')).toBe('Bearer jwt1');
      req.flush(COACH);

      expect(await firstValueFrom(service.user$)).toEqual(COACH);
      expect(await firstValueFrom(service.isCoach$)).toBe(true);
      expect(service.isCoach()).toBe(true);
    });

    it.each([401, 403])('logs out on %i', (status) => {
      localStorage.setItem('token', 'bad');
      create();
      http.expectOne(`${base}/me`).flush(null, { status, statusText: 'x' });

      expect(localStorage.getItem('token')).toBeNull();
      expect(navigate).toHaveBeenCalledWith(['/login']);
    });

    it.each([0, 502, 503])('keeps the token on transient failure %i', (status) => {
      localStorage.setItem('token', 'ok');
      create();
      http.expectOne(`${base}/me`).flush(null, { status, statusText: 'x' });

      expect(localStorage.getItem('token')).toBe('ok');
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  describe('with a fresh service', () => {
    beforeEach(() => create());

    it('stores the token, user and ui mode after an OAuth callback', async () => {
      const done = firstValueFrom(service.handleGoogleCallback('a b&c+d'));
      const req = http.expectOne(`${base}/google/callback?code=a%20b%26c%2Bd`);
      req.flush({ token: 'jwt-g', user: ATHLETE });
      await done;

      expect(localStorage.getItem('token')).toBe('jwt-g');
      expect(localStorage.getItem('uiMode')).toBe('athlete');
      expect(await firstValueFrom(service.uiMode$)).toBe('athlete');
      expect(service.currentUser).toEqual(ATHLETE);
    });

    it('switches to coach ui mode when a coach signs in through Strava', async () => {
      const done = firstValueFrom(service.handleStravaCallback('code1'));
      http.expectOne(`${base}/strava/callback?code=code1`).flush({ token: 't', user: COACH });
      await done;
      expect(await firstValueFrom(service.uiMode$)).toBe('coach');
    });

    it('does not touch the session when the callback fails', async () => {
      const done = firstValueFrom(service.handlePolarCallback('x'));
      http.expectOne(`${base}/polar/callback?code=x`).flush(null, { status: 400, statusText: 'x' });
      await expect(done).rejects.toMatchObject({ status: 400 });
      expect(localStorage.getItem('token')).toBeNull();
      expect(service.currentUser).toBeNull();
    });

    it('fetches provider login urls silently (no error toast)', async () => {
      const url = firstValueFrom(service.getLoginUrl('nolio'));
      const req = http.expectOne(`${base}/nolio`);
      expect(req.request.context.get(SILENT_ERRORS)).toBe(true);
      req.flush({ authUrl: 'https://nolio/auth' });
      expect(await url).toBe('https://nolio/auth');
    });

    it('appends the redirect uri only when given when linking Google', () => {
      service.linkGoogleWithCode('c').subscribe();
      http.expectOne(`${base}/link/google/callback?code=c`).flush(ATHLETE);

      service.linkGoogleWithCode('c', 'https://app/x?y=1').subscribe();
      http
        .expectOne(`${base}/link/google/callback?code=c&redirectUri=https%3A%2F%2Fapp%2Fx%3Fy%3D1`)
        .flush(ATHLETE);
    });

    it('publishes the user returned by settings / unlink endpoints', async () => {
      localStorage.setItem('token', 'jwt');
      service.updateSettings({ ftp: 300 } as Partial<User>).subscribe();
      const put = http.expectOne(`${base}/settings`);
      expect(put.request.method).toBe('PUT');
      expect(put.request.body).toEqual({ ftp: 300 });
      expect(put.request.headers.get('Authorization')).toBe('Bearer jwt');
      put.flush({ ...ATHLETE, ftp: 300 });
      expect((await firstValueFrom(service.user$))?.ftp).toBe(300);

      service.unlinkStrava().subscribe();
      const del = http.expectOne('http://localhost:8080/api/integration/strava');
      expect(del.request.method).toBe('DELETE');
      del.flush(COACH);
      expect(service.isCoach()).toBe(true);
    });

    it('completes onboarding by storing the new token and user', async () => {
      const done = firstValueFrom(service.completeOnboarding({ role: 'COACH', cguAccepted: true }));
      const req = http.expectOne(`${base}/onboarding`);
      expect(req.request.body).toEqual({ role: 'COACH', cguAccepted: true });
      req.flush({ token: 'new', user: COACH });
      await done;
      expect(localStorage.getItem('token')).toBe('new');
      expect(service.currentUser).toEqual(COACH);
    });

    it('refreshUser is a no-op without a token and reloads /me with one', async () => {
      service.refreshUser();
      http.expectNone(`${base}/me`);

      localStorage.setItem('token', 'jwt');
      service.refreshUser();
      http.expectOne(`${base}/me`).flush(ATHLETE);
      expect(service.currentUser).toEqual(ATHLETE);
    });

    it('encodes the client id for the MCP consent screen', () => {
      service.getOAuthClientInfo('id with space').subscribe();
      http
        .expectOne('http://localhost:8080/oauth/client-info?client_id=id%20with%20space')
        .flush({ clientName: 'Claude' });
    });

    it('toggles settings visibility or forces it', async () => {
      service.toggleSettings();
      expect(await firstValueFrom(service.showSettings$)).toBe(true);
      service.toggleSettings();
      expect(await firstValueFrom(service.showSettings$)).toBe(false);
      service.toggleSettings(true);
      service.toggleSettings(true);
      expect(await firstValueFrom(service.showSettings$)).toBe(true);
    });
  });

  it('restores the persisted ui mode, defaulting to coach', async () => {
    create();
    expect(await firstValueFrom(service.uiMode$)).toBe('coach');

    TestBed.resetTestingModule();
    localStorage.setItem('uiMode', 'athlete');
    create();
    expect(await firstValueFrom(service.uiMode$)).toBe('athlete');
  });
});
