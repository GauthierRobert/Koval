import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { BehaviorSubject, EMPTY, Observable } from 'rxjs';
import { expand, reduce, tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { ClubMember, ClubMemberRole } from '../../models/club.model';
import { Loadable } from '../../utils/loadable.util';
import { ClubCrudService } from './club-crud.service';

/** Members per request; the backend caps pages at 200. */
export const MEMBERS_PAGE_SIZE = 100;
/** Safety cap when loading every member (20 000 members). */
export const MAX_MEMBER_PAGES = 200;

/** Appends a page to the loaded members, skipping anyone already listed (pages can shift on joins). */
export function mergeMemberPage(loaded: ClubMember[], page: ClubMember[]): ClubMember[] {
  const seen = new Set(loaded.map((m) => m.userId));
  return [...loaded, ...page.filter((m) => !seen.has(m.userId))];
}

@Injectable({ providedIn: 'root' })
export class ClubMembershipService {
  private readonly apiUrl = `${environment.apiUrl}/api/clubs`;
  private http = inject(HttpClient);
  private crud = inject(ClubCrudService);

  private readonly members = new Loadable<ClubMember[]>([]);
  readonly members$ = this.members.value$;
  readonly membersPhase$ = this.members.phase$;

  /** True while the last page loaded was full, i.e. more members may follow. */
  private hasMoreMembersSubject = new BehaviorSubject<boolean>(false);
  hasMoreMembers$ = this.hasMoreMembersSubject.asObservable();
  private loadingMoreMembersSubject = new BehaviorSubject<boolean>(false);
  loadingMoreMembers$ = this.loadingMoreMembersSubject.asObservable();

  private readonly pending = new Loadable<ClubMember[]>([]);
  readonly pending$ = this.pending.value$;
  readonly pendingPhase$ = this.pending.phase$;

  /**
   * Every member of a club, for pickers and lookups (group editor, spotlight, assignment,
   * sessions). Separate from the paged {@link members$} of the members tab.
   */
  private readonly allMembers = new Loadable<ClubMember[]>([]);
  readonly allMembers$ = this.allMembers.value$;
  readonly allMembersPhase$ = this.allMembers.phase$;
  private allMembersClubId: string | null = null;

  /** Club whose members are in {@link members$}, and how many pages of them were fetched. */
  private membersClubId: string | null = null;
  private loadedPages = 0;

  /** (Re)loads every member of the club into {@link allMembers$}, page after page. */
  loadAllMembers(clubId: string): void {
    this.allMembersClubId = clubId;
    this.allMembers.load((context) => this.fetchAllMembers(clubId, context), clubId);
  }

  /** Reloads the members tab page and, when loaded for this club, the full member list. */
  refreshMembers(clubId: string): void {
    this.loadMembers(clubId);
    if (clubId === this.allMembersClubId) this.loadAllMembers(clubId);
  }

  private fetchAllMembers(clubId: string, context: HttpContext): Observable<ClubMember[]> {
    return this.fetchMembersPage(clubId, 0, context).pipe(
      expand((page, index) =>
        page.length === MEMBERS_PAGE_SIZE && index + 1 < MAX_MEMBER_PAGES
          ? this.fetchMembersPage(clubId, index + 1, context)
          : EMPTY,
      ),
      reduce((all, page) => mergeMemberPage(all, page), [] as ClubMember[]),
    );
  }

  /** (Re)loads the first page of members; later pages come from {@link loadMoreMembers}. */
  loadMembers(clubId: string): void {
    this.members.load(
      (context) =>
        this.fetchMembersPage(clubId, 0, context).pipe(
          tap((page) => {
            this.membersClubId = clubId;
            this.loadedPages = 1;
            this.hasMoreMembersSubject.next(page.length === MEMBERS_PAGE_SIZE);
          }),
        ),
      clubId,
    );
  }

  /** Appends the next page of members of the club loaded by {@link loadMembers}. */
  loadMoreMembers(clubId: string): void {
    if (clubId !== this.membersClubId || this.loadingMoreMembersSubject.value) return;
    if (!this.hasMoreMembersSubject.value) return;
    this.loadingMoreMembersSubject.next(true);
    const pageNumber = this.loadedPages;
    this.fetchMembersPage(clubId, pageNumber).subscribe({
      next: (page) => {
        if (clubId === this.membersClubId) {
          this.loadedPages = pageNumber + 1;
          this.members.set(mergeMemberPage(this.members.value, page));
          this.hasMoreMembersSubject.next(page.length === MEMBERS_PAGE_SIZE);
        }
        this.loadingMoreMembersSubject.next(false);
      },
      // The toast says why; the button stays, so the same page can be asked again.
      error: () => this.loadingMoreMembersSubject.next(false),
    });
  }

  private fetchMembersPage(
    clubId: string,
    page: number,
    context = new HttpContext(),
  ): Observable<ClubMember[]> {
    return this.http.get<ClubMember[]>(`${this.apiUrl}/${clubId}/members`, {
      params: { page: String(page), size: String(MEMBERS_PAGE_SIZE) },
      context,
    });
  }

  loadPendingRequests(clubId: string): void {
    this.pending.load(
      (context) =>
        this.http.get<ClubMember[]>(`${this.apiUrl}/${clubId}/members/pending`, { context }),
      clubId,
    );
  }

  joinClub(clubId: string): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/${clubId}/join`, {}).pipe(
      tap(() => {
        this.crud.loadUserClubs();
        this.crud.refreshOpenClub(clubId);
      }),
    );
  }

  leaveClub(clubId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${clubId}/leave`).pipe(
      tap(() => {
        this.crud.loadUserClubs();
        this.crud.refreshOpenClub(clubId);
      }),
    );
  }

  approveMember(clubId: string, membershipId: string): Observable<void> {
    return this.http
      .post<void>(`${this.apiUrl}/${clubId}/members/${membershipId}/approve`, {})
      .pipe(
        tap(() => {
          this.refreshMembers(clubId);
          this.loadPendingRequests(clubId);
          this.crud.loadClubDetail(clubId);
        }),
      );
  }

  rejectMember(clubId: string, membershipId: string): Observable<void> {
    return this.http
      .delete<void>(`${this.apiUrl}/${clubId}/members/${membershipId}/reject`)
      .pipe(tap(() => this.loadPendingRequests(clubId)));
  }

  updateMemberRole(clubId: string, membershipId: string, role: ClubMemberRole): Observable<void> {
    return this.http
      .put<void>(`${this.apiUrl}/${clubId}/members/${membershipId}/role`, { role })
      .pipe(tap(() => this.refreshMembers(clubId)));
  }

  removeMember(clubId: string, membershipId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${clubId}/members/${membershipId}`).pipe(
      tap(() => {
        this.refreshMembers(clubId);
        this.crud.loadClubDetail(clubId);
      }),
    );
  }

  reset(): void {
    this.membersClubId = null;
    this.loadedPages = 0;
    this.hasMoreMembersSubject.next(false);
    this.members.reset();
    this.allMembersClubId = null;
    this.allMembers.reset();
    this.pending.reset();
  }
}
