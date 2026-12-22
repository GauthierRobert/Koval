import { HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, combineLatest, map, Observable, Subscription } from 'rxjs';
import { Loadable } from '../../../utils/loadable.util';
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

  private readonly schedule = new Loadable<ScheduledWorkout[]>([]);
  readonly schedule$ = this.schedule.value$;
  readonly schedulePhase$ = this.schedule.phase$;

  private readonly sessions = new Loadable<SessionData[]>([]);
  readonly sessions$ = this.sessions.value$;
  readonly sessionsPhase$ = this.sessions.phase$;

  private readonly openedSessionSubject = new BehaviorSubject<SavedSession | null>(null);
  readonly openedSession$ = this.openedSessionSubject.asObservable();

  private readonly openingSubject = new BehaviorSubject<boolean>(false);
  /** A session was picked and its details are on their way. */
  readonly openingSession$ = this.openingSubject.asObservable();
  private sessionRequest: Subscription | null = null;

  private readonly pmc = new Loadable<PmcDataPoint[]>([]);
  readonly pmcPhase$ = this.pmc.phase$;

  private readonly projectionTss = new Loadable<Map<string, Record<string, number>>>(new Map());

  /** Real PMC followed by the projection from the athlete's pending workouts. */
  readonly fullPmc$ = combineLatest([this.pmc.value$, this.projectionTss.value$]).pipe(
    map(([real, tssMap]) => [
      ...real,
      ...this.metricsService.projectPmcFromSchedule(real, tssMap, PROJECTION_DAYS),
    ]),
  );

  readonly metrics$ = this.pmc.value$.pipe(map(deriveAthleteMetrics));

  private readonly goals = new Loadable<RaceGoal[]>([]);
  readonly goals$ = this.goals.value$;
  readonly goalsPhase$ = this.goals.phase$;

  private readonly volume = new Loadable<VolumeEntry[]>([]);
  readonly volume$ = this.volume.value$;
  readonly volumePhase$ = this.volume.phase$;

  get selectedAthlete(): User | null {
    return this.selectedSubject.value;
  }

  /** Selects an athlete, back on the current week, and loads all their data. */
  select(athlete: User): void {
    this.weekSubject.next(weekAround(new Date()));
    this.closeSession();
    this.selectedSubject.next(athlete);
    this.reloadSchedule();
    this.loadSessions();
    this.loadPmc();
    this.loadGoals();
    this.loadVolume();
  }

  /** The open athlete, read again (their groups or thresholds changed). */
  refresh(athlete: User): void {
    if (athlete !== this.selectedSubject.value) this.selectedSubject.next(athlete);
  }

  /** Back to the roster: no athlete open. */
  clear(): void {
    this.closeSession();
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
    const from = toDateKey(start);
    // The key drops the workouts of another athlete or week: they must not stay on screen.
    this.schedule.load(
      (context) => this.coachService.getAthleteSchedule(athlete.id, from, toDateKey(end), context),
      `${athlete.id}|${from}`,
    );
  }

  loadSessions(): void {
    this.loadFor(this.sessions, (id, context) =>
      this.coachService.getAthleteSessions(id, undefined, undefined, context),
    );
  }

  /** Fitness so far, and what the planned workouts will add to it. */
  loadPmc(): void {
    this.loadFor(this.pmc, (id, context) =>
      this.coachService.getAthletePmc(
        id,
        dateOffsetKey(-PMC_WINDOW_DAYS),
        dateOffsetKey(0),
        undefined,
        context,
      ),
    );
    this.loadFor(this.projectionTss, (id, context) =>
      this.coachService
        .getAthleteSchedule(id, dateOffsetKey(0), dateOffsetKey(PROJECTION_DAYS), context)
        .pipe(map(buildProjectionTssMap)),
    );
  }

  loadGoals(): void {
    this.loadFor(this.goals, (id, context) => this.raceGoalService.getAthleteGoals(id, context));
  }

  loadVolume(): void {
    this.loadFor(this.volume, (id, context) =>
      this.coachService.getAthleteVolume(
        id,
        dateOffsetKey(-VOLUME_WINDOW_DAYS),
        dateOffsetKey(0),
        'week',
        context,
      ),
    );
  }

  openSession(session: Pick<SessionData, 'id'>, failed?: () => void): void {
    this.closeSession();
    this.openingSubject.next(true);
    this.sessionRequest = this.coachService.getSessionById(session.id).subscribe({
      // The backend returns the richer RawSessionDetail shape; the typed
      // SessionData is the lean read-model. Routing through `unknown` is the
      // honest way to acknowledge the runtime widening.
      next: (s) => {
        this.openingSubject.next(false);
        this.openedSessionSubject.next(
          mapSessionToSavedSession(s as unknown as Parameters<typeof mapSessionToSavedSession>[0]),
        );
      },
      // Back to the list; the error interceptor says what went wrong.
      error: () => {
        this.openingSubject.next(false);
        failed?.();
      },
    });
  }

  closeSession(): void {
    this.sessionRequest?.unsubscribe();
    this.openingSubject.next(false);
    this.openedSessionSubject.next(null);
  }

  private loadFor<T>(
    target: Loadable<T>,
    request: (athleteId: string, context: HttpContext) => Observable<T>,
  ): void {
    const id = this.selectedSubject.value?.id;
    if (id) target.load((context) => request(id, context), id);
  }
}
