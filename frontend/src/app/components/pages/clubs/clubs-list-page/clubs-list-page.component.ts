import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, map, shareReplay } from 'rxjs';
import { ClubService, ClubSummary } from '../../../../services/club.service';
import { SkeletonComponent } from '../../../shared/skeleton/skeleton.component';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';

import { ConfirmDialogService } from '../../../shared/confirm-dialog/confirm-dialog.service';
import { IconComponent } from '../../../shared/icon/icon.component';
import { CalendarService } from '../../../../services/calendar.service';
import { dateOffsetKey } from '../../../../utils/date.utils';
import { CreateClubModalComponent } from './create-club-modal/create-club-modal.component';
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
    ModalShellComponent,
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

  readonly userClubs$ = this.clubService.userClubs$;
  readonly userClubsLoading$ = this.clubService.userClubsLoading$;
  private readonly publicClubsRaw$ = new BehaviorSubject<ClubSummary[] | null>(null);
  readonly query$ = new BehaviorSubject('');

  /** Public clubs the user is not already in, filtered by the search box. */
  readonly discover$ = combineLatest([this.publicClubsRaw$, this.userClubs$, this.query$]).pipe(
    map(([clubs, mine, query]) => {
      if (clubs === null) return null;
      const myIds = new Set(mine.map((c) => c.id));
      const q = query.trim().toLowerCase();
      return clubs
        .filter((c) => !myIds.has(c.id))
        .filter(
          (c) =>
            !q ||
            c.name.toLowerCase().includes(q) ||
            (c.location ?? '').toLowerCase().includes(q) ||
            (c.description ?? '').toLowerCase().includes(q),
        );
    }),
  );

  /** Next upcoming session of each club, from the calendar feed (one request for all clubs). */
  readonly nextSessions$ = this.calendarService
    .getClubSessionsForCalendar(dateOffsetKey(0), dateOffsetKey(NEXT_SESSION_DAYS))
    .pipe(
      map((sessions) => nextSessionByClub(sessions, new Date())),
      shareReplay({ bufferSize: 1, refCount: true }),
    );

  readonly isFormOpen = signal(false);
  isCodeOpen = false;
  inviteInput = '';

  readonly joiningClubId$ = new BehaviorSubject<string | null>(null);
  readonly leavingClubId$ = new BehaviorSubject<string | null>(null);

  ngOnInit(): void {
    this.clubService.loadUserClubs();
    this.loadPublicClubs();
  }

  loadPublicClubs(): void {
    this.clubService.browsePublicClubs(0).subscribe((clubs) => this.publicClubsRaw$.next(clubs));
  }

  onCreated(club: ClubSummary): void {
    this.isFormOpen.set(false);
    this.router.navigate(['/clubs', club.id]);
  }

  openCode(): void {
    this.inviteInput = '';
    this.isCodeOpen = true;
  }

  /** Accepts a bare code or a full invite link (`…/clubs/join/CODE`). */
  redeemCode(): void {
    const code = this.parseInviteCode(this.inviteInput);
    if (!code) return;
    this.isCodeOpen = false;
    this.router.navigate(['/clubs/join', code]);
  }

  parseInviteCode(raw: string): string {
    const trimmed = raw.trim();
    const fromLink = trimmed.match(/\/clubs\/join\/([^/?#\s]+)/);
    return (fromLink ? fromLink[1] : trimmed).replace(/\s+/g, '');
  }

  join(clubId: string, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.joiningClubId$.next(clubId);
    this.clubService.joinClub(clubId).subscribe({
      next: () => {
        this.joiningClubId$.next(null);
        this.loadPublicClubs();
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
      next: () => {
        this.leavingClubId$.next(null);
        this.loadPublicClubs();
      },
      error: () => this.leavingClubId$.next(null),
    });
  }

  readonly badge = membershipBadge;

  initial(name: string): string {
    return name.trim().charAt(0).toUpperCase();
  }
}
