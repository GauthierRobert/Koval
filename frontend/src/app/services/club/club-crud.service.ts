import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { BehaviorSubject, Observable, of, Subscription } from 'rxjs';
import { catchError, finalize, tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { ClubDetail, ClubSummary, CreateClubData, MyClubRoleEntry } from '../../models/club.model';
import { AuthService } from '../auth.service';

@Injectable({ providedIn: 'root' })
export class ClubCrudService {
  private readonly apiUrl = `${environment.apiUrl}/api/clubs`;
  private http = inject(HttpClient);
  private authService = inject(AuthService);

  private userClubsSubject = new BehaviorSubject<ClubSummary[]>([]);
  userClubs$ = this.userClubsSubject.asObservable();

  private userClubsLoadingSubject = new BehaviorSubject<boolean>(true);
  userClubsLoading$ = this.userClubsLoadingSubject.asObservable();

  private selectedClubSubject = new BehaviorSubject<ClubDetail | null>(null);
  selectedClub$ = this.selectedClubSubject.asObservable();

  private myClubRolesSubject = new BehaviorSubject<MyClubRoleEntry[]>([]);
  myClubRoles$ = this.myClubRolesSubject.asObservable();

  private myClubRolesLoaded = false;

  constructor() {
    this.authService.user$.subscribe((u) => {
      if (!u) {
        this.myClubRolesLoaded = false;
        this.myClubRolesSubject.next([]);
      }
    });
  }

  /** Request in flight, shared so the shell and a page asking at once trigger one GET. */
  private userClubsRequest: Subscription | null = null;

  loadUserClubs(): void {
    if (this.userClubsRequest) return;
    this.userClubsLoadingSubject.next(true);
    this.userClubsRequest = this.http
      .get<ClubSummary[]>(this.apiUrl)
      .pipe(
        catchError(() => of([] as ClubSummary[])),
        finalize(() => (this.userClubsRequest = null)),
      )
      .subscribe((clubs) => {
        this.userClubsSubject.next(clubs);
        this.userClubsLoadingSubject.next(false);
      });
  }

  browsePublicClubs(page = 0): Observable<ClubSummary[]> {
    return this.http
      .get<ClubSummary[]>(`${this.apiUrl}/public`, {
        params: { page: page.toString(), size: '20' },
      })
      .pipe(catchError(() => of([] as ClubSummary[])));
  }

  createClub(data: CreateClubData): Observable<ClubSummary> {
    return this.http.post<ClubSummary>(this.apiUrl, data).pipe(tap(() => this.loadUserClubs()));
  }

  loadClubDetail(id: string): void {
    this.selectedClubSubject.next(null);
    this.http
      .get<ClubDetail>(`${this.apiUrl}/${id}`)
      .pipe(catchError(() => of(null as ClubDetail | null)))
      .subscribe((club) => this.selectedClubSubject.next(club));
  }

  getClubDetail(id: string): Observable<ClubDetail | null> {
    return this.http
      .get<ClubDetail>(`${this.apiUrl}/${id}`)
      .pipe(catchError(() => of(null as ClubDetail | null)));
  }

  loadMyClubRoles(force = false): void {
    if (this.myClubRolesLoaded && !force) return;
    this.myClubRolesLoaded = true;
    this.http
      .get<MyClubRoleEntry[]>(`${this.apiUrl}/my-roles`)
      .pipe(catchError(() => of([] as MyClubRoleEntry[])))
      .subscribe((roles) => this.myClubRolesSubject.next(roles));
  }

  resetSelected(): void {
    this.selectedClubSubject.next(null);
  }
}
