import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { Router } from '@angular/router';
import { BehaviorSubject, combineLatest, forkJoin, Observable, of } from 'rxjs';
import {
  catchError,
  distinctUntilChanged,
  filter,
  map,
  shareReplay,
  startWith,
  switchMap,
} from 'rxjs/operators';

import { TranslateService } from '@ngx-translate/core';
import { CalendarService } from '../../../services/calendar.service';
import { ErrorToastService } from '../../../services/error-toast.service';
import { WorkoutSyncService } from '../../../services/workout-sync.service';
import { AuthService } from '../../../services/auth.service';
import { ScheduledWorkout } from '../../../services/coach.service';
import { SavedSession } from '../../../services/history.service';
import { RaceGoalService } from '../../../services/race-goal.service';
import { ClubGroup, ClubService } from '../../../services/club.service';
import { ClubSessionService } from '../../../services/club-session.service';
import { PlanService } from '../../../services/plan.service';
import { ShellUiService } from '../../../services/shell-ui.service';
import { TrainingActionModalComponent } from '../../shared/training-action-modal/training-action-modal.component';
import { WorkoutDetailModalComponent } from '../../shared/workout-detail-modal/workout-detail-modal.component';
import { CalendarWeekViewComponent } from './week-view/calendar-week-view.component';
import { CalendarMonthViewComponent } from './month-view/calendar-month-view.component';
import { CalendarSummaryComponent } from './summary/calendar-summary.component';
import { CalendarToolbarComponent } from './toolbar/calendar-toolbar.component';
import { CalendarLinkModalComponent, LinkTarget } from './link-modal/calendar-link-modal.component';
import { CalendarRescheduleModalComponent } from './reschedule-modal/calendar-reschedule-modal.component';
import { CalendarSportTotalsComponent } from './sport-totals/calendar-sport-totals.component';
import { CalendarAction, CalendarDragState } from './calendar-actions';
import {
  buildFilterOptions,
  buildVm,
  CalendarData,
  CalendarVm,
  plannedWorkoutsInPeriod,
  ViewState,
  windowKey,
} from './calendar-vm';
import { exportPeriodIcs } from './calendar-ics.util';
import {
  buildRange,
  CalendarEntry,
  CalendarMode,
  ClubCalendarPreferences,
  EMPTY_PREFS,
  shiftAnchor,
} from './calendar.utils';
import { CalendarEmptyHintComponent } from './empty-hint/calendar-empty-hint.component';

const PREFS_KEY = 'calendarClubPrefs';
const MODE_KEY = 'calendarViewMode';

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

