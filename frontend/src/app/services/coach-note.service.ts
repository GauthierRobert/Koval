import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { CoachNote } from '../models/coach-note.model';

export interface CoachNoteListOptions {
  sessionId?: string;
  limit?: number;
}

/** Server-side cap on a note body (CoachNoteService.MAX_BODY_LENGTH). */
export const COACH_NOTE_MAX_LENGTH = 10000;

@Injectable({ providedIn: 'root' })
export class CoachNoteService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/api/coach`;

  listForAthlete$(athleteId: string, opts: CoachNoteListOptions = {}): Observable<CoachNote[]> {
    let params = new HttpParams();
    if (opts.sessionId) params = params.set('sessionId', opts.sessionId);
    if (opts.limit != null) params = params.set('limit', opts.limit);
    return this.http.get<CoachNote[]>(`${this.base}/athletes/${athleteId}/notes`, { params });
  }

  create$(athleteId: string, body: string, sessionId?: string): Observable<CoachNote> {
    return this.http.post<CoachNote>(`${this.base}/athletes/${athleteId}/notes`, {
      body,
      sessionId,
    });
  }

  update$(id: string, body: string): Observable<CoachNote> {
    return this.http.put<CoachNote>(`${this.base}/notes/${id}`, { body });
  }

  delete$(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/notes/${id}`);
  }
}
