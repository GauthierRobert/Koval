import { inject, Injectable, NgZone } from '@angular/core';
import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { BehaviorSubject, Observable } from 'rxjs';
import { filter, tap } from 'rxjs/operators';
import { AuthService } from './auth.service';
import { SILENT_ERRORS } from '../interceptors/error.interceptor';
import { environment } from '../../environments/environment';
import { ActivePlanSummary, PlanAnalytics, PlanProgress, TrainingPlan } from '../models/plan.model';

/** `gone`: deleted, or not the reader's to open. `failed`: the server did not answer. */
export type PlanLoadError = 'gone' | 'failed';

/** The page itself says what could not be loaded, with a way to try again: no toast on top. */
const silent = (): HttpContext => new HttpContext().set(SILENT_ERRORS, true);

@Injectable({ providedIn: 'root' })
export class PlanService {
  private readonly apiUrl = `${environment.apiUrl}/api/plans`;
  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private ngZone = inject(NgZone);

  private plansSubject = new BehaviorSubject<TrainingPlan[]>([]);
  plans$ = this.plansSubject.asObservable();

  /** `failed` only while there is nothing to show: a failed refresh keeps the plans on screen. */
  private plansStatusSubject = new BehaviorSubject<'loading' | 'ready' | 'failed'>('loading');
  plansStatus$ = this.plansStatusSubject.asObservable();

  private selectedPlanSubject = new BehaviorSubject<TrainingPlan | null>(null);
  selectedPlan$ = this.selectedPlanSubject.asObservable();

  private progressSubject = new BehaviorSubject<PlanProgress | null>(null);
  progress$ = this.progressSubject.asObservable();

  private analyticsSubject = new BehaviorSubject<PlanAnalytics | null>(null);
  analytics$ = this.analyticsSubject.asObservable();

  private activePlanSubject = new BehaviorSubject<ActivePlanSummary | null>(null);
  activePlan$ = this.activePlanSubject.asObservable();

  /** Progress or analytics of the selected plan could not be loaded. */
  private figuresFailedSubject = new BehaviorSubject<boolean>(false);
  figuresFailed$ = this.figuresFailedSubject.asObservable();

  /** True while {@link loadPlan} is fetching the selected plan. */
  private selectedPlanLoadingSubject = new BehaviorSubject<boolean>(false);
  selectedPlanLoading$ = this.selectedPlanLoadingSubject.asObservable();

  /** Why {@link selectedPlan$} is empty once loading is over. */
  private selectedPlanErrorSubject = new BehaviorSubject<PlanLoadError | null>(null);
  selectedPlanError$ = this.selectedPlanErrorSubject.asObservable();

  constructor() {
    this.authService.user$.pipe(filter((u) => !!u)).subscribe(() => {
      this.loadPlans();
      this.loadActivePlan();
    });
  }

  loadPlans(): void {
    if (this.plansStatusSubject.value === 'failed') this.plansStatusSubject.next('loading');
    this.http.get<TrainingPlan[]>(this.apiUrl, { context: silent() }).subscribe({
      next: (plans) =>
        this.ngZone.run(() => {
          this.plansSubject.next(plans);
          this.plansStatusSubject.next('ready');
        }),
      error: () =>
        this.ngZone.run(() => {
          if (this.plansStatusSubject.value !== 'ready') this.plansStatusSubject.next('failed');
        }),
    });
  }

  loadPlan(id: string): void {
    // Never show the previously opened plan while another one loads.
    if (this.selectedPlanSubject.value?.id !== id) this.selectedPlanSubject.next(null);
    this.selectedPlanErrorSubject.next(null);
    this.selectedPlanLoadingSubject.next(true);
    this.http.get<TrainingPlan>(`${this.apiUrl}/${id}`, { context: silent() }).subscribe({
      next: (plan) =>
        this.ngZone.run(() => {
          this.selectedPlanSubject.next(plan);
          this.selectedPlanLoadingSubject.next(false);
        }),
      error: (err: HttpErrorResponse) =>
        this.ngZone.run(() => {
          const gone = [400, 403, 404, 410].includes(err.status);
          this.selectedPlanErrorSubject.next(gone ? 'gone' : 'failed');
          this.selectedPlanLoadingSubject.next(false);
        }),
    });
  }

