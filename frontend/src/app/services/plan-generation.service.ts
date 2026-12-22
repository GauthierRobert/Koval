import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Observable } from 'rxjs';
import { SILENT_ERRORS } from '../interceptors/error.interceptor';
import { environment } from '../../environments/environment';
import { PlanGenerationRequest, PlanGenerationResponse } from '../models/plan-generation.model';

/**
 * "Generate a plan with AI": one backend call turns the questionnaire answers into plan notation.
 * Nothing is created; the text is reviewed and created through the plan-from-text dialog.
 */
@Injectable({ providedIn: 'root' })
export class PlanGenerationService {
  private http = inject(HttpClient);
  private url = `${environment.apiUrl}/api/plans/ai/generate`;

  /** The questionnaire says why it failed (daily limit, refusal, time-out…): no toast. */
  generate(request: PlanGenerationRequest): Observable<PlanGenerationResponse> {
    return this.http.post<PlanGenerationResponse>(this.url, request, {
      context: new HttpContext().set(SILENT_ERRORS, true),
    });
  }
}
