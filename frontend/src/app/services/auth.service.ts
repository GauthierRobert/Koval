import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { SILENT_ERRORS } from '../interceptors/error.interceptor';
import { BehaviorSubject, Observable } from 'rxjs';
import { map, tap } from 'rxjs/operators';
import { Router } from '@angular/router';
import { environment } from '../../environments/environment';
import { NotificationService } from './notification.service';
import { User } from '../models/user.model';

// Re-export User for backwards compatibility
export type { User } from '../models/user.model';

export type LoginProvider = 'strava' | 'google' | 'polar' | 'garmin' | 'nolio';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private apiUrl = `${environment.apiUrl}/api/auth`;
  private userSubject = new BehaviorSubject<User | null>(null);
  user$ = this.userSubject.asObservable();
  isCoach$ = this.user$.pipe(map((u) => u?.role === 'COACH'));

  private readonly UI_MODE_KEY = 'uiMode';
  private uiModeSubject = new BehaviorSubject<'athlete' | 'coach'>(
    (localStorage.getItem('uiMode') as 'athlete' | 'coach') ?? 'coach',
  );
  uiMode$ = this.uiModeSubject.asObservable();

  private showSettingsSubject = new BehaviorSubject<boolean>(false);
  showSettings$ = this.showSettingsSubject.asObservable();

  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly notificationService = inject(NotificationService);

  constructor() {
    this.loadUserFromToken();
  }

  private loadUserFromToken() {
    const token = localStorage.getItem('token');
    if (token) {
      this.http
        .get<User>(`${this.apiUrl}/me`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        .subscribe({
          next: (user) => {
            this.userSubject.next(user);
          },
          error: (err) => {
            // Only clear the session for genuine auth failures.
            // Transient errors (backend redeploy, 502/503, network blip) must
            // not log the user out — the auth interceptor already handles 401.
            if (err?.status === 401 || err?.status === 403) {
              localStorage.removeItem('token');
              this.router.navigate(['/login']);
            }
          },
        });
    }
  }

  setUiMode(mode: 'athlete' | 'coach'): void {
    localStorage.setItem(this.UI_MODE_KEY, mode);
    this.uiModeSubject.next(mode);
  }

  // --- Strava OAuth ---

  /**
   * Provider sign-in URL for the login page. Errors are silent (the page shows its own message),
   * so the URLs can be prefetched in the background without toasting when the backend is cold.
   */
  getLoginUrl(provider: LoginProvider): Observable<string> {
    return this.http
      .get<{ authUrl: string }>(`${this.apiUrl}/${provider}`, {
        context: new HttpContext().set(SILENT_ERRORS, true),
      })
      .pipe(map((res) => res.authUrl));
  }

  getStravaAuthUrl(): Observable<{ authUrl: string }> {
    return this.http.get<{ authUrl: string }>(`${this.apiUrl}/strava`);
  }

  handleStravaCallback(code: string): Observable<{ token: string; user: User }> {
    return this.http
      .get<{
        token: string;
        user: User;
      }>(`${this.apiUrl}/strava/callback?code=${encodeURIComponent(code)}`)
      .pipe(
        tap((response) => {
          localStorage.setItem('token', response.token);
          this.userSubject.next(response.user);
          this.setUiMode(response.user.role === 'COACH' ? 'coach' : 'athlete');
        }),
      );
  }

  // --- Google OAuth ---

  getGoogleAuthUrl(): Observable<{ authUrl: string }> {
    return this.http.get<{ authUrl: string }>(`${this.apiUrl}/google`);
  }

  handleGoogleCallback(code: string): Observable<{ token: string; user: User }> {
    return this.http
      .get<{
        token: string;
        user: User;
      }>(`${this.apiUrl}/google/callback?code=${encodeURIComponent(code)}`)
      .pipe(
        tap((response) => {
          localStorage.setItem('token', response.token);
          this.userSubject.next(response.user);
          this.setUiMode(response.user.role === 'COACH' ? 'coach' : 'athlete');
        }),
      );
  }

  // --- Nolio OAuth (sign-in; linking lives in NolioSyncService) ---

  handleNolioCallback(code: string): Observable<{ token: string; user: User }> {
    return this.http
      .get<{
        token: string;
        user: User;
      }>(`${this.apiUrl}/nolio/callback?code=${encodeURIComponent(code)}`)
      .pipe(
        tap((response) => {
          localStorage.setItem('token', response.token);
          this.userSubject.next(response.user);
          this.setUiMode(response.user.role === 'COACH' ? 'coach' : 'athlete');
        }),
      );
  }

  // --- Polar OAuth ---

  getPolarAuthUrl(): Observable<{ authUrl: string }> {
    return this.http.get<{ authUrl: string }>(`${this.apiUrl}/polar`);
  }

  handlePolarCallback(code: string): Observable<{ token: string; user: User }> {
    return this.http
      .get<{
        token: string;
        user: User;
      }>(`${this.apiUrl}/polar/callback?code=${encodeURIComponent(code)}`)
      .pipe(
        tap((response) => {
          localStorage.setItem('token', response.token);
          this.userSubject.next(response.user);
          this.setUiMode(response.user.role === 'COACH' ? 'coach' : 'athlete');
        }),
      );
  }

  // --- Garmin OAuth (sign-in; linking lives in GarminSyncService) ---

  /** `state` is required: Garmin's PKCE verifier is derived from it on the backend. */
  handleGarminCallback(code: string, state: string): Observable<{ token: string; user: User }> {
    const params = new HttpParams().set('code', code).set('state', state);
    return this.http
      .get<{ token: string; user: User }>(`${this.apiUrl}/garmin/callback`, { params })
      .pipe(
        tap((response) => {
          localStorage.setItem('token', response.token);
          this.userSubject.next(response.user);
          this.setUiMode(response.user.role === 'COACH' ? 'coach' : 'athlete');
        }),
      );
  }

  // --- Suunto OAuth ---

  getSuuntoAuthUrl(): Observable<{ authUrl: string }> {
    return this.http.get<{ authUrl: string }>(`${this.apiUrl}/suunto`);
  }

  handleSuuntoCallback(code: string): Observable<{ token: string; user: User }> {
    return this.http
      .get<{
        token: string;
        user: User;
      }>(`${this.apiUrl}/suunto/callback?code=${encodeURIComponent(code)}`)
      .pipe(
        tap((response) => {
          localStorage.setItem('token', response.token);
          this.userSubject.next(response.user);
          this.setUiMode(response.user.role === 'COACH' ? 'coach' : 'athlete');
        }),
      );
  }

  // --- MCP / OAuth 2.1 consent ---

  /** Human-readable name of the AI client requesting access, for the consent screen. */
  getOAuthClientInfo(clientId: string): Observable<{ clientName: string }> {
    return this.http.get<{ clientName: string }>(
      `${environment.apiUrl}/oauth/client-info?client_id=${encodeURIComponent(clientId)}`,
    );
  }

  /**
   * Approves an MCP OAuth consent. The JWT travels in the Authorization header (added by the
   * auth interceptor), never in the URL. Returns the client redirect URL carrying the auth code.
   */
  approveOAuthConsent(params: Record<string, string>): Observable<{ redirectUrl: string }> {
    return this.http.post<{ redirectUrl: string }>(
      `${environment.apiUrl}/oauth/authorize/consent`,
      params,
    );
  }

  // --- DEV ONLY — login with arbitrary userId ---

  devLogin(
    userId: string,
    displayName?: string,
    role?: 'ATHLETE' | 'COACH',
  ): Observable<{ token: string; user: User }> {
    return this.http
      .post<{ token: string; user: User }>(`${this.apiUrl}/dev/login`, {
        userId,
        displayName,
        role,
      })
      .pipe(
        tap((response) => {
          localStorage.setItem('token', response.token);
          this.userSubject.next(response.user);
          this.setUiMode(response.user.role === 'COACH' ? 'coach' : 'athlete');
        }),
      );
  }

  // --- Session management ---

  async logout() {
    this.notificationService.unregisterToken();
    localStorage.removeItem('token');
    localStorage.removeItem(this.UI_MODE_KEY);

    // Clear service worker caches to prevent stale data from previous user
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('ngsw:')).map((k) => caches.delete(k)));
    }

    window.location.href = '/login';
  }

  get currentUser(): User | null {
    return this.userSubject.value;
  }

  isAuthenticated(): boolean {
    return !!this.userSubject.value;
  }

  isCoach(): boolean {
    return this.userSubject.value?.role === 'COACH';
  }

  toggleSettings(show?: boolean): void {
    if (show !== undefined) {
      this.showSettingsSubject.next(show);
    } else {
      this.showSettingsSubject.next(!this.showSettingsSubject.value);
    }
  }

  updateUser(user: User): void {
    this.userSubject.next(user);
  }

  setCustomZoneReference(zoneSystemId: string, value: number): Observable<void> {
    return this.http.patch<void>(`${this.apiUrl}/me/zone-reference`, { zoneSystemId, value });
  }

  unlinkStrava(): Observable<User> {
    return this.http
      .delete<User>(`${environment.apiUrl}/api/integration/strava`)
      .pipe(tap((user) => this.userSubject.next(user)));
  }

  unlinkGoogle(): Observable<User> {
    return this.http
      .delete<User>(`${this.apiUrl}/link/google`)
      .pipe(tap((user) => this.userSubject.next(user)));
  }

  linkStravaWithCode(code: string): Observable<User> {
    return this.http
      .post<User>(`${this.apiUrl}/link/strava/callback?code=${encodeURIComponent(code)}`, {})
      .pipe(tap((user) => this.userSubject.next(user)));
  }

  linkGoogleWithCode(code: string, redirectUri?: string): Observable<User> {
    let url = `${this.apiUrl}/link/google/callback?code=${encodeURIComponent(code)}`;
    if (redirectUri) url += `&redirectUri=${encodeURIComponent(redirectUri)}`;
    return this.http.post<User>(url, {}).pipe(tap((user) => this.userSubject.next(user)));
  }

  unlinkZwift(): Observable<User> {
    return this.http
      .delete<User>(`${environment.apiUrl}/api/integration/zwift`)
      .pipe(tap((user) => this.userSubject.next(user)));
  }

  updateSettings(settings: Partial<User>): Observable<User> {
    const token = localStorage.getItem('token');
    return this.http
      .put<User>(`${this.apiUrl}/settings`, settings, {
        headers: { Authorization: `Bearer ${token}` },
      })
      .pipe(tap((user) => this.userSubject.next(user)));
  }

  /** Switches between the athlete and the coach version of the app; no data is removed. */
  changeRole(role: 'ATHLETE' | 'COACH'): Observable<User> {
    return this.http
      .post<User>(`${this.apiUrl}/role`, { role })
      .pipe(tap((user) => this.userSubject.next(user)));
  }

  refreshUser(): void {
    const token = localStorage.getItem('token');
    if (token) {
      this.http
        .get<User>(`${this.apiUrl}/me`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        .subscribe({
          next: (user) => this.userSubject.next(user),
        });
    }
  }

  completeOnboarding(data: {
    role: 'ATHLETE' | 'COACH';
    ftp?: number;
    weightKg?: number;
    criticalSwimSpeed?: number;
    functionalThresholdPace?: number;
    cguAccepted?: boolean;
  }): Observable<{ token: string; user: User }> {
    return this.http.post<{ token: string; user: User }>(`${this.apiUrl}/onboarding`, data).pipe(
      tap((response) => {
        localStorage.setItem('token', response.token);
        this.userSubject.next(response.user);
        this.setUiMode(response.user.role === 'COACH' ? 'coach' : 'athlete');
      }),
    );
  }

  acceptCgu(): Observable<User> {
    return this.http
      .post<User>(`${this.apiUrl}/cgu/accept`, {})
      .pipe(tap((user) => this.userSubject.next(user)));
  }
}
