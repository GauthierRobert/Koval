import { inject, Injectable, NgZone } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { AuthService, User } from './auth.service';

export interface GarminAuthUrlResponse {
  authUrl: string;
}

/** Garmin Connect linking (OAuth 2.0 PKCE) and workout auto-push. Activities arrive by webhook. */
@Injectable({ providedIn: 'root' })
export class GarminSyncService {
  private readonly garminUrl = `${environment.apiUrl}/api/integration/garmin`;

  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private ngZone = inject(NgZone);

  getAuthUrl(): Observable<GarminAuthUrlResponse> {
    return this.http.get<GarminAuthUrlResponse>(`${this.garminUrl}/auth`);
  }

  completeOAuth(code: string, state: string): Observable<User> {
    const params = new URLSearchParams({ code, state });
    return this.http
      .post<User>(`${this.garminUrl}/callback?${params.toString()}`, {})
      .pipe(tap((user) => this.updateUser(user)));
  }

  disconnect(): Observable<User> {
    return this.http.delete<User>(this.garminUrl).pipe(tap((user) => this.updateUser(user)));
  }

  setAutoPush(enabled: boolean): Observable<User> {
    return this.http
      .put<User>(`${this.garminUrl}/auto-push`, { enabled })
      .pipe(tap((user) => this.updateUser(user)));
  }

  private updateUser(user: User): void {
    this.ngZone.run(() => this.authService.updateUser(user));
  }
}
