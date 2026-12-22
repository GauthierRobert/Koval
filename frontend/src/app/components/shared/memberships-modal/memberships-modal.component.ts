import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { combineLatest, finalize, forkJoin, Observable, of, Subject } from 'rxjs';
import { catchError, map, startWith, switchMap } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ClubGroup, ClubService, ClubSummary } from '../../../services/club.service';
import { Group, GroupService } from '../../../services/group.service';
import { CoachService } from '../../../services/coach.service';
import { AuthService } from '../../../services/auth.service';
import { ErrorToastService } from '../../../services/error-toast.service';
import { failureMessage, isServerDown } from '../../../utils/failure-message.util';
import { Loadable, LoadPhase } from '../../../utils/loadable.util';
import { ConfirmDialogService } from '../confirm-dialog/confirm-dialog.service';
import { LoadErrorComponent } from '../load-error/load-error.component';
import { ModalShellComponent } from '../modal-shell/modal-shell.component';
import { SaveErrorComponent } from '../save-error/save-error.component';
import { inviteCodeFrom } from './invite-code.util';

interface ClubWithGroups {
  club: ClubSummary;
  /** Null when the groups of this club could not be loaded. */
  groups: { group: ClubGroup; isMember: boolean }[] | null;
}

interface ClubsView {
  phase: LoadPhase;
  clubs: ClubWithGroups[];
}

