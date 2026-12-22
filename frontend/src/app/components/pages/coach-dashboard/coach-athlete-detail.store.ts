import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, combineLatest, map, Observable } from 'rxjs';
import { CoachService, ScheduledWorkout } from '../../../services/coach.service';
import { User } from '../../../services/auth.service';
import { RaceGoal, RaceGoalService } from '../../../services/race-goal.service';
import { MetricsService, PmcDataPoint } from '../../../services/metrics.service';
import { VolumeEntry } from '../../../services/analytics.service';
import { SavedSession } from '../../../services/history.service';
import { SessionData } from '../../../models/session-types.model';
import {
  PMC_WINDOW_DAYS,
  PROJECTION_DAYS,
  VOLUME_WINDOW_DAYS,
  buildProjectionTssMap,
  dateOffsetKey,
  deriveAthleteMetrics,
  formatScheduleWeekLabel,
  getMondayOfWeek,
  getSundayOfWeek,
  mapSessionToSavedSession,
  toDateKey,
} from './coach-dashboard.utils';

export interface ScheduleWeek {
  start: Date;
  end: Date;
  label: string;
}

function weekAround(day: Date): ScheduleWeek {
  const start = getMondayOfWeek(day);
  const end = getSundayOfWeek(day);
  return { start, end, label: formatScheduleWeekLabel(start, end) };
}

/**
 * Everything the dashboard shows about the selected athlete: the displayed
 * schedule week, sessions, PMC (with projection from the planned workouts),
 * goals, volume and the session opened for analysis. Provided by the dashboard
 * component.
 */
@Injectable()
export class CoachAthleteDetailStore {
  private readonly coachService = inject(CoachService);
  private readonly metricsService = inject(MetricsService);
  private readonly raceGoalService = inject(RaceGoalService);

  private readonly selectedSubject = new BehaviorSubject<User | null>(null);
  readonly selectedAthlete$ = this.selectedSubject.asObservable();

  private readonly weekSubject = new BehaviorSubject<ScheduleWeek>(weekAround(new Date()));
  readonly scheduleWeek$ = this.weekSubject.asObservable();

  private readonly scheduleSubject = new BehaviorSubject<ScheduledWorkout[]>([]);
  readonly schedule$ = this.scheduleSubject.asObservable();

  private readonly sessionsSubject = new BehaviorSubject<SessionData[]>([]);
  readonly sessions$ = this.sessionsSubject.asObservable();

  private readonly sessionsErrorSubject = new BehaviorSubject<boolean>(false);
  readonly sessionsError$ = this.sessionsErrorSubject.asObservable();

  private readonly openedSessionSubject = new BehaviorSubject<SavedSession | null>(null);
  readonly openedSession$ = this.openedSessionSubject.asObservable();

  private readonly pmcSubject = new BehaviorSubject<PmcDataPoint[]>([]);
  readonly pmc$ = this.pmcSubject.asObservable();

  private readonly projectionTssSubject = new BehaviorSubject<Map<string, Record<string, number>>>(
    new Map(),
  );

  /** Real PMC followed by the projection from the athlete's pending workouts. */
  readonly fullPmc$ = combineLatest([this.pmc$, this.projectionTssSubject]).pipe(
    map(([real, tssMap]) => [
      ...real,
      ...this.metricsService.projectPmcFromSchedule(real, tssMap, PROJECTION_DAYS),
    ]),
  );

  readonly metrics$ = this.pmc$.pipe(map(deriveAthleteMetrics));

  private readonly goalsSubject = new BehaviorSubject<RaceGoal[]>([]);
  readonly goals$ = this.goalsSubject.asObservable();

  private readonly volumeSubject = new BehaviorSubject<VolumeEntry[]>([]);
  readonly volume$ = this.volumeSubject.asObservable();

  get selectedAthlete(): User | null {
    return this.selectedSubject.value;
  }

  /** Selects an athlete, back on the current week, and loads all their data. */
  select(athlete: User): void {
    this.weekSubject.next(weekAround(new Date()));
    this.projectionTssSubject.next(new Map());
    this.openedSessionSubject.next(null);
    this.selectedSubject.next(athlete);
    this.reloadSchedule();
    this.loadSessions(athlete.id);
    this.loadInto(
      this.coachService.getAthletePmc(
        athlete.id,
        dateOffsetKey(-PMC_WINDOW_DAYS),
        dateOffsetKey(0),
      ),
      this.pmcSubject,
      [],
    );
    this.loadInto(this.raceGoalService.getAthleteGoals(athlete.id), this.goalsSubject, []);
    this.loadInto(
      this.coachService
        .getAthleteSchedule(athlete.id, dateOffsetKey(0), dateOffsetKey(PROJECTION_DAYS))
        .pipe(map(buildProjectionTssMap)),
      this.projectionTssSubject,
      new Map(),
    );
    this.loadInto(
      this.coachService.getAthleteVolume(
        athlete.id,
        dateOffsetKey(-VOLUME_WINDOW_DAYS),
        dateOffsetKey(0),
        'week',
      ),
      this.volumeSubject,
      [],
    );
  }

  /** Back to the roster: no athlete open. */
  clear(): void {
    this.openedSessionSubject.next(null);
    this.selectedSubject.next(null);
  }

  navigateWeek(dir: -1 | 1): void {
    const { start, end } = this.weekSubject.value;
    const nextStart = new Date(start);
    const nextEnd = new Date(end);
    nextStart.setDate(nextStart.getDate() + dir * 7);
    nextEnd.setDate(nextEnd.getDate() + dir * 7);
    this.weekSubject.next({
      start: nextStart,
      end: nextEnd,
      label: formatScheduleWeekLabel(nextStart, nextEnd),
    });
    this.reloadSchedule();
  }

  /** Reloads the displayed week of the selected athlete (no-op without one). */
  reloadSchedule(): void {
    const athlete = this.selectedSubject.value;
    if (!athlete) return;
    const { start, end } = this.weekSubject.value;
    this.coachService.getAthleteSchedule(athlete.id, toDateKey(start), toDateKey(end)).subscribe({
      next: (data) => this.scheduleSubject.next(data),
      error: (err) => console.error('Error loading schedule', err),
    });
  }

  openSession(session: Pick<SessionData, 'id'>): void {
    this.coachService.getSessionById(session.id).subscribe({
      // The backend returns the richer RawSessionDetail shape; the typed
      // SessionData is the lean read-model. Routing through `unknown` is the
      // honest way to acknowledge the runtime widening.
      next: (s) =>
        this.openedSessionSubject.next(
          mapSessionToSavedSession(s as unknown as Parameters<typeof mapSessionToSavedSession>[0]),
        ),
      error: () => {
        // Nothing to open; the error interceptor already reported the failure.
      },
    });
  }

  closeSession(): void {
    this.openedSessionSubject.next(null);
  }

  private loadSessions(athleteId: string): void {
    this.sessionsErrorSubject.next(false);
    this.coachService.getAthleteSessions(athleteId).subscribe({
      next: (sessions) => {
        this.sessionsSubject.next(sessions);
        this.sessionsErrorSubject.next(false);
      },
      error: () => {
        this.sessionsSubject.next([]);
        this.sessionsErrorSubject.next(true);
      },
    });
  }

  private loadInto<T>(loader: Observable<T>, subject: BehaviorSubject<T>, fallback: T): void {
    loader.subscribe({
      next: (data) => subject.next(data),
      error: () => subject.next(fallback),
    });
  }
}
