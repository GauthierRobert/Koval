import { ChangeDetectionStrategy, Component, EventEmitter, inject, Output } from '@angular/core';
import { HttpContext } from '@angular/common/http';
import { AsyncPipe } from '@angular/common';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { IconComponent } from '../../../shared/icon/icon.component';
import { CoachAvatarComponent } from '../coach-avatar/coach-avatar.component';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, from, Observable, of } from 'rxjs';
import {
  catchError,
  filter,
  map,
  mergeMap,
  scan,
  shareReplay,
  startWith,
  switchMap,
} from 'rxjs/operators';
import { SILENT_ERRORS } from '../../../../interceptors/error.interceptor';
import { CoachService, ScheduledWorkout } from '../../../../services/coach.service';
import {
  AthleteCompliance,
  CoachPlanningService,
} from '../../../../services/coach-planning.service';
import {
  AttentionGroup,
  complianceTone,
  ComplianceSection,
  ComplianceTotals,
  groupByAttention,
  notDone,
  rosterTotals,
  shiftWeekKey,
  sortByAttention,
  weekProgress,
  weekStartKey,
} from './compliance.utils';
import { ScheduledWorkoutActionsService } from '../../../../services/scheduled-workout-actions.service';
import { formatDayHeader, toDateKey } from '../../../../utils/date.utils';
import { WeekRangePipe } from '../../../shared/format/when.pipes';
import { workoutTitle } from '../athlete-overview-tab/week-board.utils';

/** The worst weeks are looked up in detail; a coach works down the list from the top. */
const MAX_LOOKUPS = 12;
const PARALLEL_LOOKUPS = 4;

export interface ComplianceView {
  loading: boolean;
  failed?: boolean;
  weekStart: string;
  weekEnd: string;
  rows: AthleteCompliance[];
  sections: ComplianceSection[];
  totals: ComplianceTotals;
}

function emptyView(weekStart: string, loading: boolean): ComplianceView {
  const end = new Date(weekStart + 'T00:00:00');
  end.setDate(end.getDate() + 6);
  return {
    loading,
    weekStart,
    weekEnd: toDateKey(end),
    rows: [],
    sections: [],
    totals: rosterTotals([]),
  };
}

/**
 * Roster overview for the coach: per athlete, the week's planned load and what became of it
 * (completed / skipped / missed) with a compliance percentage, grouped into "needs attention",
 * "nothing planned", "on track" and "nothing due yet". Under the athletes needing attention, the
 * workouts that did not happen, each one click from being moved or replaced.
 */
@Component({
  selector: 'app-coach-compliance-overview',
  standalone: true,
  imports: [
    AsyncPipe,
    WeekRangePipe,
    TranslatePipe,
    EmptyStateComponent,
    LoadErrorComponent,
    IconComponent,
    CoachAvatarComponent,
  ],
  templateUrl: './coach-compliance-overview.component.html',
  styleUrl: './coach-compliance-overview.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachComplianceOverviewComponent {
  private readonly planningService = inject(CoachPlanningService);
  private readonly coachService = inject(CoachService);
  private readonly workoutActions = inject(ScheduledWorkoutActionsService);

  @Output() selectAthlete = new EventEmitter<string>();
  @Output() messageAthlete = new EventEmitter<string>();
  @Output() assignTo = new EventEmitter<string>();
  @Output() openWorkout = new EventEmitter<ScheduledWorkout>();

  readonly thisWeek = weekStartKey(new Date());
  private readonly weekStart$ = new BehaviorSubject<string>(this.thisWeek);

  /** The week shown; reloaded in place when a workout is moved, replaced, removed or assigned. */
  readonly view$: Observable<ComplianceView> = this.weekStart$.pipe(
    switchMap((weekStart) =>
      this.workoutActions.changed$.pipe(
        startWith(undefined),
        // The first load says in place that it failed; a refresh keeps what is shown, and a toast.
        switchMap((_, index) => this.load(weekStart, index === 0)),
        // A failed refresh keeps the week that is on screen.
        scan((shown, next) => (next.failed && !shown.failed && !shown.loading ? shown : next)),
        startWith(emptyView(weekStart, true)),
      ),
    ),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  /** What did not happen, per athlete needing attention; filled in as the answers arrive. */
  readonly behind$: Observable<ReadonlyMap<string, ScheduledWorkout[]>> = this.view$.pipe(
    filter((view) => !view.loading),
    switchMap((view) =>
      from(this.athletesBehind(view)).pipe(
        mergeMap(
          (row) =>
            this.coachService.getAthleteSchedule(row.athleteId, view.weekStart, view.weekEnd).pipe(
              catchError(() => of([] as ScheduledWorkout[])),
              map((workouts) => [row.athleteId, notDone(workouts)] as const),
            ),
          PARALLEL_LOOKUPS,
        ),
        scan(
          (all, [id, workouts]) => new Map(all).set(id, workouts),
          new Map<string, ScheduledWorkout[]>(),
        ),
      ),
    ),
    startWith(new Map<string, ScheduledWorkout[]>()),
  );

  readonly noneBehind: ReadonlyMap<string, ScheduledWorkout[]> = new Map();
  readonly tone = complianceTone;
  readonly progress = weekProgress;
  readonly title = workoutTitle;
  readonly sectionTitleKey: Record<AttentionGroup, string> = {
    attention: 'COACH_PAGE.GROUP_ATTENTION',
    'no-plan': 'COACH_ROSTER.NOTHING_PLANNED',
    'on-track': 'COACH_PAGE.GROUP_ON_TRACK',
    idle: 'COACH_PAGE.GROUP_IDLE',
  };

  /** Share of the planned workouts in a state, for the stacked progress bar. */
  share(count: number, planned: number): number {
    return planned > 0 ? (count * 100) / planned : 0;
  }

  /** Placeholder lines while a lookup runs; none for athletes that are not looked up. */
  behindPlaceholder(row: AthleteCompliance, view: ComplianceView): number[] {
    if (!this.athletesBehind(view).includes(row)) return [];
    return Array.from({ length: row.missed + row.skipped }, (_, i) => i);
  }

  dayOf(w: ScheduledWorkout): string {
    return formatDayHeader(w.scheduledDate + 'T00:00:00');
  }

  /** A week that is over is no longer worth planning. */
  isPlannable(weekStart: string): boolean {
    return weekStart >= this.thisWeek;
  }

  private load(weekStart: string, silent: boolean): Observable<ComplianceView> {
    const context = new HttpContext().set(SILENT_ERRORS, silent);
    return this.planningService.getWeeklyCompliance(weekStart, context).pipe(
      map((res): ComplianceView => ({
        loading: false,
        weekStart: res.weekStart,
        weekEnd: res.weekEnd,
        rows: sortByAttention(res.athletes),
        sections: groupByAttention(res.athletes),
        totals: rosterTotals(res.athletes),
      })),
      catchError(() => of({ ...emptyView(weekStart, false), failed: true })),
    );
  }

  private athletesBehind(view: ComplianceView): AthleteCompliance[] {
    const attention = view.sections.find((s) => s.key === 'attention')?.rows ?? [];
    return attention.slice(0, MAX_LOOKUPS);
  }

  navigate(weeks: -1 | 1): void {
    this.weekStart$.next(shiftWeekKey(this.weekStart$.value, weeks));
  }

  retry(): void {
    this.weekStart$.next(this.weekStart$.value);
  }

  goToThisWeek(): void {
    if (this.weekStart$.value !== this.thisWeek) this.weekStart$.next(this.thisWeek);
  }

  isThisWeek(weekStart: string): boolean {
    return weekStart === this.thisWeek;
  }
}