  /** Progress and analytics of a plan. */
  loadFigures(planId: string): void {
    this.figuresFailedSubject.next(false);
    this.loadFigure<PlanProgress>(planId, 'progress', this.progressSubject);
    this.loadFigure<PlanAnalytics>(planId, 'analytics', this.analyticsSubject);
  }

  private loadFigure<T>(planId: string, path: string, target: BehaviorSubject<T | null>): void {
    this.http.get<T>(`${this.apiUrl}/${planId}/${path}`, { context: silent() }).subscribe({
      next: (figures) => this.ngZone.run(() => target.next(figures)),
      error: () => this.ngZone.run(() => this.figuresFailedSubject.next(true)),
    });
  }

  loadActivePlan(): void {
    this.http
      .get<ActivePlanSummary>(`${this.apiUrl}/active`, { observe: 'response', context: silent() })
      .subscribe({
        next: (res) =>
          this.ngZone.run(() => {
            this.activePlanSubject.next(res.status === 204 ? null : res.body);
          }),
        error: () => this.ngZone.run(() => this.activePlanSubject.next(null)),
      });
  }

  createPlan(plan: Partial<TrainingPlan>): Observable<TrainingPlan> {
    return this.http.post<TrainingPlan>(this.apiUrl, plan).pipe(
      tap((created) => {
        this.ngZone.run(() => {
          this.plansSubject.next([created, ...this.plansSubject.value]);
        });
      }),
    );
  }

  /**
   * Re-emit a plan snapshot as the selected plan, e.g. to roll back an optimistic in-place edit
   * after a failed save.
   */
  restoreSelectedPlan(plan: TrainingPlan): void {
    this.selectedPlanSubject.next(plan);
  }

  /**
   * Send the whole plan: the backend empties the athlete list when it is missing. The caller shows
   * why a save failed.
   */
  updatePlan(id: string, updates: Partial<TrainingPlan>): Observable<TrainingPlan> {
    return this.http.put<TrainingPlan>(`${this.apiUrl}/${id}`, updates, { context: silent() }).pipe(
      tap((updated) => {
        this.ngZone.run(() => {
          const plans = this.plansSubject.value.map((p) => (p.id === id ? updated : p));
          this.plansSubject.next(plans);
          this.selectedPlanSubject.next(updated);
        });
      }),
    );
  }

  activatePlan(id: string, startDate: string, athleteIds?: string[]): Observable<TrainingPlan> {
    const body: { startDate: string; athleteIds?: string[] } = { startDate };
    if (athleteIds && athleteIds.length) body.athleteIds = athleteIds;
    return this.http.post<TrainingPlan>(`${this.apiUrl}/${id}/activate`, body).pipe(
      tap((activated) => {
        this.ngZone.run(() => {
          const plans = this.plansSubject.value.map((p) => (p.id === id ? activated : p));
          this.plansSubject.next(plans);
          this.selectedPlanSubject.next(activated);
        });
      }),
    );
  }

  pausePlan(id: string): Observable<TrainingPlan> {
    return this.http.post<TrainingPlan>(`${this.apiUrl}/${id}/pause`, {}).pipe(
      tap((paused) => {
        this.ngZone.run(() => {
          const plans = this.plansSubject.value.map((p) => (p.id === id ? paused : p));
          this.plansSubject.next(plans);
          this.selectedPlanSubject.next(paused);
        });
      }),
    );
  }

  completePlan(id: string): Observable<TrainingPlan> {
    return this.http.post<TrainingPlan>(`${this.apiUrl}/${id}/complete`, {}).pipe(
      tap((completed) => {
        this.ngZone.run(() => {
          const plans = this.plansSubject.value.map((p) => (p.id === id ? completed : p));
          this.plansSubject.next(plans);
          this.selectedPlanSubject.next(completed);
        });
      }),
    );
  }

  deletePlan(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`).pipe(
      tap(() => {
        this.ngZone.run(() => {
          this.plansSubject.next(this.plansSubject.value.filter((p) => p.id !== id));
          if (this.selectedPlanSubject.value?.id === id) {
            this.selectedPlanSubject.next(null);
          }
        });
      }),
    );
  }
}
