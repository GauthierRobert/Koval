import { inject, Injectable, NgZone } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, of } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { RouteCoordinate } from './pacing.service';
import {
  ClubTrainingSession,
  CreateRecurringSessionData,
  CreateSessionData,
  RecurringSessionTemplate,
} from '../models/club.model';

/** The list of sessions on screen, with where its loading stands. */
class SessionList {
  readonly sessions$ = new BehaviorSubject<ClubTrainingSession[]>([]);
  readonly loading$ = new BehaviorSubject<boolean>(false);
  readonly failed$ = new BehaviorSubject<boolean>(false);
  /** The query {@link sessions$} answers; null while nothing was loaded. */
  private shown: string | null = null;
  private requests = 0;

  /** Returns whether this load is still the last one asked for. */
  start(query: string): () => boolean {
    const request = ++this.requests;
    if (this.shown !== query) this.failed$.next(false);
    this.loading$.next(true);
    return () => request === this.requests;
  }

  show(sessions: ClubTrainingSession[], query: string): void {
    this.shown = query;
    this.sessions$.next(sessions);
    this.failed$.next(false);
    this.loading$.next(false);
  }

  fail(query: string): void {
    if (this.shown !== query) {
      this.shown = null;
      this.sessions$.next([]);
      this.failed$.next(true);
    }
    this.loading$.next(false);
  }

  reset(): void {
    this.requests++;
    this.shown = null;
    this.sessions$.next([]);
    this.failed$.next(false);
    this.loading$.next(false);
  }
}

function rangeParams(from: string, to: string, category?: string): Record<string, string> {
  return category ? { from, to, category } : { from, to };
}

@Injectable({ providedIn: 'root' })
export class ClubSessionService {
  private readonly apiUrl = `${environment.apiUrl}/api/clubs`;
  private http = inject(HttpClient);
  private ngZone = inject(NgZone);

  private readonly sessionsList = new SessionList();
  sessions$ = this.sessionsList.sessions$.asObservable();
  sessionsLoading$ = this.sessionsList.loading$.asObservable();
  /** The sessions on screen could not be loaded: an empty {@link sessions$} then means nothing. */
  sessionsFailed$ = this.sessionsList.failed$.asObservable();
  private lastSessionsQuery: {
    clubId: string;
    from: string;
    to: string;
    category?: string;
  } | null = null;

  private recurringTemplatesSubject = new BehaviorSubject<RecurringSessionTemplate[]>([]);
  recurringTemplates$ = this.recurringTemplatesSubject.asObservable();

  loadSessions(id: string): void {
    if (this.lastSessionsQuery?.clubId === id) {
      const { from, to, category } = this.lastSessionsQuery;
      this.loadSessionsForRange(id, from, to, category as 'SCHEDULED' | 'OPEN' | undefined);
      return;
    }
    this.load(id, {});
  }

  loadSessionsForRange(
    clubId: string,
    from: string,
    to: string,
    category?: 'SCHEDULED' | 'OPEN',
  ): void {
    this.lastSessionsQuery = { clubId, from, to, category };
    this.load(clubId, rangeParams(from, to, category));
  }

  /** One-off read of a club's sessions; a failed request is an error, not an empty list. */
  getSessionsForClub(
    clubId: string,
    from: string,
    to: string,
    category?: 'SCHEDULED' | 'OPEN',
  ): Observable<ClubTrainingSession[]> {
    return this.fetchSessions(clubId, rangeParams(from, to, category));
  }

  private fetchSessions(
    clubId: string,
    params: Record<string, string>,
  ): Observable<ClubTrainingSession[]> {
    return this.http.get<ClubTrainingSession[]>(`${this.apiUrl}/${clubId}/sessions`, { params });
  }

  /** When loading fails, what is on screen only stays if it answers the same question. */
  private load(clubId: string, params: Record<string, string>): void {
    const list = this.sessionsList;
    const query = JSON.stringify([clubId, params]);
    const isLatest = list.start(query);
    this.fetchSessions(clubId, params).subscribe({
      next: (sessions) => this.ngZone.run(() => isLatest() && list.show(sessions, query)),
      error: () => this.ngZone.run(() => isLatest() && list.fail(query)),
    });
  }

  private patchSession(updated: ClubTrainingSession): void {
    const { sessions$ } = this.sessionsList;
    sessions$.next(sessions$.value.map((s) => (s.id === updated.id ? updated : s)));
  }

  createSession(clubId: string, data: CreateSessionData): Observable<ClubTrainingSession> {
    return this.http.post<ClubTrainingSession>(`${this.apiUrl}/${clubId}/sessions`, data);
  }

  updateSession(
    clubId: string,
    sessionId: string,
    data: CreateSessionData,
  ): Observable<ClubTrainingSession> {
    return this.http.put<ClubTrainingSession>(
      `${this.apiUrl}/${clubId}/sessions/${sessionId}`,
      data,
    );
  }

