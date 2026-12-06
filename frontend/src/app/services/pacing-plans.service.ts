import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { AthleteProfile, PacingPlanResponse } from './pacing.service';

/** A pacing plan saved by the athlete. List entries carry summaries only (no segments/route). */
export interface SavedPacingPlan {
  id: string;
  label: string;
  raceId?: string;
  goalId?: string;
  discipline: string;
  athleteProfile?: AthleteProfile;
  bikeLoops: number;
  runLoops: number;
  plan: PacingPlanResponse;
  createdAt: string;
}

export interface SavePacingPlanRequest {
  label: string;
  raceId?: string;
  goalId?: string;
  discipline: string;
  athleteProfile: AthleteProfile;
  bikeLoops: number;
  runLoops: number;
  plan: PacingPlanResponse;
}

/** Saved pacing plans of the current athlete: list, save, reload, delete and CSV export. */
@Injectable({ providedIn: 'root' })
export class PacingPlansService {
  private http = inject(HttpClient);
  private apiUrl = `${environment.apiUrl}/api/pacing/plans`;

  private plansSubject = new BehaviorSubject<SavedPacingPlan[] | null>(null);
  /** Saved plans, newest first; `null` until loaded. */
  readonly plans$ = this.plansSubject.asObservable();

  refresh(): void {
    this.http.get<SavedPacingPlan[]>(this.apiUrl).subscribe({
      next: (plans) => this.plansSubject.next(plans),
      error: () => this.plansSubject.next([]), // surfaced by the error interceptor
    });
  }

  save(request: SavePacingPlanRequest): Observable<SavedPacingPlan> {
    return this.http.post<SavedPacingPlan>(this.apiUrl, request).pipe(
      tap((saved) => {
        const summary = { ...saved, plan: summaryOnly(saved.plan) };
        this.plansSubject.next([summary, ...(this.plansSubject.value ?? [])]);
      }),
    );
  }

  get(id: string): Observable<SavedPacingPlan> {
    return this.http.get<SavedPacingPlan>(`${this.apiUrl}/${encodeURIComponent(id)}`);
  }

  delete(id: string): Observable<void> {
    return this.http
      .delete<void>(`${this.apiUrl}/${encodeURIComponent(id)}`)
      .pipe(
        tap(() =>
          this.plansSubject.next((this.plansSubject.value ?? []).filter((p) => p.id !== id)),
        ),
      );
  }

  exportCsv(id: string): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/${encodeURIComponent(id)}/export.csv`, {
      responseType: 'blob',
    });
  }
}

/** Triggers a browser download of a blob. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** The plan as list entries hold it: summaries only, like `GET /api/pacing/plans`. */
export function summaryOnly(plan: PacingPlanResponse): PacingPlanResponse {
  return {
    ...plan,
    bikeSegments: null,
    runSegments: null,
    bikeRouteCoordinates: null,
    runRouteCoordinates: null,
  };
}

/** Default label of a saved plan: plan title (race or course, else `fallback`) and discipline. */
export function defaultPlanLabel(title: string, discipline: string, fallback: string): string {
  const base = title.trim() || fallback;
  return `${base} · ${discipline}`.slice(0, 120);
}
