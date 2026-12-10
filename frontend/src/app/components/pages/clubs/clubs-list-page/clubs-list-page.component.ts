import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, map } from 'rxjs';
import {
  ClubService,
  ClubSummary,
  ClubVisibility,
  CreateClubData,
} from '../../../../services/club.service';
import { SkeletonComponent } from '../../../shared/skeleton/skeleton.component';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';

import { IconComponent } from '../../../shared/icon/icon.component';

/** Role/status shown on a club card, derived from `membershipStatus` (e.g. `ACTIVE_OWNER`). */
type MembershipBadge = 'OWNER' | 'ADMIN' | 'COACH' | 'MEMBER' | 'PENDING' | null;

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
  ],
  templateUrl: './clubs-list-page.component.html',
  styleUrl: './clubs-list-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClubsListPageComponent implements OnInit {
  private clubService = inject(ClubService);
  private router = inject(Router);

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

  readonly isFormOpen = signal(false);
  form: Partial<CreateClubData> = this.emptyForm();
  isCodeOpen = false;
  inviteInput = '';

  readonly isSavingClub$ = new BehaviorSubject(false);
  readonly joiningClubId$ = new BehaviorSubject<string | null>(null);
  readonly leavingClubId$ = new BehaviorSubject<string | null>(null);

  readonly visibilityOptions: Array<{ value: ClubVisibility; label: string; hint: string }> = [
    {
      value: 'PUBLIC',
      label: 'CLUBS_LIST.VIS_PUBLIC',
      hint: 'CLUBS_LIST.VISIBILITY_PUBLIC_HINT',
    },
    {
      value: 'PRIVATE',
      label: 'CLUBS_LIST.VIS_PRIVATE',
      hint: 'CLUBS_LIST.VISIBILITY_PRIVATE_HINT',
    },
  ];

  ngOnInit(): void {
    this.clubService.loadUserClubs();
    this.loadPublicClubs();
  }

  loadPublicClubs(): void {
    this.clubService.browsePublicClubs(0).subscribe((clubs) => this.publicClubsRaw$.next(clubs));
  }

  openCreate(): void {
    this.form = this.emptyForm();
    this.isFormOpen.set(true);
  }

  closeForm(): void {
    this.isFormOpen.set(false);
  }

  save(): void {
    if (!this.form.name?.trim() || this.isSavingClub$.value) return;
    this.isSavingClub$.next(true);
    this.clubService.createClub(this.form as CreateClubData).subscribe({
      next: (club) => {
        this.isSavingClub$.next(false);
        this.isFormOpen.set(false);
        this.router.navigate(['/clubs', club.id]);
      },
      error: () => this.isSavingClub$.next(false),
    });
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

  leave(clubId: string, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.leavingClubId$.next(clubId);
    this.clubService.leaveClub(clubId).subscribe({
      next: () => {
        this.leavingClubId$.next(null);
        this.loadPublicClubs();
      },
      error: () => this.leavingClubId$.next(null),
    });
  }

  badge(status: string | undefined): MembershipBadge {
    if (!status) return null;
    if (status.startsWith('PENDING')) return 'PENDING';
    if (status.endsWith('_OWNER')) return 'OWNER';
    if (status.endsWith('_ADMIN')) return 'ADMIN';
    if (status.endsWith('_COACH')) return 'COACH';
    return 'MEMBER';
  }

  initial(name: string): string {
    return name.trim().charAt(0).toUpperCase();
  }

  private emptyForm(): Partial<CreateClubData> {
    return { visibility: 'PUBLIC' };
  }
}
