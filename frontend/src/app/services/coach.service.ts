import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { User } from './auth.service';
import { Group } from './group.service';
import { PmcDataPoint, PmcOptions, pmcParams } from './metrics.service';
import { PlanAnalytics, PlanProgress, PlanStatus } from '../models/plan.model';
import { environment } from '../../environments/environment';
import { pageShowsNotFound } from '../interceptors/error.interceptor';
import { VolumeEntry } from './analytics.service';
import { SessionData } from '../models/session-types.model';

/** What `POST /api/coach/redeem-invite` returns: which kind of membership the code granted. */
export interface InviteRedemptionResult {
  type: 'GROUP' | 'CLUB';
  message: string;
}

export interface InviteCode {
  id: string;
  code: string;
  coachId: string;
  groupIds: string[];
  maxUses: number;
  currentUses: number;
  expiresAt?: string;
  active: boolean;
  createdAt: string;
}

/** MISSED: set nightly on PENDING workouts dated before yesterday; still completable. */
export type ScheduleStatus = 'PENDING' | 'COMPLETED' | 'SKIPPED' | 'MISSED';

/** Athlete feedback on a scheduled workout (written by the athlete, read by the coach). */
export interface WorkoutFeedback {
  comment?: string | null;
  /** 1 = very bad … 5 = very good. */
  feeling?: number | null;
  /** Rating of perceived exertion, 1–10. */
  rpe?: number | null;
  updatedAt?: string;
}

/** Statuses a workout can still be completed, skipped or moved from. */
export function isOpenStatus(status: ScheduleStatus | undefined | null): boolean {
  return status === 'PENDING' || status === 'MISSED';
}

export interface ScheduledWorkout {
  id: string;
  trainingId: string;
  athleteId: string;
  assignedBy: string;
  scheduledDate: string;
  status: ScheduleStatus;
  feedback?: WorkoutFeedback | null;
  notes?: string;
  tss?: number;
  intensityFactor?: number;
  completedAt?: string;
  createdAt?: string;
  trainingTitle?: string;
  trainingType?: string;
  totalDurationSeconds?: number;
  title?: string;
  duration?: string;
  if?: number;
  sportType: 'CYCLING' | 'RUNNING' | 'SWIMMING' | 'BRICK' | 'GYM';
  sessionId?: string;
  isClubSession?: boolean;
  clubName?: string;
  clubGroupName?: string;
  planId?: string;
  planTitle?: string;
  weekNumber?: number;
  weekLabel?: string;
  /** Planned distance of the training, in meters. */
  estimatedDistance?: number | null;
}

export interface ImportRowError {
  row: number;
  email: string;
  reason: string;
}

export interface ImportRowStatus {
  row: number;
  email: string;
  status: 'INVITED' | 'INVALID_EMAIL';
}

export interface ImportGroupInvite {
  groupId: string;
  groupName: string;
  code: string;
  expiresAt: string | null;
}

export interface AthleteImportResult {
  processed: number;
  /** Always 0: athletes join only after redeeming an invite code. */
  added: number;
  invited: number;
  skipped: number;
  errors: ImportRowError[];
  rows: ImportRowStatus[];
  inviteCodes: ImportGroupInvite[];
}

export interface AthletePlanSummary {
  planId: string;
  planTitle: string;
  status: PlanStatus;
  sportType: string;
  durationWeeks: number;
  currentWeek: number;
  progress: PlanProgress;
  analytics: PlanAnalytics;
}

