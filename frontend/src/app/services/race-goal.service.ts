import { inject, Injectable, NgZone } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { BehaviorSubject, Observable } from 'rxjs';
import { filter, map, tap } from 'rxjs/operators';
import { AuthService } from './auth.service';
import { SILENT_ERRORS } from '../interceptors/error.interceptor';
import { environment } from '../../environments/environment';
import { Race } from './race.service';
import { toDateKey } from '../utils/date.utils';

export type RaceGoalSport = 'CYCLING' | 'RUNNING' | 'SWIMMING' | 'TRIATHLON' | 'OTHER';

export interface RaceGoal {
  id: string;
  athleteId: string;
  title: string;
  sport: RaceGoalSport;
  priority: 'A' | 'B' | 'C';
  distance?: string;
  location?: string;
  notes?: string;
  targetTime?: string;
  createdAt?: string;
  raceId?: string;
  race?: Race; // full race data embedded by backend; race.scheduledDate is the goal's date
  linkedSessionId?: string; // id of the completed session classified as this race's effort, if any
  /** Own date (`YYYY-MM-DD`) of a goal without a linked race. */
  targetDate?: string | null;
  /** Effective date from the backend: the race date, else `targetDate`. */
  date?: string | null;
}

/** A goal's date: its linked race's scheduledDate, else its own target date. */
export function goalDate(goal: RaceGoal | null | undefined): string | undefined {
  return goal?.race?.scheduledDate || goal?.targetDate || undefined;
}

export const PRIORITY_COLORS: Record<string, string> = {
  A: '#F59E0B',
  B: '#60A5FA',
  C: '#9CA3AF',
};

@Injectable({ providedIn: 'root' })
export class RaceGoalService {
  private readonly apiUrl = `${environment.apiUrl}/api/goals`;
  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private ngZone = inject(NgZone);

  private goalsSubject = new BehaviorSubject<RaceGoal[]>([]);
  goals$ = this.goalsSubject.asObservable();

  private loadingSubject = new BehaviorSubject<boolean>(true);
  loading$ = this.loadingSubject.asObservable();

  /**
   * The goals are unknown because they could not be loaded: never show that as "no goal yet".
   * Stays false when a later refresh fails, since the goals already loaded are still shown.
   */
  private goalsFailedSubject = new BehaviorSubject<boolean>(false);
  goalsFailed$ = this.goalsFailedSubject.asObservable();
  private loaded = false;

  nextGoal$: Observable<RaceGoal | null> = this.goals$.pipe(
    map((goals) => {
      const today = toDateKey(new Date());
      const future = goals
        .filter((g) => !!goalDate(g) && goalDate(g)! >= today)
        .sort((a, b) => (goalDate(a) ?? '').localeCompare(goalDate(b) ?? ''));
      return future[0] ?? null;
    }),
  );

  constructor() {
    this.authService.user$.pipe(filter((u) => !!u)).subscribe(() => this.loadGoals());
  }

  loadGoals(): void {
    this.loadingSubject.next(true);
    this.goalsFailedSubject.next(false);
    // Never loaded: the screens say it themselves. A failed refresh keeps its toast.
    const context = new HttpContext().set(SILENT_ERRORS, !this.loaded);
    this.http.get<RaceGoal[]>(this.apiUrl, { context }).subscribe({
      next: (goals) =>
        this.ngZone.run(() => {
          this.loaded = true;
          this.goalsSubject.next(goals);
          this.loadingSubject.next(false);
        }),
      error: () =>
        this.ngZone.run(() => {
          this.goalsFailedSubject.next(!this.loaded);
          this.loadingSubject.next(false);
        }),
    });
  }

  createGoal(goal: Partial<RaceGoal>): Observable<RaceGoal> {
    return new Observable((observer) => {
      this.http.post<RaceGoal>(this.apiUrl, goal).subscribe({
        next: (created) => {
          this.ngZone.run(() => {
            this.goalsSubject.next(
              [...this.goalsSubject.value, created].sort((a, b) =>
                (goalDate(a) ?? '').localeCompare(goalDate(b) ?? ''),
              ),
            );
            observer.next(created);
            observer.complete();
          });
        },
        error: (err) => observer.error(err),
      });
    });
  }

  updateGoal(id: string, goal: Partial<RaceGoal>): Observable<RaceGoal> {
    return new Observable((observer) => {
      this.http.put<RaceGoal>(`${this.apiUrl}/${id}`, goal).subscribe({
        next: (updated) => {
          this.ngZone.run(() => {
            const list = this.goalsSubject.value
              .map((g) => (g.id === id ? updated : g))
              .sort((a, b) => (goalDate(a) ?? '').localeCompare(goalDate(b) ?? ''));
            this.goalsSubject.next(list);
            observer.next(updated);
            observer.complete();
          });
        },
        error: (err) => observer.error(err),
      });
    });
  }

  deleteGoal(id: string): Observable<void> {
    return this.http
      .delete<void>(`${this.apiUrl}/${id}`)
      .pipe(tap(() => this.goalsSubject.next(this.goalsSubject.value.filter((g) => g.id !== id))));
  }

  linkToRace(goalId: string, raceId: string): Observable<RaceGoal> {
    return new Observable((observer) => {
      this.http.post<RaceGoal>(`${this.apiUrl}/${goalId}/link-race/${raceId}`, {}).subscribe({
        next: (updated) => {
          this.ngZone.run(() => {
            const list = this.goalsSubject.value.map((g) => (g.id === goalId ? updated : g));
            this.goalsSubject.next(list);
            observer.next(updated);
            observer.complete();
          });
        },
        error: (err) => observer.error(err),
      });
    });
  }

  getAthleteGoals(athleteId: string, context = new HttpContext()): Observable<RaceGoal[]> {
    return this.http.get<RaceGoal[]>(
      `${environment.apiUrl}/api/coach/athletes/${athleteId}/goals`,
      { context },
    );
  }

  getPriorityColor(priority: string): string {
    return PRIORITY_COLORS[priority] ?? '#9CA3AF';
  }
}
