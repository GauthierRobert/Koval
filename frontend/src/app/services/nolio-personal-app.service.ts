import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';

/** The user's own Nolio API app, as the backend describes it (secrets are never returned). */
export interface NolioPersonalApp {
  configured: boolean;
  clientId: string | null;
  hasWebhookSecret: boolean;
  /** Relative to the API origin; null until an app is saved. */
  webhookPath: string | null;
  redirectUri: string;
  scopes: string;
  sharedAppAvailable: boolean;
}

/** A blank secret keeps the stored one. */
export interface SaveNolioPersonalAppRequest {
  clientId: string;
  clientSecret?: string;
  webhookSecret?: string;
}

/**
 * "Bring your own Nolio app": athletes with Nolio API access register their own partner app
 * so Koval talks to Nolio on their behalf without the shared app. Saving or removing an app
 * may end the current Nolio connection, so the user is refreshed afterwards.
 */
@Injectable({ providedIn: 'root' })
export class NolioPersonalAppService {
  private readonly url = `${environment.apiUrl}/api/integration/nolio/personal-app`;

  private http = inject(HttpClient);
  private authService = inject(AuthService);

  private appSubject = new BehaviorSubject<NolioPersonalApp | null>(null);
  app$ = this.appSubject.asObservable();

  load(): Observable<NolioPersonalApp> {
    return this.http.get<NolioPersonalApp>(this.url).pipe(tap((app) => this.appSubject.next(app)));
  }

  save(request: SaveNolioPersonalAppRequest): Observable<NolioPersonalApp> {
    return this.http.put<NolioPersonalApp>(this.url, request).pipe(tap((app) => this.update(app)));
  }

  remove(): Observable<NolioPersonalApp> {
    return this.http.delete<NolioPersonalApp>(this.url).pipe(tap((app) => this.update(app)));
  }

  /** Absolute webhook URL to paste in the Nolio portal. */
  webhookUrl(app: NolioPersonalApp): string | null {
    return app.webhookPath ? `${environment.apiUrl}${app.webhookPath}` : null;
  }

  private update(app: NolioPersonalApp): void {
    this.appSubject.next(app);
    this.authService.refreshUser();
  }
}
