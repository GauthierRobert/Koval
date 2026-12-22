import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { EMPTY, Observable, Subject, combineLatest, merge } from 'rxjs';
import {
  distinctUntilChanged,
  filter,
  map,
  shareReplay,
  skip,
  startWith,
  switchMap,
  take,
} from 'rxjs/operators';
import { AuthService } from '../../../services/auth.service';
import { CalendarService } from '../../../services/calendar.service';
import { ScheduledWorkoutActionsService } from '../../../services/scheduled-workout-actions.service';
import { HistoryService } from '../../../services/history.service';
import { MetricsService } from '../../../services/metrics.service';
import { CoachService, ScheduledWorkout } from '../../../services/coach.service';
import { RaceGoalService } from '../../../services/race-goal.service';
import { ResponsiveService } from '../../../services/responsive.service';
import { AnalyticsService } from '../../../services/analytics.service';
import { dateOffsetKey, getMonday, toDateKey } from '../../../utils/date.utils';
import { LoadState, loadState } from '../../../utils/load-state.util';
import {
  bothLoaded,
  keepLoaded,
  listLoadState,
  mapLoaded,
} from '../../../utils/load-state-ops.util';
import { DayTimePipe } from '../../shared/format/when.pipes';
import { WorkoutDetailModalComponent } from '../../shared/workout-detail-modal/workout-detail-modal.component';
import { DashboardHeaderComponent } from './dashboard-header/dashboard-header.component';
import { DashboardFocusCardComponent } from './dashboard-focus-card/dashboard-focus-card.component';
import { DashboardReadinessCardComponent } from './dashboard-readiness-card/dashboard-readiness-card.component';
import { DashboardWeekStripComponent } from './dashboard-week-strip/dashboard-week-strip.component';
import { DashboardLoadCardComponent } from './dashboard-load-card/dashboard-load-card.component';
import { DashboardGoalCardComponent } from './dashboard-goal-card/dashboard-goal-card.component';
import { DashboardClubCardsComponent } from './dashboard-club-cards/dashboard-club-cards.component';
import { LastActivityCardComponent } from './last-activity-card/last-activity-card.component';
import { DashboardGettingStartedComponent } from './dashboard-getting-started/dashboard-getting-started.component';
import { DashboardCheckinComponent } from './dashboard-checkin/dashboard-checkin.component';
import { buildFocus } from './dashboard-focus-card/focus.utils';
import { DashboardCardSkeletonComponent } from './dashboard-card-skeleton/dashboard-card-skeleton.component';
import { buildWeekView } from './dashboard-week-strip/week-strip.utils';
import { formSnapshot } from './dashboard-form.utils';

import { IconComponent } from '../../shared/icon/icon.component';
import { ModalShellComponent } from '../../shared/modal-shell/modal-shell.component';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { KeepFocusDirective } from '../../shared/keep-focus/keep-focus.directive';

