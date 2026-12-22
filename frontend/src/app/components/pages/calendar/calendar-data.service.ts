import { inject, Injectable } from '@angular/core';
import { BehaviorSubject, combineLatest, forkJoin, Observable, of } from 'rxjs';
import {
  catchError,
  distinctUntilChanged,
  filter,
  map,
  shareReplay,
  switchMap,
} from 'rxjs/operators';
import { AuthService } from '../../../services/auth.service';
import { CalendarService } from '../../../services/calendar.service';
import { ClubGroup, ClubService } from '../../../services/club.service';
import { ScheduledWorkout } from '../../../services/coach.service';
import { ScheduledWorkoutActionsService } from '../../../services/scheduled-workout-actions.service';
import { SavedSession } from '../../../services/history.service';
import { buildFilterOptions, CalendarData, ViewState, windowKey } from './calendar-vm';
import { FilterOptions } from './filter-panel/calendar-filter-panel.component';
import { buildRange } from './calendar.utils';

/** Loads what one calendar page shows: the visible window's entries and the club filter's options. */
@Injectable()
export class CalendarDataService {
  private readonly calendarService = inject(CalendarService);
  private readonly clubService = inject(ClubService);
  private readonly user$ = inject(AuthService).user$;
  private readonly workoutActions = inject(ScheduledWorkoutActionsService);
  private readonly reload$ = new BehaviorSubject<void>(undefined);

  constructor() {
    this.clubService.loadMyClubRoles();
  }

  reload(): void {
    this.reload$.next();
  }

  /** Data for the visible window; refetched when the window changes or after an edit. */
  data$(view$: Observable<ViewState>): Observable<CalendarData> {
    return combineLatest([
      this.user$.pipe(filter((u) => !!u)),
      view$.pipe(
        map((v) => windowKey(buildRange(v.mode, v.anchor))),
        distinctUntilChanged(),
      ),
      this.reload$,
    ]).pipe(
      switchMap(([, window]) => this.load(window)),
      shareReplay({ bufferSize: 1, refCount: true }),
    );
  }

  filterOptions$(data$: Observable<CalendarData>): Observable<FilterOptions> {
    const groups$ = this.clubService.myClubRoles$.pipe(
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
    return combineLatest([this.clubService.myClubRoles$, groups$, data$]).pipe(
      map(([roles, groups, data]) => buildFilterOptions(roles, groups, data.clubSessions)),
    );
  }

  /** Each source falls back to empty on error so the window still settles (no endless loading). */
  private load(window: string): Observable<CalendarData> {
    const [start, end] = window.split('|');
    return forkJoin({
      schedule: this.calendarService.getMySchedule(start, end).pipe(
        map((schedule) => this.workoutActions.withPendingSkips(schedule)),
        catchError(() => of([] as ScheduledWorkout[])),
      ),
      sessions: this.calendarService
        .getSessionsForCalendar(start, end)
        .pipe(catchError(() => of([] as SavedSession[]))),
      clubSessions: this.calendarService
        .getClubSessionsForCalendar(start, end)
        .pipe(catchError(() => of([] as CalendarData['clubSessions']))),
    }).pipe(map((d) => ({ ...d, window })));
  }
}
