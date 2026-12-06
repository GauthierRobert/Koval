import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe, DatePipe } from '@angular/common';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, Observable, combineLatest, of } from 'rxjs';
import { catchError, filter, map, shareReplay, startWith, switchMap, take } from 'rxjs/operators';
import { AuthService } from '../../../services/auth.service';
import { CalendarService } from '../../../services/calendar.service';
import { HistoryService, SavedSession } from '../../../services/history.service';
import { MetricsService, PmcDataPoint } from '../../../services/metrics.service';
import { CoachService, ScheduledWorkout } from '../../../services/coach.service';
import { RaceGoal, RaceGoalService } from '../../../services/race-goal.service';
import { AnalyticsService, VolumeEntry } from '../../../services/analytics.service';
import { dateOffsetKey, getMonday, toDateKey } from '../../../utils/date.utils';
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
import { DashboardCardSkeletonComponent } from './dashboard-card-skeleton/dashboard-card-skeleton.component';
import { buildWeekView } from './dashboard-week-strip/week-strip.utils';
import { FORM_LABEL_KEYS, formSnapshot } from './dashboard-form.utils';
import { DashboardWellnessCardComponent } from './dashboard-wellness-card/dashboard-wellness-card.component';
import { wellnessReadiness } from './dashboard-wellness-card/wellness.utils';
import { WellnessService } from '../../../services/wellness.service';

import { IconComponent } from '../../shared/icon/icon.component';

/** Weeks of volume shown by the training-load chart (it plots the last 10). */
const VOLUME_DAYS = 70;

/** False until the service reports its first load as finished (success or error), then true. */
function firstLoadDone(loading$: Observable<boolean>): Observable<boolean> {
  return loading$.pipe(
    filter((loading) => !loading),
    take(1),
    map(() => true),
    startWith(false),
  );
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    IconComponent,
    AsyncPipe,
    DatePipe,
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
    DashboardWellnessCardComponent,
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
  private wellnessService = inject(WellnessService);
  private router = inject(Router);

  readonly today = new Date();
  readonly todayKey = toDateKey(this.today);

  private reload$ = new BehaviorSubject<void>(undefined);
  private user$ = this.authService.user$.pipe(filter((u) => !!u));

  /*
   * Each card's data is `null` (`undefined` where null is a real value) until it has loaded,
   * so the card shows its skeleton instead of an empty state. Failures resolve to empty data.
   */

  /** This week (from Monday) through the next 14 days. */
  private schedule$ = this.user$.pipe(
    switchMap(() => this.reload$),
    switchMap(() =>
      this.calendarService
        .getMySchedule(toDateKey(getMonday(this.today)), dateOffsetKey(14))
        .pipe(catchError(() => of([] as ScheduledWorkout[]))),
    ),
    startWith(null),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  private upcoming$ = this.schedule$.pipe(
    map((ws) =>
      ws ? ws.filter((w) => w.status === 'PENDING' && w.scheduledDate >= this.todayKey) : null,
    ),
  );

  /** Recent sessions, null until the history service's first load has settled. */
  private sessions$: Observable<SavedSession[] | null> = combineLatest([
    this.historyService.sessions$,
    firstLoadDone(this.historyService.loading$),
  ]).pipe(map(([sessions, loaded]) => (loaded ? sessions : null)));

  private week$ = combineLatest([this.schedule$, this.sessions$]).pipe(
    map(([schedule, sessions]) =>
      schedule && sessions ? buildWeekView(schedule, sessions, this.today) : null,
    ),
  );

  /** Undefined while loading, null when no session has a FIT file. */
  private latestFit$: Observable<SavedSession | null | undefined> = this.sessions$.pipe(
    map((ss) => (ss ? (ss.find((s) => !!s.fitFileId) ?? null) : undefined)),
  );

  private pmc$ = this.user$.pipe(
    switchMap(() => {
      const from = new Date();
      from.setMonth(from.getMonth() - 3);
      // Catch inside switchMap: a PMC failure must not error out the whole dashboard vm$.
      return this.metricsService
        .getPmc(toDateKey(from), this.todayKey)
        .pipe(catchError(() => of([] as PmcDataPoint[])));
    }),
    startWith(null),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  private form$ = this.pmc$.pipe(map((pmc) => (pmc ? formSnapshot(pmc, this.todayKey) : null)));

  /** Undefined while the goals load, null when there is no upcoming goal. */
  private nextGoal$: Observable<RaceGoal | null | undefined> = combineLatest([
    this.raceGoalService.nextGoal$,
    firstLoadDone(this.raceGoalService.loading$),
  ]).pipe(map(([goal, loaded]) => (loaded ? goal : undefined)));

  private reminders$ = this.authService.user$.pipe(
    filter((u) => !!u && u.role === 'COACH'),
    switchMap(() => this.coachService.getSessionReminders()),
    startWith([] as ScheduledWorkout[]),
  );

  /** Undefined while loading, null when the trend could not be loaded. */
  private wellness$ = this.user$.pipe(
    take(1),
    switchMap(() => {
      this.wellnessService.loadTrend();
      return this.wellnessService.trend$;
    }),
    startWith(undefined),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  /** Wellness signal shown in the readiness card next to the load-based form. */
  private wellnessReadiness$ = combineLatest([this.wellness$, this.form$]).pipe(
    map(([trend, form]) => wellnessReadiness(trend, form?.state ?? null, this.todayKey)),
  );

  private volume$ = this.user$.pipe(
    switchMap(() =>
      this.analyticsService
        .getVolume(dateOffsetKey(-VOLUME_DAYS), this.todayKey, 'week')
        .pipe(catchError(() => of([] as VolumeEntry[]))),
    ),
    startWith(null),
  );

  vm$ = combineLatest({
    user: this.authService.user$,
    upcoming: this.upcoming$,
    week: this.week$,
    latestFit: this.latestFit$,
    form: this.form$,
    nextGoal: this.nextGoal$,
    reminders: this.reminders$,
    volume: this.volume$,
    pmc: this.pmc$,
    wellness: this.wellness$,
    wellnessReadiness: this.wellnessReadiness$,
  });

  readonly formLabelKeys = FORM_LABEL_KEYS;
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

  onDetailStatusChanged(): void {
    this.selectedScheduledWorkout = null;
    this.reload$.next();
  }
}
