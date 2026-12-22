import { inject, Injectable } from '@angular/core';
import { BehaviorSubject, combineLatest, forkJoin, Observable, of } from 'rxjs';
import {
  catchError,
  distinctUntilChanged,
  filter,
  map,
  shareReplay,
  startWith,
  switchMap,
  tap,
} from 'rxjs/operators';
import { AuthService } from '../../../services/auth.service';
import { CalendarService } from '../../../services/calendar.service';
import { ClubGroup, ClubService } from '../../../services/club.service';
import { ScheduledWorkoutActionsService } from '../../../services/scheduled-workout-actions.service';
import {
  buildFilterOptions,
  CalendarData,
  lacksEntries,
  ViewState,
  windowKey,
} from './calendar-vm';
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
  /** What the page shows, and for whom. */
  private shown: { userId: string; data: CalendarData } | null = null;

  constructor() {
    this.clubService.loadMyClubRoles();
  }

  reload(): void {
    this.reload$.next();
  }

  /**
   * Data for the visible window; refetched when the window changes or after an edit. Null while a
   * window that failed is tried again: what was on screen was not the calendar.
   */
  data$(view$: Observable<ViewState>): Observable<CalendarData | null> {
    return combineLatest([
      this.user$.pipe(filter((u) => !!u)),
      view$.pipe(
        map((v) => windowKey(buildRange(v.mode, v.anchor))),
        distinctUntilChanged(),
      ),
      this.reload$,
    ]).pipe(
      switchMap(([user, window]) => {
        const shown = this.shown?.userId === user!.id ? this.shown.data : null;
        const load$ = this.load(window, shown?.window === window ? shown : null).pipe(
          tap((data) => (this.shown = { userId: user!.id, data })),
        );
        return shown && lacksEntries(shown.failed) ? load$.pipe(startWith(null)) : load$;
      }),
      shareReplay({ bufferSize: 1, refCount: true }),
    );
  }

  filterOptions$(data$: Observable<CalendarData | null>): Observable<FilterOptions> {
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
    return combineLatest([
      this.clubService.myClubRoles$,
      groups$,
      data$.pipe(filter(Boolean)),
    ]).pipe(map(([roles, groups, data]) => buildFilterOptions(roles, groups, data.clubSessions)));
  }

  /**
   * The window's three sources. One that fails keeps what it showed for the same window (an edit
   * whose reload fails must not empty the calendar), else it is listed in `failed`.
   */
  private load(window: string, shown: CalendarData | null): Observable<CalendarData> {
    const [start, end] = window.split('|');
    const kept = <K extends 'schedule' | 'sessions' | 'clubSessions'>(
      source: K,
      request: Observable<CalendarData[K]>,
    ): Observable<CalendarData[K] | null> =>
      request.pipe(
        catchError(() => of(shown && !shown.failed.includes(source) ? shown[source] : null)),
      );
    return forkJoin({
      schedule: kept('schedule', this.calendarService.getMySchedule(start, end)),
      sessions: kept('sessions', this.calendarService.getSessionsForCalendar(start, end)),
      clubSessions: kept(
        'clubSessions',
        this.calendarService.getClubSessionsForCalendar(start, end),
      ),
    }).pipe(
      map(({ schedule, sessions, clubSessions }) => ({
        window,
        schedule: this.workoutActions.withPendingSkips(schedule ?? []),
        sessions: sessions ?? [],
        clubSessions: clubSessions ?? [],
        failed: [
          ...(schedule ? [] : ['schedule' as const]),
          ...(sessions ? [] : ['sessions' as const]),
          ...(clubSessions ? [] : ['clubSessions' as const]),
        ],
      })),
    );
  }
}
