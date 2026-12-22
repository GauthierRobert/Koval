import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  map,
  of,
  shareReplay,
  startWith,
  Subject,
  switchMap,
} from 'rxjs';
import { ClubService, ClubSummary } from '../../../../services/club.service';
import { SkeletonComponent } from '../../../shared/skeleton/skeleton.component';
import { KeepFocusDirective } from '../../../shared/keep-focus/keep-focus.directive';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';

import { ErrorToastService } from '../../../../services/error-toast.service';
import { ConfirmDialogService } from '../../../shared/confirm-dialog/confirm-dialog.service';
import { IconComponent } from '../../../shared/icon/icon.component';
import { CalendarService } from '../../../../services/calendar.service';
import { dateOffsetKey } from '../../../../utils/date.utils';
import { loadState } from '../../../../utils/load-state.util';
import { CreateClubModalComponent } from './create-club-modal/create-club-modal.component';
import { JoinCodeModalComponent } from './join-code-modal/join-code-modal.component';
import { membershipBadge } from './membership-badge.util';
import { MyClubCardComponent } from './my-club-card/my-club-card.component';
import { nextSessionByClub } from './next-session.util';

/** How far ahead the club cards look for the next session. */
const NEXT_SESSION_DAYS = 21;

@Component({
  selector: 'app-clubs-list-page',
  standalone: true,
  imports: [
    IconComponent,
    CommonModule,
    FormsModule,
    RouterModule,
    TranslatePipe,
    SkeletonComponent,
    JoinCodeModalComponent,
    KeepFocusDirective,
    LoadErrorComponent,
    EmptyStateComponent,
    CreateClubModalComponent,
    MyClubCardComponent,
  ],
  templateUrl: './clubs-list-page.component.html',
  styleUrl: './clubs-list-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClubsListPageComponent implements OnInit {
  private clubService = inject(ClubService);
  private router = inject(Router);
  private calendarService = inject(CalendarService);
  private confirmDialog = inject(ConfirmDialogService);
  private translate = inject(TranslateService);
  private toasts = inject(ErrorToastService);

  readonly userClubs$ = this.clubService.userClubs$;
  readonly userClubsPhase$ = this.clubService.userClubsPhase$;
  private readonly reloadPublic$ = new Subject<void>();
  private readonly publicClubs$ = loadState(
    () => this.clubService.browsePublicClubs(0),
    this.reloadPublic$,
  ).pipe(shareReplay({ bufferSize: 1, refCount: true }));
  readonly query$ = new BehaviorSubject('');

  /** Public clubs the user is not already in, filtered by the search box. */
  readonly discover$ = combineLatest([this.publicClubs$, this.userClubs$, this.query$]).pipe(
    map(([state, mine, query]) => {
      if (state.status !== 'ready') return { status: state.status, clubs: [] };
      const myIds = new Set(mine.map((c) => c.id));
      const q = query.trim().toLowerCase();
      const clubs = state.data
        .filter((c) => !myIds.has(c.id))
        .filter(
          (c) =>
            !q ||
            c.name.toLowerCase().includes(q) ||
            (c.location ?? '').toLowerCase().includes(q) ||
            (c.description ?? '').toLowerCase().includes(q),
        );
      return { status: state.status, clubs };
    }),
  );

  private readonly joined$ = new Subject<void>();
  /** Next upcoming session of each club, from the calendar feed (one request for all clubs). */
  readonly nextSessions$ = this.joined$.pipe(
    startWith(undefined),
    switchMap(() =>
      this.calendarService
        .getClubSessionsForCalendar(dateOffsetKey(0), dateOffsetKey(NEXT_SESSION_DAYS))
        .pipe(
          map((sessions) => nextSessionByClub(sessions, new Date())),
          // Unknown is not "nothing planned": without an answer the cards leave the line out.
          catchError(() => of(null)),
        ),
    ),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  readonly isFormOpen = signal(false);
  readonly isCodeOpen = signal(false);

  readonly joiningClubId$ = new BehaviorSubject<string | null>(null);
  readonly leavingClubId$ = new BehaviorSubject<string | null>(null);

  ngOnInit(): void {
    this.loadUserClubs();
  }

  loadUserClubs(): void {
    this.clubService.loadUserClubs();
  }

  loadPublicClubs(): void {
    this.reloadPublic$.next();
  }

  onCreated(club: ClubSummary): void {
    this.isFormOpen.set(false);
    this.openClub(club.id);
  }

  openClub(id: string): void {
    this.router.navigate(['/clubs', id]);
  }

  join(club: ClubSummary, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.joiningClubId$.next(club.id);
    this.clubService.joinClub(club.id).subscribe({
      next: () => {
        this.joiningClubId$.next(null);
        this.joined$.next();
        // The club moves up to "Your clubs", often off the screen: say it, and lead there.
        this.toasts.showWithAction(
          this.translate.instant('CLUB_DETAIL.JOINED_TOAST', { name: club.name }),
          {
            label: this.translate.instant('CLUBS_LIST.OPEN_CLUB'),
            onClick: () => this.openClub(club.id),
          },
        );
      },
      error: () => this.joiningClubId$.next(null),
    });
  }

  async leave(club: ClubSummary): Promise<void> {
    if (membershipBadge(club.membershipStatus) !== 'PENDING') {
      const confirmed = await this.confirmDialog.ask({
        title: this.translate.instant('CLUB_DETAIL.LEAVE_CONFIRM_TITLE', { name: club.name }),
        message: this.translate.instant(
          club.visibility === 'PRIVATE'
            ? 'CLUB_DETAIL.LEAVE_CONFIRM_PRIVATE'
            : 'CLUB_DETAIL.LEAVE_CONFIRM',
        ),
        confirmLabel: this.translate.instant('CLUB_DETAIL.BTN_LEAVE'),
        danger: true,
      });
      if (!confirmed) return;
    }
    this.leavingClubId$.next(club.id);
    this.clubService.leaveClub(club.id).subscribe({
      next: () => this.leavingClubId$.next(null),
      error: () => this.leavingClubId$.next(null),
    });
  }

  readonly badge = membershipBadge;

  initial(name: string): string {
    return name.trim().charAt(0).toUpperCase();
  }
}