  deleteSession(clubId: string, sessionId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${clubId}/sessions/${sessionId}`);
  }

  duplicateSession(
    clubId: string,
    sessionId: string,
    newScheduledAt?: string,
  ): Observable<ClubTrainingSession> {
    const url =
      `${this.apiUrl}/${clubId}/sessions/${sessionId}/duplicate` +
      (newScheduledAt ? `?newScheduledAt=${encodeURIComponent(newScheduledAt)}` : '');
    return this.http.post<ClubTrainingSession>(url, {});
  }

  joinSession(clubId: string, sessionId: string): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/${clubId}/sessions/${sessionId}/join`, {});
  }

  cancelSession(clubId: string, sessionId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${clubId}/sessions/${sessionId}/join`);
  }

  cancelEntireSession(clubId: string, sessionId: string, reason?: string): Observable<void> {
    return this.http.put<void>(`${this.apiUrl}/${clubId}/sessions/${sessionId}/cancel`, {
      reason: reason || null,
    });
  }

  cancelRecurringSessions(
    clubId: string,
    templateId: string,
    reason?: string,
  ): Observable<{ cancelledCount: number }> {
    return this.http.put<{ cancelledCount: number }>(
      `${this.apiUrl}/${clubId}/recurring-sessions/${templateId}/cancel-future`,
      { reason: reason || null },
    );
  }

  uploadSessionGpx(clubId: string, sessionId: string, file: File): Observable<ClubTrainingSession> {
    const formData = new FormData();
    formData.append('file', file);
    return this.http.post<ClubTrainingSession>(
      `${this.apiUrl}/${clubId}/sessions/${sessionId}/gpx`,
      formData,
    );
  }

  deleteSessionGpx(clubId: string, sessionId: string): Observable<ClubTrainingSession> {
    return this.http.delete<ClubTrainingSession>(
      `${this.apiUrl}/${clubId}/sessions/${sessionId}/gpx`,
    );
  }

  /** Route points of the session's GPX (lists leave them out); empty without a GPX. */
  getSessionRoute(clubId: string, sessionId: string): Observable<RouteCoordinate[]> {
    return this.http.get<RouteCoordinate[]>(`${this.apiUrl}/${clubId}/sessions/${sessionId}/route`);
  }

  downloadSessionGpx(clubId: string, sessionId: string): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/${clubId}/sessions/${sessionId}/gpx`, {
      responseType: 'blob',
    });
  }

  linkTrainingToSession(
    clubId: string,
    sessionId: string,
    trainingId: string,
    clubGroupId?: string,
  ): Observable<ClubTrainingSession> {
    return this.http
      .put<ClubTrainingSession>(`${this.apiUrl}/${clubId}/sessions/${sessionId}/link-training`, {
        trainingId,
        clubGroupId: clubGroupId || null,
      })
      .pipe(tap((session) => this.ngZone.run(() => this.patchSession(session))));
  }

  unlinkTrainingFromSession(
    clubId: string,
    sessionId: string,
    clubGroupId?: string,
  ): Observable<ClubTrainingSession> {
    return this.http
      .put<ClubTrainingSession>(`${this.apiUrl}/${clubId}/sessions/${sessionId}/unlink-training`, {
        clubGroupId: clubGroupId ?? null,
      })
      .pipe(tap((session) => this.ngZone.run(() => this.patchSession(session))));
  }

  // --- Recurring Templates ---

  loadRecurringTemplates(clubId: string): void {
    this.http
      .get<RecurringSessionTemplate[]>(`${this.apiUrl}/${clubId}/recurring-sessions`)
      .pipe(catchError(() => of([] as RecurringSessionTemplate[])))
      .subscribe((templates) =>
        this.ngZone.run(() => this.recurringTemplatesSubject.next(templates)),
      );
  }

  createRecurringTemplate(
    clubId: string,
    data: CreateRecurringSessionData,
  ): Observable<RecurringSessionTemplate> {
    return this.http.post<RecurringSessionTemplate>(
      `${this.apiUrl}/${clubId}/recurring-sessions`,
      data,
    );
  }

  updateRecurringTemplate(
    clubId: string,
    templateId: string,
    data: CreateRecurringSessionData,
  ): Observable<RecurringSessionTemplate> {
    return this.http.put<RecurringSessionTemplate>(
      `${this.apiUrl}/${clubId}/recurring-sessions/${templateId}`,
      data,
    );
  }

  updateRecurringTemplateWithInstances(
    clubId: string,
    templateId: string,
    data: CreateRecurringSessionData,
  ): Observable<RecurringSessionTemplate> {
    return this.http.put<RecurringSessionTemplate>(
      `${this.apiUrl}/${clubId}/recurring-sessions/${templateId}/with-instances`,
      data,
    );
  }

  deleteRecurringTemplate(clubId: string, templateId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${clubId}/recurring-sessions/${templateId}`);
  }

  resetDetail(): void {
    this.sessionsList.reset();
    this.recurringTemplatesSubject.next([]);
    this.lastSessionsQuery = null;
  }
}