@Injectable({
  providedIn: 'root',
})
export class CoachService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/api/coach`;

  getAthletes(context = new HttpContext()): Observable<User[]> {
    return this.http.get<User[]>(`${this.apiUrl}/athletes`, { context });
  }

  getAthleteSchedule(
    athleteId: string,
    start: string,
    end: string,
    context = new HttpContext(),
  ): Observable<ScheduledWorkout[]> {
    return this.http.get<ScheduledWorkout[]>(`${this.apiUrl}/schedule/${athleteId}`, {
      params: { start, end },
      context,
    });
  }

  assignTraining(
    trainingId: string,
    athleteIds: string[],
    date: string,
    notes?: string,
    clubId?: string,
    groupId?: string,
  ): Observable<ScheduledWorkout[]> {
    return this.http.post<ScheduledWorkout[]>(`${this.apiUrl}/assign`, {
      trainingId,
      athleteIds,
      scheduledDate: date,
      notes,
      clubId,
      groupId,
    });
  }

  updateAthleteGroups(athleteId: string, groupIds: string[]): Observable<User> {
    return this.http.put<User>(`${this.apiUrl}/athletes/${athleteId}/groups`, { groups: groupIds });
  }

  addAthleteGroup(athleteId: string, groupName: string): Observable<User> {
    return this.http.post<User>(`${this.apiUrl}/athletes/${athleteId}/groups`, {
      group: groupName,
    });
  }

  removeAthleteGroup(athleteId: string, groupName: string): Observable<User> {
    return this.http.delete<User>(
      `${this.apiUrl}/athletes/${athleteId}/groups/${encodeURIComponent(groupName)}`,
    );
  }

  getAllGroups(context = new HttpContext()): Observable<Group[]> {
    return this.http.get<Group[]>(`${this.apiUrl}/athletes/groups`, { context });
  }

  generateInviteCode(groupIds: string[], maxUses: number, code?: string): Observable<InviteCode> {
    return this.http.post<InviteCode>(`${this.apiUrl}/invite-codes`, {
      groups: groupIds,
      maxUses,
      code,
    });
  }

  getInviteCodes(context = new HttpContext()): Observable<InviteCode[]> {
    return this.http.get<InviteCode[]>(`${this.apiUrl}/invite-codes`, { context });
  }

  deactivateInviteCode(codeId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/invite-codes/${codeId}`);
  }

  redeemInviteCode(code: string): Observable<InviteRedemptionResult> {
    return this.http.post<InviteRedemptionResult>(
      `${this.apiUrl}/redeem-invite`,
      { code },
      { context: pageShowsNotFound() },
    );
  }

  getSessionReminders(): Observable<ScheduledWorkout[]> {
    return this.http
      .get<ScheduledWorkout[]>(`${this.apiUrl}/session-reminders`)
      .pipe(catchError(() => of<ScheduledWorkout[]>([])));
  }

  getAthleteSessions(
    athleteId: string,
    limit = 50,
    page = 0,
    context = new HttpContext(),
  ): Observable<SessionData[]> {
    return this.http.get<SessionData[]>(`${this.apiUrl}/athletes/${athleteId}/sessions`, {
      params: { limit, page },
      context,
    });
  }

  getSessionById(sessionId: string): Observable<SessionData> {
    return this.http.get<SessionData>(`${environment.apiUrl}/api/sessions/${sessionId}`);
  }

  getAthletePmc(
    athleteId: string,
    from: string,
    to: string,
    options: PmcOptions = {},
    context = new HttpContext(),
  ): Observable<PmcDataPoint[]> {
    return this.http.get<PmcDataPoint[]>(`${this.apiUrl}/athletes/${athleteId}/pmc`, {
      params: pmcParams(from, to, options),
      context,
    });
  }

  getAthleteVolume(
    athleteId: string,
    from: string,
    to: string,
    groupBy: 'week' | 'month' = 'week',
    context = new HttpContext(),
  ): Observable<VolumeEntry[]> {
    return this.http.get<VolumeEntry[]>(`${this.apiUrl}/athletes/${athleteId}/volume`, {
      params: { from, to, groupBy },
      context,
    });
  }

  importAthletes(file: File): Observable<AthleteImportResult> {
    const formData = new FormData();
    formData.append('file', file);
    return this.http.post<AthleteImportResult>(`${this.apiUrl}/athletes/import`, formData);
  }

  getAthletePlans(
    athleteId: string,
    context = new HttpContext(),
  ): Observable<AthletePlanSummary[]> {
    return this.http.get<AthletePlanSummary[]>(`${this.apiUrl}/athlete/${athleteId}/plans`, {
      context,
    });
  }
}
