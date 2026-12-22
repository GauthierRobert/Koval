import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { BehaviorSubject, Observable, Subscription } from 'rxjs';
import { tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { pageShowsNotFound, SILENT_ERRORS } from '../../interceptors/error.interceptor';
import { ClubDetail, ClubSummary, CreateClubData, MyClubRoleEntry } from '../../models/club.model';
import { Loadable } from '../../utils/loadable.util';
import { AuthService } from '../auth.service';

/** Why a club could not be opened: it is gone (or not for this user), or the request failed. */
export type ClubLoadFailure = 'missing' | 'unreachable';

@Injectable({ providedIn: 'root' })
export class ClubCrudService {
  private readonly apiUrl = `${environment.apiUrl}/api/clubs`;
  private http = inject(HttpClient);
  private authService = inject(AuthService);

  private readonly userClubs = new Loadable<ClubSummary[]>([]);
  readonly userClubs$ = this.userClubs.value$;
  readonly userClubsPhase$ = this.userClubs.phase$;
  readonly userClubsLoading$ = this.userClubs.loading$;
  /** The user's clubs could not be loaded: an empty `userClubs$` then says nothing. */
  readonly userClubsFailed$ = this.userClubs.failed$;

  private selectedClubSubject = new BehaviorSubject<ClubDetail | null>(null);
  selectedClub$ = this.selectedClubSubject.asObservable();
  private readonly selectedClubFailureSubject = new BehaviorSubject<ClubLoadFailure | null>(null);
  readonly selectedClubFailure$ = this.selectedClubFailureSubject.asObservable();
  private selectedClubRequest: Subscription | null = null;

  private myClubRolesSubject = new BehaviorSubject<MyClubRoleEntry[]>([]);
  myClubRoles$ = this.myClubRolesSubject.asObservable();

  private myClubRolesLoaded = false;

  constructor() {
    this.authService.user$.subscribe((u) => {
      if (!u) {
        this.myClubRolesLoaded = false;
        this.myClubRolesSubject.next([]);
        this.userClubs.reset();
      }
    });
  }

  /** The shell and a page asking at once share one GET. */
  loadUserClubs(): void {
    if (this.userClubs.inFlight) return;
    this.userClubs.load((context) => this.http.get<ClubSummary[]>(this.apiUrl, { context }));
  }

  /** Errors are quiet: the list of clubs says itself that they could not be loaded. */
  browsePublicClubs(page = 0): Observable<ClubSummary[]> {
    return this.http.get<ClubSummary[]>(`${this.apiUrl}/public`, {
      params: { page: page.toString(), size: '20' },
      context: new HttpContext().set(SILENT_ERRORS, true),
    });
  }

  createClub(data: CreateClubData): Observable<ClubSummary> {
    return this.http.post<ClubSummary>(this.apiUrl, data).pipe(tap(() => this.loadUserClubs()));
  }

  /** Opens a club. A refresh of the open club keeps it on screen, whatever the answer. */
  loadClubDetail(id: string): void {
    this.selectedClubRequest?.unsubscribe();
    const refresh = this.selectedClubSubject.value?.id === id;
    if (!refresh) this.selectedClubSubject.next(null);
    this.selectedClubFailureSubject.next(null);
    this.selectedClubRequest = this.http
      .get<ClubDetail>(`${this.apiUrl}/${id}`, {
        context: new HttpContext().set(SILENT_ERRORS, !refresh),
      })
      .subscribe({
        next: (club) => this.selectedClubSubject.next(club),
        error: (err: HttpErrorResponse) => {
          if (refresh) return;
          const missing = err.status === 404 || err.status === 403;
          this.selectedClubFailureSubject.next(missing ? 'missing' : 'unreachable');
        },
      });
  }

  /** After joining or leaving from a list there is no open club to refresh. */
  refreshOpenClub(id: string): void {
    if (this.selectedClubSubject.value?.id === id) this.loadClubDetail(id);
  }

  getClubDetail(id: string): Observable<ClubDetail> {
    return this.http.get<ClubDetail>(`${this.apiUrl}/${id}`, { context: pageShowsNotFound() });
  }

  loadMyClubRoles(force = false): void {
    if (this.myClubRolesLoaded && !force) return;
    this.myClubRolesLoaded = true;
    // Only used to filter and colour: a screen without the roles still works, without a message.
    const context = new HttpContext().set(SILENT_ERRORS, true);
    this.http.get<MyClubRoleEntry[]>(`${this.apiUrl}/my-roles`, { context }).subscribe({
      next: (roles) => this.myClubRolesSubject.next(roles),
      // Asked again by the next screen that needs the roles.
      error: () => (this.myClubRolesLoaded = false),
    });
  }

  resetSelected(): void {
    this.selectedClubRequest?.unsubscribe();
    this.selectedClubSubject.next(null);
    this.selectedClubFailureSubject.next(null);
  }
}
