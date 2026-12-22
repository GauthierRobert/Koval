import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { Router } from '@angular/router';
import { BehaviorSubject, combineLatest, Observable } from 'rxjs';
import { map, startWith } from 'rxjs/operators';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ErrorToastService } from '../../../services/error-toast.service';
import { WorkoutSyncService } from '../../../services/workout-sync.service';
import { ScheduledWorkout } from '../../../services/coach.service';
import { SavedSession } from '../../../services/history.service';
import { RaceGoalService } from '../../../services/race-goal.service';
import { ClubSessionService } from '../../../services/club-session.service';
import { PlanService } from '../../../services/plan.service';
import { ScheduledWorkoutActionsService } from '../../../services/scheduled-workout-actions.service';
import { ShellUiService } from '../../../services/shell-ui.service';
import { TrainingActionModalComponent } from '../../shared/training-action-modal/training-action-modal.component';
import { WorkoutDetailModalComponent } from '../../shared/workout-detail-modal/workout-detail-modal.component';
import { CalendarWeekViewComponent } from './week-view/calendar-week-view.component';
import { CalendarMonthViewComponent } from './month-view/calendar-month-view.component';
import { CalendarSummaryComponent } from './summary/calendar-summary.component';
import { CalendarToolbarComponent } from './toolbar/calendar-toolbar.component';
import { CalendarLinkModalComponent, LinkTarget } from './link-modal/calendar-link-modal.component';
import { CalendarRescheduleModalComponent } from './reschedule-modal/calendar-reschedule-modal.component';
import { CalendarAction, CalendarDragState } from './calendar-actions';
import { CalendarDataService } from './calendar-data.service';
import { buildVm, CalendarVm, plannedWorkoutsInPeriod, ViewState } from './calendar-vm';
import { exportPeriodIcs } from './calendar-ics.util';
import {
  CalendarEntry,
  CalendarMode,
  ClubCalendarPreferences,
  EMPTY_PREFS,
  shiftAnchor,
  toDateKey,
} from './calendar.utils';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { CalendarEmptyHintComponent } from './empty-hint/calendar-empty-hint.component';
import { CalendarMissingNoticeComponent } from './missing-notice/calendar-missing-notice.component';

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
    TranslatePipe,
    TrainingActionModalComponent,
    WorkoutDetailModalComponent,
    CalendarWeekViewComponent,
    CalendarMonthViewComponent,
    CalendarSummaryComponent,
    CalendarToolbarComponent,
    CalendarLinkModalComponent,
    CalendarRescheduleModalComponent,
    CalendarEmptyHintComponent,
    CalendarMissingNoticeComponent,
    LoadErrorComponent,
  ],
  providers: [CalendarDragState, CalendarDataService],
  templateUrl: './calendar.component.html',
  styleUrl: './calendar.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalendarComponent {
  private readonly dataService = inject(CalendarDataService);
  private readonly raceGoalService = inject(RaceGoalService);
  private readonly clubSessionService = inject(ClubSessionService);
  private readonly planService = inject(PlanService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly translate = inject(TranslateService);
  private readonly toast = inject(ErrorToastService);
  private readonly workoutSync = inject(WorkoutSyncService);
  private readonly shell = inject(ShellUiService);
  private readonly workoutActions = inject(ScheduledWorkoutActionsService);
  private readonly weekView = viewChild(CalendarWeekViewComponent);

  private readonly view$ = new BehaviorSubject<ViewState>({
    mode: readStorage<{ mode: CalendarMode }>(MODE_KEY, { mode: 'week' }).mode,
    anchor: new Date(),
  });
  private readonly selectedKey$ = new BehaviorSubject<string | null>(null);
  readonly prefs$ = new BehaviorSubject<ClubCalendarPreferences>(
    readStorage(PREFS_KEY, EMPTY_PREFS),
  );

  readonly addDate = signal<string | null>(null);
  readonly detailWorkout = signal<ScheduledWorkout | null>(null);
  readonly rescheduleTarget = signal<ScheduledWorkout | null>(null);
  readonly copyTarget = signal<ScheduledWorkout | null>(null);
  readonly linkRequest = signal<{ session: SavedSession; target: LinkTarget } | null>(null);

  private readonly data$ = this.dataService.data$(this.view$);

  readonly vm$ = combineLatest({
    view: this.view$,
    data: this.data$.pipe(startWith(null)),
    prefs: this.prefs$,
    goals: this.raceGoalService.goals$,
    goalsFailed: this.raceGoalService.goalsFailed$,
    plans: this.planService.plans$,
    selectedKey: this.selectedKey$,
  }).pipe(map(buildVm));

  readonly filterOptions$ = this.dataService.filterOptions$(this.data$);

  constructor() {
    this.workoutActions.changed$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.dataService.reload());
  }

  /** Loads again what could not be loaded. */
  retry(vm: CalendarVm): void {
    this.dataService.reload();
    if (vm.failed.includes('goals')) this.raceGoalService.loadGoals();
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
    this.weekView()?.scrollToDay(toDateKey(new Date()));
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
        return this.complete(action.workout);
      case 'skip':
        return this.send(this.workoutActions.skip(action.workout));
      case 'delete':
        return this.send(this.workoutActions.remove(action.workout));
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

  /** Dropped on another day; the dialogs below move and copy on their own. */
  private moveWorkout(workout: ScheduledWorkout, dateKey: string): void {
    this.send(this.workoutActions.move(workout, dateKey));
  }

  private copyWorkout(workout: ScheduledWorkout, dateKey: string): void {
    this.send(this.workoutActions.copy(workout, dateKey));
  }

  readonly moveTo = (workout: ScheduledWorkout, dateKey: string): Observable<unknown> =>
    this.workoutActions.move(workout, dateKey);

  readonly copyTo = (workout: ScheduledWorkout, dateKey: string): Observable<unknown> =>
    this.workoutActions.copy(workout, dateKey);

  /** Marks the workout done from its card, then offers to say how it went. */
  private complete(workout: ScheduledWorkout): void {
    this.workoutActions
      .complete(workout)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (done) =>
          this.toast.showWithAction(this.translate.instant('CALENDAR.MARKED_DONE'), {
            label: this.translate.instant('CALENDAR.ADD_FEEDBACK'),
            onClick: () => this.detailWorkout.set(done),
          }),
        error: () => undefined,
      });
  }

  /** Downloads the planned workouts of the visible period as an .ics calendar file. */
  exportIcs(vm: CalendarVm): void {
    const t = (key: string): string => this.translate.instant(key);
    if (vm.loading || vm.failed.includes('schedule')) {
      this.toast.show(t('CALENDAR.EXPORT_NOT_LOADED'), 'warning');
      return;
    }
    if (!exportPeriodIcs(plannedWorkoutsInPeriod(vm), vm.range, t)) {
      this.toast.show(t('CALENDAR.EXPORT_EMPTY'), 'info', 3000);
    }
  }

  updatePrefs(prefs: ClubCalendarPreferences): void {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    this.prefs$.next(prefs);
  }

  onScheduled(): void {
    this.addDate.set(null);
    this.dataService.reload();
  }

  onLinked(): void {
    this.linkRequest.set(null);
    this.dataService.reload();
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

  /** Runs an edit whose reload comes from `changed$`; a failure is toasted by the interceptor. */
  private send(request: Observable<unknown>): void {
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ error: () => undefined });
  }

  private run(request: Observable<unknown>): void {
    request
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: () => this.dataService.reload(), error: () => undefined });
  }
}
