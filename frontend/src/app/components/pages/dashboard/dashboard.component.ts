import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe, DatePipe } from '@angular/common';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, of } from 'rxjs';
import { catchError, filter, map, shareReplay, startWith, switchMap } from 'rxjs/operators';
import { AuthService } from '../../../services/auth.service';
import { CalendarService } from '../../../services/calendar.service';
import { HistoryService } from '../../../services/history.service';
import { MetricsService, PmcDataPoint } from '../../../services/metrics.service';
import { CoachService, ScheduledWorkout } from '../../../services/coach.service';
import { RaceGoalService } from '../../../services/race-goal.service';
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
import { buildWeekView } from './dashboard-week-strip/week-strip.utils';
import { FORM_LABEL_KEYS, formSnapshot } from './dashboard-form.utils';

/** Weeks of volume shown by the training-load chart (it plots the last 10). */
const VOLUME_DAYS = 70;

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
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
  private router = inject(Router);

  readonly today = new Date();
  readonly todayKey = toDateKey(this.today);

  private reload$ = new BehaviorSubject<void>(undefined);
  private user$ = this.authService.user$.pipe(filter((u) => !!u));

  /** This week (from Monday) through the next 14 days. */
  private schedule$ = this.user$.pipe(
    switchMap(() => this.reload$),
    switchMap(() =>
      this.calendarService.getMySchedule(toDateKey(getMonday(this.today)), dateOffsetKey(14)),
    ),
    startWith([] as ScheduledWorkout[]),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  private upcoming$ = this.schedule$.pipe(
    map((ws) => ws.filter((w) => w.status === 'PENDING' && w.scheduledDate >= this.todayKey)),
  );

  private week$ = combineLatest([this.schedule$, this.historyService.sessions$]).pipe(
    map(([schedule, sessions]) => buildWeekView(schedule, sessions, this.today)),
  );

  private latestFit$ = this.historyService.sessions$.pipe(
    map((ss) => ss.find((s) => !!s.fitFileId) ?? null),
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
    startWith([] as PmcDataPoint[]),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  private form$ = this.pmc$.pipe(map((pmc) => formSnapshot(pmc, this.todayKey)));

  private reminders$ = this.authService.user$.pipe(
    filter((u) => !!u && u.role === 'COACH'),
    switchMap(() => this.coachService.getSessionReminders()),
    startWith([] as ScheduledWorkout[]),
  );

  private volume$ = this.user$.pipe(
    switchMap(() => {
      this.analyticsService.loadVolume(dateOffsetKey(-VOLUME_DAYS), this.todayKey, 'week');
      return this.analyticsService.volume$;
    }),
    startWith([] as VolumeEntry[]),
  );

  vm$ = combineLatest({
    user: this.authService.user$,
    upcoming: this.upcoming$,
    week: this.week$,
    latestFit: this.latestFit$,
    form: this.form$,
    nextGoal: this.raceGoalService.nextGoal$,
    reminders: this.reminders$,
    volume: this.volume$,
    pmc: this.pmc$,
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
