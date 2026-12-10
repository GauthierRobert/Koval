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

@Injectable({ providedIn: 'root' })
export class ClubSessionService {
  private readonly apiUrl = `${environment.apiUrl}/api/clubs`;
  private http = inject(HttpClient);
  private ngZone = inject(NgZone);

  private sessionsSubject = new BehaviorSubject<ClubTrainingSession[]>([]);
  sessions$ = this.sessionsSubject.asObservable();
  private sessionsLoadingSubject = new BehaviorSubject<boolean>(false);
  sessionsLoading$ = this.sessionsLoadingSubject.asObservable();
  private lastSessionsQuery: {
    clubId: string;
    from: string;
    to: string;
    category?: string;
  } | null = null;

  private openSessionsSubject = new BehaviorSubject<ClubTrainingSession[]>([]);
  openSessions$ = this.openSessionsSubject.asObservable();
  private openSessionsLoadingSubject = new BehaviorSubject<boolean>(false);
  openSessionsLoading$ = this.openSessionsLoadingSubject.asObservable();

  private recurringTemplatesSubject = new BehaviorSubject<RecurringSessionTemplate[]>([]);
  recurringTemplates$ = this.recurringTemplatesSubject.asObservable();

  loadSessions(id: string): void {
    if (this.lastSessionsQuery?.clubId === id) {
      const { from, to, category } = this.lastSessionsQuery;
      this.loadSessionsForRange(id, from, to, category as 'SCHEDULED' | 'OPEN' | undefined);
      return;
    }
    this.sessionsLoadingSubject.next(true);
    this.http
      .get<ClubTrainingSession[]>(`${this.apiUrl}/${id}/sessions`)
      .pipe(catchError(() => of([] as ClubTrainingSession[])))
      .subscribe((sessions) => this.ngZone.run(() => this.setSessions(sessions)));
  }

  loadSessionsForRange(
    clubId: string,
    from: string,
    to: string,
    category?: 'SCHEDULED' | 'OPEN',
  ): void {
    this.lastSessionsQuery = { clubId, from, to, category };
    const params: Record<string, string> = { from, to };
    if (category) params['category'] = category;
    this.sessionsLoadingSubject.next(true);
    this.http
      .get<ClubTrainingSession[]>(`${this.apiUrl}/${clubId}/sessions`, { params })
      .pipe(catchError(() => of([] as ClubTrainingSession[])))
      .subscribe((sessions) => this.ngZone.run(() => this.setSessions(sessions)));
  }

  private setSessions(sessions: ClubTrainingSession[]): void {
    this.sessionsSubject.next(sessions);
    this.sessionsLoadingSubject.next(false);
  }

  private setOpenSessions(sessions: ClubTrainingSession[]): void {
    this.openSessionsSubject.next(sessions);
    this.openSessionsLoadingSubject.next(false);
  }

  getSessionsForClub(
    clubId: string,
    from: string,
    to: string,
    category?: 'SCHEDULED' | 'OPEN',
  ): Observable<ClubTrainingSession[]> {
    const params: Record<string, string> = { from, to };
    if (category) params['category'] = category;
    return this.http
      .get<ClubTrainingSession[]>(`${this.apiUrl}/${clubId}/sessions`, { params })
      .pipe(catchError(() => of([] as ClubTrainingSession[])));
  }

  loadOpenSessions(clubId: string, from: string, to: string): void {
    this.openSessionsLoadingSubject.next(true);
    this.http
      .get<ClubTrainingSession[]>(`${this.apiUrl}/${clubId}/sessions`, {
        params: { from, to, category: 'OPEN' },
      })
      .pipe(catchError(() => of([] as ClubTrainingSession[])))
      .subscribe((sessions) => this.ngZone.run(() => this.setOpenSessions(sessions)));
  }

  loadActivities(clubId: string, from: string, to: string): void {
    this.openSessionsLoadingSubject.next(true);
    this.http
      .get<ClubTrainingSession[]>(`${this.apiUrl}/${clubId}/sessions`, { params: { from, to } })
      .pipe(catchError(() => of([] as ClubTrainingSession[])))
      .subscribe((sessions) => this.ngZone.run(() => this.setOpenSessions(sessions)));
  }

  private patchSession(updated: ClubTrainingSession): void {
    const patch = (list: ClubTrainingSession[]) =>
      list.map((s) => (s.id === updated.id ? updated : s));
    this.sessionsSubject.next(patch(this.sessionsSubject.value));
    this.openSessionsSubject.next(patch(this.openSessionsSubject.value));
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
    this.sessionsSubject.next([]);
    this.openSessionsSubject.next([]);
    this.recurringTemplatesSubject.next([]);
    this.lastSessionsQuery = null;
  }
}