@Component({
  selector: 'app-memberships-modal',
  standalone: true,
  imports: [
    AsyncPipe,
    FormsModule,
    TranslatePipe,
    ModalShellComponent,
    LoadErrorComponent,
    SaveErrorComponent,
  ],
  templateUrl: './memberships-modal.component.html',
  styleUrl: './memberships-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MembershipsModalComponent implements OnInit {
  readonly closed = output<void>();

  private readonly clubService = inject(ClubService);
  private readonly groupService = inject(GroupService);
  private readonly coachService = inject(CoachService);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly translate = inject(TranslateService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly router = inject(Router);
  private readonly toasts = inject(ErrorToastService);
  private readonly codeInput = viewChild<ElementRef<HTMLInputElement>>('codeInput');

  private readonly userId = this.authService.currentUser?.id ?? '';
  readonly isCoach = this.authService.currentUser?.role === 'COACH';

  readonly inviteCode = signal('');
  readonly joining = signal(false);
  /** Translation key of the success line, naming what was joined. */
  readonly joinedKey = signal<string | null>(null);
  /** Translation key of what is wrong with the code itself. */
  readonly codeErrorKey = signal<string | null>(null);
  /** The server did not answer: nothing is wrong with the code. */
  readonly joinFailure = signal<unknown>(null);

  private readonly clubGroupsChanged$ = new Subject<void>();
  readonly clubsView$: Observable<ClubsView> = combineLatest([
    this.clubService.userClubsPhase$,
    this.clubService.userClubs$,
    this.clubGroupsChanged$.pipe(startWith(undefined)),
  ]).pipe(
    switchMap(([phase, clubs]) =>
      phase === 'ready'
        ? this.withGroups(clubs).pipe(map((list): ClubsView => ({ phase, clubs: list })))
        : of<ClubsView>({ phase, clubs: [] }),
    ),
    startWith<ClubsView>({ phase: 'loading', clubs: [] }),
  );

  private readonly coachGroups = new Loadable<Group[]>([]);
  /** Groups the user trains in. A coach also gets the groups they own: managed on /groups. */
  readonly coachGroupsView$ = combineLatest({
    phase: this.coachGroups.phase$,
    groups: this.coachGroups.value$.pipe(
      map((groups) => groups.filter((g) => g.coachId !== this.userId)),
    ),
  });

  ngOnInit(): void {
    this.loadClubs();
    this.loadCoachGroups();
  }

  loadClubs(): void {
    this.clubService.loadUserClubs();
  }

  loadCoachGroups(): void {
    this.coachGroups.load((context) => this.groupService.getGroups(context));
  }

  reloadClubGroups(): void {
    this.clubGroupsChanged$.next();
  }

  private withGroups(clubs: ClubSummary[]): Observable<ClubWithGroups[]> {
    if (clubs.length === 0) return of([]);
    return forkJoin(
      clubs.map((club) =>
        this.clubService.getClubGroups(club.id).pipe(
          map((groups) =>
            groups.map((group) => ({ group, isMember: !!group.memberIds?.includes(this.userId) })),
          ),
          catchError(() => of(null)),
          map((groups): ClubWithGroups => ({ club, groups })),
        ),
      ),
    );
  }

  redeemCode(): void {
    if (this.joining()) return;
    const code = inviteCodeFrom(this.inviteCode());
    this.joinedKey.set(null);
    this.joinFailure.set(null);
    this.codeErrorKey.set(code ? null : 'MEMBERSHIPS.CODE_REQUIRED');
    if (!code) {
      this.codeInput()?.nativeElement.focus();
      return;
    }
    this.joining.set(true);
    this.coachService
      .redeemInviteCode(code)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.joining.set(false)),
      )
      .subscribe({
        next: ({ type }) => {
          this.joinedKey.set(
            type === 'CLUB' ? 'MEMBERSHIPS.JOINED_CLUB' : 'MEMBERSHIPS.JOINED_GROUP',
          );
          this.inviteCode.set('');
          this.authService.refreshUser();
          this.loadClubs();
          this.loadCoachGroups();
        },
        error: (error: unknown) => {
          if (isServerDown(error)) {
            this.joinFailure.set(error);
            return;
          }
          // Said under the field, in the user's language: not a second time in a toast.
          this.toasts.dismissMessage(failureMessage(error, this.translate));
          this.codeErrorKey.set('MEMBERSHIPS.CODE_REFUSED');
          this.codeInput()?.nativeElement.focus();
        },
      });
  }

  onCodeInput(value: string): void {
    this.inviteCode.set(value);
    this.codeErrorKey.set(null);
    this.joinFailure.set(null);
  }

  findClub(): void {
    this.closed.emit();
    void this.router.navigateByUrl('/clubs');
  }

  async leaveClub(clubId: string, name: string): Promise<void> {
    if (!(await this.confirmLeave(name, 'MEMBERSHIPS.LEAVE_CLUB_MESSAGE'))) return;
    this.run(this.clubService.leaveClub(clubId), () => this.loadClubs());
  }

  joinClubGroup(clubId: string, groupId: string): void {
    this.run(this.clubService.joinGroupSelf(clubId, groupId), () => this.reloadClubGroups());
  }

  leaveClubGroup(clubId: string, groupId: string): void {
    this.run(this.clubService.leaveGroupSelf(clubId, groupId), () => this.reloadClubGroups());
  }

  async leaveCoachGroup(groupId: string, name: string): Promise<void> {
    if (!(await this.confirmLeave(name, 'MEMBERSHIPS.LEAVE_GROUP_MESSAGE'))) return;
    this.run(this.groupService.leaveGroup(groupId), () => {
      this.loadCoachGroups();
      this.authService.refreshUser();
    });
  }

  /** A failure is reported by the error toast; the list keeps showing what is true. */
  private run(request$: Observable<unknown>, done: () => void): void {
    request$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: done, error: () => undefined });
  }

  /** Coming back needs an invitation (or the club's approval): ask before leaving. */
  private confirmLeave(name: string, messageKey: string): Promise<boolean> {
    return this.confirmDialog.ask({
      title: this.translate.instant('MEMBERSHIPS.LEAVE_TITLE', { name }) as string,
      message: this.translate.instant(messageKey) as string,
      confirmLabel: this.translate.instant('MEMBERSHIPS.BTN_LEAVE') as string,
      danger: true,
    });
  }

  isOwner(club: ClubSummary): boolean {
    return !!club.membershipStatus?.includes('OWNER');
  }

  roleKey(club: ClubSummary): string {
    const status = club.membershipStatus ?? '';
    const role = ['OWNER', 'ADMIN', 'COACH'].find((r) => status.includes(r)) ?? 'MEMBER';
    return `MEMBERSHIPS.ROLE_${role}`;
  }
}
