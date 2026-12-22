import { DestroyRef, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject, combineLatest, map, Observable, tap } from 'rxjs';
import { CoachService } from '../../../services/coach.service';
import { AthleteCompliance, CoachPlanningService } from '../../../services/coach-planning.service';
import { User } from '../../../services/auth.service';
import { ClubService, MyClubRoleEntry } from '../../../services/club.service';
import { Group } from '../../../services/group.service';
import { Loadable } from '../../../utils/loadable.util';
import { filterAthletes } from './coach-dashboard.utils';
import { weekStartKey } from './coach-compliance-overview/compliance.utils';

/**
 * The coach's roster for the dashboard: athletes, groups, club roles, the roster
 * search and filters, this week's compliance per athlete and the multi-select used
 * for bulk assignment. Provided by the
 * dashboard component, so it lives and dies with it.
 */
@Injectable()
export class CoachRosterStore {
  private readonly coachService = inject(CoachService);
  private readonly clubService = inject(ClubService);
  private readonly planningService = inject(CoachPlanningService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly athletes = new Loadable<User[]>([]);
  readonly athletes$ = this.athletes.value$;
  /** An empty {@link athletes$} only means "nobody yet" once this says `ready`. */
  readonly athletesPhase$ = this.athletes.phase$;

  private readonly groups = new Loadable<Group[]>([]);
  readonly groups$ = this.groups.value$;
  readonly groupsPhase$ = this.groups.phase$;

  private readonly clubRolesSubject = new BehaviorSubject<MyClubRoleEntry[]>([]);
  readonly clubRoles$ = this.clubRolesSubject.asObservable();

  private readonly tagFilterSubject = new BehaviorSubject<string | null>(null);
  readonly activeTagFilter$ = this.tagFilterSubject.asObservable();

  private readonly clubFilterSubject = new BehaviorSubject<string | null>(null);
  readonly activeClubFilter$ = this.clubFilterSubject.asObservable();

  private readonly multiSelectModeSubject = new BehaviorSubject<boolean>(false);
  readonly multiSelectMode$ = this.multiSelectModeSubject.asObservable();

  private readonly multiSelectedIdsSubject = new BehaviorSubject<ReadonlySet<string>>(new Set());
  readonly multiSelectedIds$ = this.multiSelectedIdsSubject.asObservable();

  private readonly searchSubject = new BehaviorSubject<string>('');
  readonly search$ = this.searchSubject.asObservable();

  private readonly compliance = new Loadable<ReadonlyMap<string, AthleteCompliance>>(new Map());
  /** This week's compliance, keyed by athlete id (empty until loaded or on failure). */
  readonly complianceById$ = this.compliance.value$;
  readonly complianceFailed$ = this.compliance.failed$;

  readonly filteredAthletes$: Observable<User[]> = combineLatest([
    this.athletes$,
    this.tagFilterSubject,
    this.clubFilterSubject,
    this.searchSubject,
  ]).pipe(map(([athletes, tag, club, q]) => filterAthletes(athletes, tag, club, q)));

  loadAthletes(): void {
    this.athletes.load((context) => this.coachService.getAthletes(context));
  }

  loadGroups(): void {
    this.groups.load((context) => this.coachService.getAllGroups(context));
  }

  /** This week's planned vs done per athlete, shown next to each roster row. */
  loadWeekCompliance(): void {
    this.compliance.load((context) =>
      this.planningService
        .getWeeklyCompliance(weekStartKey(new Date()), context)
        .pipe(map((res) => new Map(res.athletes.map((a) => [a.athleteId, a] as const)))),
    );
  }

  /** Clubs where the coach has a staff role (members are filtered out). */
  loadClubRoles(): void {
    this.clubService.loadMyClubRoles();
    this.clubService.myClubRoles$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((roles) => this.clubRolesSubject.next(roles.filter((r) => r.role !== 'MEMBER')));
  }

  findAthlete(athleteId: string): User | undefined {
    return this.athletes.value.find((a) => a.id === athleteId);
  }

  toggleTagFilter(tag: string): void {
    this.tagFilterSubject.next(this.tagFilterSubject.value === tag ? null : tag);
  }

  toggleClubFilter(clubName: string): void {
    this.clubFilterSubject.next(this.clubFilterSubject.value === clubName ? null : clubName);
  }

  setSearch(query: string): void {
    this.searchSubject.next(query);
  }

  clearFilters(): void {
    this.tagFilterSubject.next(null);
    this.clubFilterSubject.next(null);
    this.searchSubject.next('');
  }

  toggleMultiSelectMode(): void {
    const next = !this.multiSelectModeSubject.value;
    this.multiSelectModeSubject.next(next);
    if (!next) this.multiSelectedIdsSubject.next(new Set());
  }

  toggleAthleteSelection(athlete: User): void {
    const next = new Set(this.multiSelectedIdsSubject.value);
    if (next.has(athlete.id)) {
      next.delete(athlete.id);
    } else {
      next.add(athlete.id);
    }
    this.multiSelectedIdsSubject.next(next);
  }

  /** The athletes ticked in multi-select mode, in roster order. */
  multiSelectedAthletes(): User[] {
    const ids = this.multiSelectedIdsSubject.value;
    if (ids.size === 0) return [];
    return this.athletes.value.filter((a) => ids.has(a.id));
  }

  exitMultiSelect(): void {
    this.multiSelectedIdsSubject.next(new Set());
    this.multiSelectModeSubject.next(false);
  }

  /** Takes an athlete out of a group; the roster is read again, it may have lost them. */
  removeGroup(athlete: User, group: string): Observable<User> {
    return this.coachService.removeAthleteGroup(athlete.id, group).pipe(
      tap(() => {
        this.loadAthletes();
        this.loadGroups();
      }),
    );
  }
}
