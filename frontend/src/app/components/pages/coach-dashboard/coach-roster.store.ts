import { DestroyRef, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject, combineLatest, map, Observable } from 'rxjs';
import { CoachService } from '../../../services/coach.service';
import { AthleteCompliance, CoachPlanningService } from '../../../services/coach-planning.service';
import { User } from '../../../services/auth.service';
import { ClubService, MyClubRoleEntry } from '../../../services/club.service';
import { Group } from '../../../services/group.service';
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

  private readonly athletesSubject = new BehaviorSubject<User[]>([]);
  readonly athletes$ = this.athletesSubject.asObservable();

  private readonly loadingSubject = new BehaviorSubject<boolean>(true);
  readonly athletesLoading$ = this.loadingSubject.asObservable();

  private readonly groupsSubject = new BehaviorSubject<Group[]>([]);
  readonly groups$ = this.groupsSubject.asObservable();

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

  private readonly complianceSubject = new BehaviorSubject<ReadonlyMap<string, AthleteCompliance>>(
    new Map(),
  );
  /** This week's compliance, keyed by athlete id (empty until loaded or on failure). */
  readonly complianceById$ = this.complianceSubject.asObservable();

  readonly filteredAthletes$: Observable<User[]> = combineLatest([
    this.athletes$,
    this.tagFilterSubject,
    this.clubFilterSubject,
    this.searchSubject,
  ]).pipe(map(([athletes, tag, club, q]) => filterAthletes(athletes, tag, club, q)));

  /** Loads athletes, then hands them to `onLoaded` (used to honour `?athleteId=`). */
  loadAthletes(onLoaded?: (athletes: User[]) => void): void {
    this.coachService.getAthletes().subscribe({
      next: (data) => {
        this.athletesSubject.next(data);
        this.loadingSubject.next(false);
        onLoaded?.(data);
      },
      error: (err) => {
        this.loadingSubject.next(false);
        console.error('Error loading athletes', err);
      },
    });
  }

  loadGroups(): void {
    this.coachService.getAllGroups().subscribe({
      next: (groups) => this.groupsSubject.next(groups),
      error: (err) => console.error('Error loading groups', err),
    });
  }

  /** This week's planned vs done per athlete, shown next to each roster row. */
  loadWeekCompliance(): void {
    this.planningService.getWeeklyCompliance(weekStartKey(new Date())).subscribe({
      next: (res) =>
        this.complianceSubject.next(new Map(res.athletes.map((a) => [a.athleteId, a]))),
      error: () => this.complianceSubject.next(new Map()),
    });
  }

  /** Clubs where the coach has a staff role (members are filtered out). */
  loadClubRoles(): void {
    this.clubService.loadMyClubRoles();
    this.clubService.myClubRoles$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((roles) => this.clubRolesSubject.next(roles.filter((r) => r.role !== 'MEMBER')));
  }

  findAthlete(athleteId: string): User | undefined {
    return this.athletesSubject.value.find((a) => a.id === athleteId);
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
    return this.athletesSubject.value.filter((a) => ids.has(a.id));
  }

  exitMultiSelect(): void {
    this.multiSelectedIdsSubject.next(new Set());
    this.multiSelectModeSubject.next(false);
  }

  /** Removes a group from an athlete; the athlete object is updated in place. */
  removeGroup(athlete: User, tag: string): void {
    this.coachService.removeAthleteGroup(athlete.id, tag).subscribe({
      next: (updated) => {
        athlete.groups = updated.groups;
        this.loadGroups();
      },
      error: () => {
        if (athlete.groups) {
          athlete.groups = athlete.groups.filter((t) => t !== tag);
        }
      },
    });
  }
}
