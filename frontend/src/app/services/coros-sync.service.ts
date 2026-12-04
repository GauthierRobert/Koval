import { inject, Injectable, NgZone } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { AuthService, User } from './auth.service';

export interface CorosAuthUrlResponse {
  authUrl: string;
}

export interface CorosSyncResult {
  totalFetched: number;
  newlyImported: number;
  skippedDuplicates: number;
  skippedErrors: number;
}

/** COROS linking and history import. New activities arrive by webhook. */
@Injectable({ providedIn: 'root' })
export class CorosSyncService {
  private readonly corosUrl = `${environment.apiUrl}/api/integration/coros`;

  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private ngZone = inject(NgZone);

  private importingSubject = new BehaviorSubject<boolean>(false);
  importing$ = this.importingSubject.asObservable();

  getAuthUrl(): Observable<CorosAuthUrlResponse> {
    return this.http.get<CorosAuthUrlResponse>(`${this.corosUrl}/auth`);
  }

  completeOAuth(code: string, state: string): Observable<User> {
    const params = new URLSearchParams({ code, state });
    return this.http
      .post<User>(`${this.corosUrl}/callback?${params.toString()}`, {})
      .pipe(tap((user) => this.updateUser(user)));
  }

  disconnect(): Observable<User> {
    return this.http.delete<User>(this.corosUrl).pipe(tap((user) => this.updateUser(user)));
  }

  importHistory(): Observable<CorosSyncResult> {
    this.importingSubject.next(true);
    return this.http.post<CorosSyncResult>(`${this.corosUrl}/import-history`, {}).pipe(
      tap({
        next: () => this.ngZone.run(() => this.importingSubject.next(false)),
        error: () => this.ngZone.run(() => this.importingSubject.next(false)),
      }),
    );
  }

  private updateUser(user: User): void {
    this.ngZone.run(() => this.authService.updateUser(user));
  }
}