/** Weeks of volume shown by the training-load chart (it plots the last 10). */
const VOLUME_DAYS = 70;

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    KeepFocusDirective,
    IconComponent,
    LoadErrorComponent,
    ModalShellComponent,
    AsyncPipe,
    DayTimePipe,
    TranslatePipe,
    WorkoutDetailModalComponent,
    DashboardHeaderComponent,
    DashboardFocusCardComponent,
    DashboardReadinessCardComponent,
    DashboardWeekStripComponent,
    DashboardLoadCardComponent,
    DashboardGoalCardComponent,
    DashboardClubCardsComponent,
    LastActivityCardComponent,
    DashboardGettingStartedComponent,
    DashboardCardSkeletonComponent,
    DashboardCheckinComponent,
  ],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardComponent {
  private authService = inject(AuthService);
  private calendarService = inject(CalendarService);
  private historyService = inject(HistoryService);
  private metricsService = inject(MetricsService);
  private raceGoalService = inject(RaceGoalService);
  private coachService = inject(CoachService);
  private analyticsService = inject(AnalyticsService);
  private workoutActions = inject(ScheduledWorkoutActionsService);
  private router = inject(Router);
  private readonly isPhone$ = inject(ResponsiveService).isMobile$;

  readonly today = new Date();
  readonly todayKey = toDateKey(this.today);

  private readonly retry$ = new Subject<void>();
  private readonly user$ = this.authService.user$.pipe(filter((u) => !!u));

  /** This week (from Monday) through the next 14 days. */
  private readonly schedule$ = this.load(
    () => this.calendarService.getMySchedule(toDateKey(getMonday(this.today)), dateOffsetKey(14)),
    // Loaded again after a workout is done, skipped, moved or removed, here or in its dialog.
    this.workoutActions.changed$,
  ).pipe(shareReplay({ bufferSize: 1, refCount: true }));

  /** Today's club sessions: the workout card does not wait for them. */
  private readonly clubSessions$ = this.load(() =>
    this.calendarService.getClubSessionsForCalendar(this.todayKey, dateOffsetKey(1)),
  );

  private readonly sessions$ = listLoadState(
    this.historyService.sessions$,
    this.historyService.loading$,
    this.historyService.sessionsFailed$,
  );

  private readonly pmc$ = this.load(() => {
    const from = new Date();
    from.setMonth(from.getMonth() - 3);
    return this.metricsService.getPmc(toDateKey(from), this.todayKey);
  });

  private readonly volume$ = this.load(() =>
    this.analyticsService.getVolume(dateOffsetKey(-VOLUME_DAYS), this.todayKey, 'week'),
  );

  private readonly goal$ = combineLatest([
    listLoadState(
      this.raceGoalService.goals$,
      this.raceGoalService.loading$,
      this.raceGoalService.goalsFailed$,
    ),
    this.raceGoalService.nextGoal$,
  ]).pipe(map(([goals, next]) => mapLoaded(goals, () => next)));

  private readonly reminders$ = this.authService.user$.pipe(
    filter((u) => !!u && u.role === 'COACH'),
    switchMap(() => this.coachService.getSessionReminders()),
    startWith([] as ScheduledWorkout[]),
  );

  /**
   * Each card loads on its own: a skeleton while loading, an error in its place when it failed.
   * A failed request is never shown as an empty week, a zero or a missing goal.
   */
  readonly vm$ = combineLatest({
    user: this.authService.user$,
    schedule: this.schedule$,
    clubs: this.clubSessions$,
    sessions: this.sessions$,
    pmc: this.pmc$,
    volume: this.volume$,
    goal: this.goal$,
    reminders: this.reminders$,
    isPhone: this.isPhone$,
  }).pipe(
    map(({ user, schedule, clubs, sessions, pmc, volume, goal, reminders, isPhone }) => {
      const failed = (states: LoadState<unknown>[]) => states.filter((s) => s.status === 'failed');
      return {
        user,
        goal,
        reminders,
        isPhone,
        /** Known to have nothing yet: cards about past and planned training would all be empty. */
        firstDay:
          schedule.data?.length === 0 &&
          sessions.data?.length === 0 &&
          goal.status === 'ready' &&
          !goal.data,
        focus: mapLoaded(schedule, (list) =>
          buildFocus(list, clubs.data ?? [], sessions.data ?? [], this.todayKey),
        ),
        clubsFailed: clubs.status === 'failed',
        week: mapLoaded(bothLoaded(schedule, sessions), ([list, done]) =>
          buildWeekView(list, done, this.today),
        ),
        latest: mapLoaded(sessions, (list) => list.find((s) => !!s.fitFileId) ?? null),
        form: mapLoaded(pmc, (points) => formSnapshot(points, this.todayKey)),
        // Without its fitness line the volume still reads: the readiness card says what is missing.
        load:
          pmc.status === 'loading'
            ? pmc
            : mapLoaded(volume, (v) => ({ volume: v, pmc: pmc.data ?? [] })),
        anyFailed: failed([schedule, sessions, pmc, volume, goal]).length > 0,
        /** Nothing to show at all: said once for the page, not card by card. */
        allFailed: failed([schedule, sessions, pmc]).length === 3,
      };
    }),
  );

  /** Runs `request` for the signed-in athlete, and again on Try again or when `reload$` emits. */
  private load<T>(
    request: () => Observable<T>,
    reload$: Observable<unknown> = EMPTY,
  ): Observable<LoadState<T>> {
    return this.user$.pipe(
      map((user) => user!.id),
      distinctUntilChanged(),
      // The profile saved in the settings (a new FTP) also changes load and form.
      switchMap(() =>
        loadState(request, merge(this.retry$, this.user$.pipe(skip(1)), reload$)).pipe(
          keepLoaded(),
        ),
      ),
      startWith<LoadState<T>>({ status: 'loading', data: null }),
      shareReplay({ bufferSize: 1, refCount: true }),
    );
  }

  /** One "Try again" loads everything that is missing, not only its own card. */
  retry(): void {
    this.retry$.next();
    this.historyService.sessionsFailed$.pipe(take(1), filter(Boolean)).subscribe(() => {
      this.historyService.reload();
    });
    this.raceGoalService.goalsFailed$.pipe(take(1), filter(Boolean)).subscribe(() => {
      this.raceGoalService.loadGoals();
    });
  }

  selectedScheduledWorkout: ScheduledWorkout | null = null;

  navigateToLinkTraining(session: ScheduledWorkout & { clubId?: string }): void {
    this.router.navigate(['/clubs', session.clubId]);
  }

  openDetail(w: ScheduledWorkout): void {
    this.selectedScheduledWorkout = w;
  }

  closeDetail(): void {
    this.selectedScheduledWorkout = null;
  }

  /** Part of the app did not download (an update came out, no network): only a reload gets it. */
  reloadPage(): void {
    window.location.reload();
  }
}
