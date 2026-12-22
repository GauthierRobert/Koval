import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { ScheduledWorkout } from './coach.service';

/** One athlete's week: what was planned and what became of it. */
export interface AthleteCompliance {
  athleteId: string;
  displayName: string | null;
  profilePicture?: string | null;
  planned: number;
  /** Seconds. */
  plannedDurationSeconds: number;
  plannedTss: number;
  completed: number;
  /** Seconds (planned duration of the completed workouts). */
  completedDurationSeconds: number;
  completedTss: number;
  skipped: number;
  missed: number;
  pending: number;
  /** Completed + skipped + missed + pending on a past day. */
  due: number;
  /** completed / due (done, skipped, missed or past pending); null when nothing is due yet. */
  compliancePercent: number | null;
}

export interface WeeklyCompliance {
  weekStart: string;
  weekEnd: string;
  athletes: AthleteCompliance[];
}

export interface CopyWeekRequest {
  sourceAthleteId: string;
  /** Any day of the source week. */
  sourceWeekStart: string;
  /** Any day of the target week. */
  targetWeekStart: string;
  /** Defaults to the source athlete when empty. */
  targetAthleteIds?: string[];
}

export interface CopyWeekResult {
  created: number;
  /** Workouts whose training the coach cannot read. */
  skipped: number;
  scheduledWorkoutIds: string[];
}

export interface AssignGroupRequest {
  groupId: string;
  trainingId: string;
  scheduledDate: string;
  notes?: string;
}

/** Coach roster-level planning: weekly compliance, week copy and group assignment. */
@Injectable({ providedIn: 'root' })
export class CoachPlanningService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/api/coach`;

  getWeeklyCompliance(
    weekStart: string,
    context = new HttpContext(),
  ): Observable<WeeklyCompliance> {
    return this.http.get<WeeklyCompliance>(`${this.apiUrl}/compliance`, {
      params: { weekStart },
      context,
    });
  }

  copyWeek(request: CopyWeekRequest): Observable<CopyWeekResult> {
    return this.http.post<CopyWeekResult>(`${this.apiUrl}/schedule/copy-week`, request);
  }

  assignToGroup(request: AssignGroupRequest): Observable<ScheduledWorkout[]> {
    return this.http.post<ScheduledWorkout[]>(`${this.apiUrl}/assign-group`, request);
  }
}
