import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Observable } from 'rxjs';
import { SILENT_ERRORS } from '../interceptors/error.interceptor';
import { environment } from '../../environments/environment';
import {
  BatchImportResponse,
  BatchPreviewResponse,
  NotationParseResponse,
  PlanImportResponse,
  PlanPreviewResponse,
} from '../models/notation.model';

/**
 * Workout notation, read by the backend (the single parser): one workout for the builder, a batch
 * of workouts, or a whole multi-week plan. Previews create nothing; imports are all-or-nothing.
 */
@Injectable({ providedIn: 'root' })
export class NotationService {
  private http = inject(HttpClient);
  private trainingsUrl = `${environment.apiUrl}/api/trainings/notation`;
  private plansUrl = `${environment.apiUrl}/api/plans/notation`;

  /** Previews run while typing: the editor says that the check failed, no toast per keystroke. */
  private readonly silent = { context: new HttpContext().set(SILENT_ERRORS, true) };

  /** Never fails on bad notation: the problem comes back in `error`. */
  parse(notation: string, sportType?: string): Observable<NotationParseResponse> {
    return this.http.post<NotationParseResponse>(
      `${this.trainingsUrl}/parse`,
      { notation, sportType },
      this.silent,
    );
  }

  previewBatch(text: string): Observable<BatchPreviewResponse> {
    return this.http.post<BatchPreviewResponse>(
      `${this.trainingsUrl}/batch/preview`,
      { text },
      this.silent,
    );
  }

  importBatch(text: string, groupIds?: string[]): Observable<BatchImportResponse> {
    return this.http.post<BatchImportResponse>(`${this.trainingsUrl}/batch`, { text, groupIds });
  }

  previewPlan(text: string): Observable<PlanPreviewResponse> {
    return this.http.post<PlanPreviewResponse>(`${this.plansUrl}/preview`, { text }, this.silent);
  }

  /** `goalId` links the created plan to one of the athlete's goals. */
  createPlan(
    text: string,
    groupIds?: string[],
    goalId?: string | null,
  ): Observable<PlanImportResponse> {
    return this.http.post<PlanImportResponse>(this.plansUrl, {
      text,
      groupIds,
      goalId: goalId ?? null,
    });
  }
}
