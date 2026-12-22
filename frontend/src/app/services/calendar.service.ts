import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { ScheduledWorkout } from './coach.service';
import { SavedSession } from './history.service';
import { environment } from '../../environments/environment';
import { SILENT_ERRORS } from '../interceptors/error.interceptor';

/** Every screen that shows one of the lists says in its place that it could not be loaded. */
const SAID_IN_PLACE = new HttpContext().set(SILENT_ERRORS, true);

/** Wire shape returned by `GET /api/sessions/calendar` before normalisation. */
interface RawCalendarSession {
  id: string;
  title: string;
  totalDurationSeconds: number;
  avgPower: number;
  avgHR: number;
  avgCadence: number;
  avgSpeed?: number;
  blockSummaries?: SavedSession['blockSummaries'];
  sportType: SavedSession['sportType'];
  completedAt: string | number | Date;
  tss?: number | null;
  intensityFactor?: number | null;
  /** Excludes pauses. */
  movingTimeSeconds?: number | null;
  /** Meters. */
  totalDistance?: number | null;
  fitFileId?: string | null;
  scheduledWorkoutId?: string | null;
  clubSessionId?: string | null;
}

export interface CalendarClubSession {
  id: string;
  clubId: string;
  clubName: string;
  title: string;
  sport?: string;
  scheduledAt: string;
  location?: string;
  description?: string;
  durationMinutes?: number;
  participantIds: string[];
  maxParticipants?: number;
  clubGroupId?: string;
  clubGroupName?: string;
  joined: boolean;
  onWaitingList: boolean;
  waitingListPosition: number;
  openToAllFrom?: string;
  cancelled?: boolean;
  cancellationReason?: string;
  linkedTrainingId?: string;
  linkedTrainingTitle?: string;
  linkedTrainingDescription?: string;
  linkedTrainings?: CalendarLinkedTraining[];
  recurringTemplateId?: string;
}

export interface CalendarLinkedTraining {
  trainingId: string;
  title: string;
  clubGroupId?: string;
  clubGroupName?: string;
  relevant: boolean;
}

const BASE = environment.apiUrl;

/**
 * The athlete's schedule, recorded sessions and club sessions of a date range. A failed request
 * is an error, never an empty list: screens must tell "nothing planned" from "could not load".
 */
@Injectable({
  providedIn: 'root',
})
export class CalendarService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${BASE}/api/schedule`;

  getMySchedule(
    start: string,
    end: string,
    includeClubSessions = false,
  ): Observable<ScheduledWorkout[]> {
    const params: Record<string, string> = { start, end };
    if (includeClubSessions) params['includeClubSessions'] = 'true';
    return this.http.get<ScheduledWorkout[]>(this.apiUrl, { params, context: SAID_IN_PLACE });
  }

  scheduleWorkout(
    trainingId: string,
    scheduledDate: string,
    notes?: string,
  ): Observable<ScheduledWorkout> {
    return this.http.post<ScheduledWorkout>(this.apiUrl, { trainingId, scheduledDate, notes });
  }

  deleteScheduledWorkout(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }

  markCompleted(scheduledWorkoutId: string): Observable<ScheduledWorkout> {
    return this.http.post<ScheduledWorkout>(`${this.apiUrl}/${scheduledWorkoutId}/complete`, {});
  }

  markSkipped(scheduledWorkoutId: string): Observable<ScheduledWorkout> {
    return this.http.post<ScheduledWorkout>(`${this.apiUrl}/${scheduledWorkoutId}/skip`, {});
  }

  /**
   * {@link markSkipped} in a request that outlives the page (tab closed, signed out) and speaks
   * for the account `token` belongs to, whoever is signed in by then. False when it failed.
   */
  async markSkippedAs(token: string, scheduledWorkoutId: string): Promise<boolean> {
    try {
      const response = await fetch(`${this.apiUrl}/${scheduledWorkoutId}/skip`, {
        method: 'POST',
        keepalive: true,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: '{}',
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  /** The athlete's feedback on one of their workouts (feeling 1–5, RPE 1–10, comment). */
  saveFeedback(
    scheduledWorkoutId: string,
    feedback: { comment?: string | null; feeling?: number | null; rpe?: number | null },
  ): Observable<ScheduledWorkout> {
    return this.http.put<ScheduledWorkout>(
      `${this.apiUrl}/${scheduledWorkoutId}/feedback`,
      feedback,
    );
  }

  rescheduleWorkout(id: string, newDate: string): Observable<ScheduledWorkout> {
    return this.http.patch<ScheduledWorkout>(`${this.apiUrl}/${id}/reschedule`, {
      scheduledDate: newDate,
    });
  }

  getSessionsForCalendar(start: string, end: string): Observable<SavedSession[]> {
    return this.http
      .get<RawCalendarSession[]>(`${BASE}/api/sessions/calendar`, {
        params: { start, end },
        context: SAID_IN_PLACE,
      })
      .pipe(
        map((ss) =>
          ss.map(
            (s) =>
              ({
                id: s.id,
                title: s.title,
                totalDuration: s.totalDurationSeconds,
                movingTime: s.movingTimeSeconds ?? undefined,
                avgPower: s.avgPower,
                avgHR: s.avgHR,
                avgCadence: s.avgCadence,
                avgSpeed: s.avgSpeed ?? 0,
                blockSummaries: s.blockSummaries ?? [],
                history: [],
                sportType: s.sportType,
                date: new Date(s.completedAt),
                syncedToStrava: false,
                syncedToGarmin: false,
                tss: s.tss ?? undefined,
                intensityFactor: s.intensityFactor ?? undefined,
                totalDistance: s.totalDistance ?? null,
                fitFileId: s.fitFileId ?? undefined,
                scheduledWorkoutId: s.scheduledWorkoutId ?? undefined,
                clubSessionId: s.clubSessionId ?? undefined,
              }) as SavedSession,
          ),
        ),
      );
  }

  linkSessionToSchedule(sessionId: string, scheduledWorkoutId: string): Observable<void> {
    return this.http.post<void>(`${BASE}/api/sessions/${sessionId}/link/${scheduledWorkoutId}`, {});
  }

  linkSessionToClubSession(sessionId: string, clubSessionId: string): Observable<void> {
    return this.http.post<void>(
      `${BASE}/api/sessions/${sessionId}/link-club-session/${clubSessionId}`,
      {},
    );
  }

  getClubSessionsForCalendar(start: string, end: string): Observable<CalendarClubSession[]> {
    return this.http.get<CalendarClubSession[]>(`${this.apiUrl}/club-sessions`, {
      params: { start, end },
      context: SAID_IN_PLACE,
    });
  }
}