@Component({
  selector: 'app-calendar',
  standalone: true,
  imports: [
    AsyncPipe,
    TrainingActionModalComponent,
    WorkoutDetailModalComponent,
    CalendarWeekViewComponent,
    CalendarMonthViewComponent,
    CalendarSummaryComponent,
    CalendarToolbarComponent,
    CalendarLinkModalComponent,
    CalendarRescheduleModalComponent,
    CalendarSportTotalsComponent,
    CalendarEmptyHintComponent,
  ],
  providers: [CalendarDragState],
  templateUrl: './calendar.component.html',
  styleUrl: './calendar.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalendarComponent {
  private readonly calendarService = inject(CalendarService);
  private readonly authService = inject(AuthService);
  private readonly raceGoalService = inject(RaceGoalService);
  private readonly clubService = inject(ClubService);
  private readonly clubSessionService = inject(ClubSessionService);
  private readonly planService = inject(PlanService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly translate = inject(TranslateService);
  private readonly toast = inject(ErrorToastService);
  private readonly workoutSync = inject(WorkoutSyncService);
  private readonly shell = inject(ShellUiService);

  private readonly view$ = new BehaviorSubject<ViewState>({
    mode: readStorage<{ mode: CalendarMode }>(MODE_KEY, { mode: 'week' }).mode,
    anchor: new Date(),
  });
  private readonly selectedKey$ = new BehaviorSubject<string | null>(null);
  private readonly reload$ = new BehaviorSubject<void>(undefined);
  readonly prefs$ = new BehaviorSubject<ClubCalendarPreferences>(
    readStorage(PREFS_KEY, EMPTY_PREFS),
  );

  readonly addDate = signal<string | null>(null);
  readonly detailWorkout = signal<ScheduledWorkout | null>(null);
  readonly rescheduleTarget = signal<ScheduledWorkout | null>(null);
  readonly copyTarget = signal<ScheduledWorkout | null>(null);
  readonly linkRequest = signal<{ session: SavedSession; target: LinkTarget } | null>(null);

  /** Data for the visible window; refetched when the window changes or after an edit. */
  private readonly data$: Observable<CalendarData> = combineLatest([
    this.authService.user$.pipe(filter((u) => !!u)),
    this.view$.pipe(
      map((v) => windowKey(buildRange(v.mode, v.anchor))),
      distinctUntilChanged(),
    ),
    this.reload$,
  ]).pipe(
    switchMap(([, window]) => {
      const [start, end] = window.split('|');
      // Each source falls back to empty on error so the window still settles (no endless loading).
      return forkJoin({
        schedule: this.calendarService
          .getMySchedule(start, end)
          .pipe(catchError(() => of([] as ScheduledWorkout[]))),
        sessions: this.calendarService
          .getSessionsForCalendar(start, end)
          .pipe(catchError(() => of([] as SavedSession[]))),
        clubSessions: this.calendarService
          .getClubSessionsForCalendar(start, end)
          .pipe(catchError(() => of([] as CalendarData['clubSessions']))),
      }).pipe(map((d) => ({ ...d, window })));
    }),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  readonly vm$ = combineLatest({
    view: this.view$,
    data: this.data$.pipe(startWith(null)),
    prefs: this.prefs$,
    goals: this.raceGoalService.goals$,
    plans: this.planService.plans$,
    selectedKey: this.selectedKey$,
  }).pipe(map(buildVm));

  private readonly groups$ = this.clubService.myClubRoles$.pipe(
    switchMap((roles) =>
      roles.length
        ? forkJoin(
            roles.map((r) =>
              this.clubService
                .getClubGroups(r.clubId)
                .pipe(catchError(() => of([] as ClubGroup[]))),
            ),
          ).pipe(map((lists) => new Map(roles.map((r, i) => [r.clubId, lists[i]]))))
        : of(new Map<string, ClubGroup[]>()),
    ),
  );

  readonly filterOptions$ = combineLatest([
    this.clubService.myClubRoles$,
    this.groups$,
    this.data$,
  ]).pipe(map(([roles, groups, data]) => buildFilterOptions(roles, groups, data.clubSessions)));

  constructor() {
    this.clubService.loadMyClubRoles();
  }

  // ── Navigation ────────────────────────────────────────────────

  setMode(mode: CalendarMode): void {
    const view = this.view$.value;
    if (view.mode === mode) return;
    localStorage.setItem(MODE_KEY, JSON.stringify({ mode }));
    const selected = this.selectedKey$.value;
    const anchor = selected ? new Date(selected + 'T00:00:00') : view.anchor;
    this.view$.next({ mode, anchor });
  }

  step(direction: -1 | 1): void {
    const { mode, anchor } = this.view$.value;
    this.selectedKey$.next(null);
    this.view$.next({ mode, anchor: shiftAnchor(mode, anchor, direction) });
  }

  goToToday(): void {
    this.selectedKey$.next(null);
    this.view$.next({ ...this.view$.value, anchor: new Date() });
  }

  selectDay(dateKey: string): void {
    this.selectedKey$.next(dateKey);
  }

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
    // Not under a dialog, nor behind a ride started from here (it has its own keys).
    if (this.shell.covered() || document.querySelector('[aria-modal="true"]')) return;
    const handlers: Record<string, () => void> = {
      ArrowLeft: () => this.step(-1),
      ArrowRight: () => this.step(1),
      t: () => this.goToToday(),
      w: () => this.setMode('week'),
      m: () => this.setMode('month'),
    };
    const handler = handlers[event.key];
    if (handler) {
      event.preventDefault();
      handler();
    }
  }

  // ── Actions from cards and days ───────────────────────────────

  onAction(action: CalendarAction): void {
    switch (action.type) {
      case 'open':
        return this.open(action.entry);
      case 'add':
        return this.addDate.set(action.dateKey);
      case 'focus-day':
        this.selectedKey$.next(action.dateKey);
        localStorage.setItem(MODE_KEY, JSON.stringify({ mode: 'week' }));
        return this.view$.next({ mode: 'week', anchor: new Date(action.dateKey + 'T00:00:00') });
      case 'complete':
        return this.run(this.calendarService.markCompleted(action.workout.id));
      case 'skip':
        return this.run(this.calendarService.markSkipped(action.workout.id));
      case 'delete':
        return this.run(this.calendarService.deleteScheduledWorkout(action.workout.id));
      case 'reschedule':
        return this.rescheduleTarget.set(action.workout);
      case 'move':
        return this.moveWorkout(action.workout, action.dateKey);
      case 'copy':
        return this.copyTarget.set(action.workout);
      case 'send':
        // Outcome toasted by the service; HTTP errors by the error interceptor.
        return void this.workoutSync
          .sendAndNotify(action.workout.id, action.providerId)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({ error: () => undefined });
      case 'duplicate':
        return this.copyWorkout(action.workout, action.dateKey);
      case 'link-plan':
      case 'link-club':
        return this.linkRequest.set({
          session: action.session,
          target: action.type === 'link-plan' ? 'plan' : 'club',
        });
      case 'join':
        return this.run(
          this.clubSessionService.joinSession(action.clubSession.clubId, action.clubSession.id),
        );
      case 'leave':
        return this.run(
          this.clubSessionService.cancelSession(action.clubSession.clubId, action.clubSession.id),
        );
    }
  }

  moveWorkout(workout: ScheduledWorkout, dateKey: string): void {
    this.rescheduleTarget.set(null);
    this.run(this.calendarService.rescheduleWorkout(workout.id, dateKey));
  }

  /** Plans the same training again on `dateKey`; the original stays where it is. */
  copyWorkout(workout: ScheduledWorkout, dateKey: string): void {
    this.copyTarget.set(null);
    this.calendarService
      .scheduleWorkout(workout.trainingId, dateKey, workout.notes)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.toast.show(this.translate.instant('CALENDAR.COPY_DONE'), 'success', 3000);
        this.reload();
      });
  }

  /** Downloads the planned workouts of the visible period as an .ics calendar file. */
  exportIcs(vm: CalendarVm): void {
    const t = (key: string): string => this.translate.instant(key);
    if (!exportPeriodIcs(plannedWorkoutsInPeriod(vm), vm.range, t)) {
      this.toast.show(t('CALENDAR.EXPORT_EMPTY'), 'info', 3000);
    }
  }

  updatePrefs(prefs: ClubCalendarPreferences): void {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    this.prefs$.next(prefs);
  }

  reload(): void {
    this.reload$.next();
  }

  onScheduled(): void {
    this.addDate.set(null);
    this.reload();
  }

  onLinked(): void {
    this.linkRequest.set(null);
    this.reload();
  }

  onDetailChanged(): void {
    this.detailWorkout.set(null);
    this.reload();
  }

  private open(entry: CalendarEntry): void {
    switch (entry.kind) {
      case 'scheduled':
      case 'fused':
        this.detailWorkout.set(entry.scheduled);
        break;
      case 'standalone':
        this.router.navigate(['/history', entry.session.id]);
        break;
      case 'club-session':
        this.router.navigate(['/clubs', entry.clubSession.clubId, 'sessions']);
        break;
    }
  }

  private run(request: Observable<unknown>): void {
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.reload());
  }
}
