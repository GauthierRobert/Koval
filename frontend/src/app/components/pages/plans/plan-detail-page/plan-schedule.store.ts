import { inject, Injectable } from '@angular/core';
import {
  catchError,
  combineLatest,
  distinctUntilChanged,
  map,
  merge,
  Observable,
  of,
  shareReplay,
  startWith,
  Subject,
  switchMap,
} from 'rxjs';
import { TrainingPlan } from '../../../../models/plan.model';
import { CalendarService } from '../../../../services/calendar.service';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { PlanService } from '../../../../services/plan.service';
import { ScheduledWorkoutActionsService } from '../../../../services/scheduled-workout-actions.service';
import { planEnd } from '../plan-status';

/** The athlete's calendar entries of a plan; `failed`: they are the last known ones, if any. */
export interface PlanSchedule {
  planId: string;
  entries: ScheduledWorkout[];
  failed: boolean;
}

const NO_SCHEDULE: PlanSchedule = { planId: '', entries: [], failed: false };

/** The athlete's own calendar entries of the open plan, in date order; again after every change. */
@Injectable()
export class PlanScheduleStore {
  private readonly calendar = inject(CalendarService);
  private readonly workoutActions = inject(ScheduledWorkoutActionsService);
  private readonly plan$ = inject(PlanService).selectedPlan$;

  private last = NO_SCHEDULE;
  private readonly retry$ = new Subject<void>();

  readonly schedule$: Observable<PlanSchedule> = combineLatest([
    this.plan$.pipe(distinctUntilChanged()),
    merge(this.workoutActions.changed$, this.retry$).pipe(startWith(undefined)),
  ]).pipe(
    switchMap(([plan]) => (plan ? this.load(plan) : of(NO_SCHEDULE))),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  retry(): void {
    this.retry$.next();
  }

  private load(plan: TrainingPlan): Observable<PlanSchedule> {
    if (plan.status === 'DRAFT' || !plan.startDate) return of(NO_SCHEDULE);
    // A resumed plan has a later start date: what was done before it is still part of the plan.
    const created = plan.createdAt?.slice(0, 10);
    const from = created && created < plan.startDate ? created : plan.startDate;
    return this.calendar.getMySchedule(from, planEnd(plan.startDate, plan.weeks.length)).pipe(
      map((all) => {
        const entries = this.workoutActions
          .withPendingSkips(all)
          .filter((w) => w.planId === plan.id)
          .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));
        return (this.last = { planId: plan.id, entries, failed: false });
      }),
      catchError(() => {
        const known = this.last.planId === plan.id ? this.last : NO_SCHEDULE;
        return of({ ...known, failed: true });
      }),
    );
  }
}
