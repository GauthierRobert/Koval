import { ChangeDetectionStrategy, Component, inject, Input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, map } from 'rxjs';
import {
  canManageClub,
  ClubDetail,
  ClubMember,
  ClubMemberRole,
  ClubService,
  isClubAdmin,
} from '../../../../../../services/club.service';
import { ErrorToastService } from '../../../../../../services/error-toast.service';
import { KeepFocusDirective } from '../../../../../shared/keep-focus/keep-focus.directive';
import { LoadErrorComponent } from '../../../../../shared/load-error/load-error.component';
import { ModalShellComponent } from '../../../../../shared/modal-shell/modal-shell.component';
import { SaveErrorComponent } from '../../../../../shared/save-error/save-error.component';
import { PendingRequestsComponent } from './pending-requests/pending-requests.component';
import { MemberMenuComponent } from './member-menu/member-menu.component';
import { ClubGroupsPanelComponent } from './club-groups-panel/club-groups-panel.component';

import { IconComponent } from '../../../../../shared/icon/icon.component';
import { DayPipe } from '../../../../../shared/format/when.pipes';

/** Show the search field once the list stops fitting on one screen. */
const SEARCH_THRESHOLD = 8;

@Component({
  selector: 'app-club-members-tab',
  standalone: true,
  imports: [
    IconComponent,
    CommonModule,
    FormsModule,
    TranslatePipe,
    KeepFocusDirective,
    LoadErrorComponent,
    ModalShellComponent,
    SaveErrorComponent,
    PendingRequestsComponent,
    ClubGroupsPanelComponent,
    MemberMenuComponent,
    DayPipe,
  ],
  templateUrl: './club-members-tab.component.html',
  styleUrl: './club-members-tab.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClubMembersTabComponent {
  @Input() club!: ClubDetail;

  private clubService = inject(ClubService);
  private toasts = inject(ErrorToastService);
  private translate = inject(TranslateService);
  readonly groups$ = this.clubService.groups$;
  readonly membersPhase$ = this.clubService.membersPhase$;
  readonly query$ = new BehaviorSubject('');

  readonly vm$ = combineLatest([
    this.clubService.members$,
    this.groups$,
    this.query$,
    this.clubService.hasMoreMembers$,
    this.clubService.loadingMoreMembers$,
  ]).pipe(
    map(([members, groups, query, hasMore, loadingMore]) => {
      const q = query.trim().toLowerCase();
      const visible = q
        ? members.filter(
            (m) =>
              (m.displayName || m.userId).toLowerCase().includes(q) ||
              (m.tags ?? []).some((t) => t.toLowerCase().includes(q)),
          )
        : members;
      return {
        total: members.length,
        members: visible,
        groups,
        showSearch: members.length > SEARCH_THRESHOLD || !!q,
        // Search filters the loaded members only; the next page stays reachable.
        hasMore,
        loadingMore,
      };
    }),
  );

  loadMembers(): void {
    this.clubService.loadMembers(this.club.id);
  }

  loadMore(): void {
    this.clubService.loadMoreMembers(this.club.id);
  }

  private readonly roleChangeInProgress = new Set<string>();
  readonly removing = signal(false);
  readonly removeError = signal<unknown>(null);
  readonly memberToRemove = signal<ClubMember | null>(null);

  get isAdmin(): boolean {
    return isClubAdmin(this.club?.currentMemberRole);
  }

  get isOwner(): boolean {
    return this.club?.currentMemberRole === 'OWNER';
  }

  get canManageGroups(): boolean {
    return canManageClub(this.club?.currentMemberRole);
  }

  get availableRoles(): ClubMemberRole[] {
    return this.isOwner ? ['ADMIN', 'COACH', 'MEMBER'] : ['COACH', 'MEMBER'];
  }

  addToGroup(groupId: string, userId: string): void {
    this.clubService.addMemberToGroup(this.club.id, groupId, userId).subscribe({ error: () => {} });
  }

  removeFromGroup(groupId: string, userId: string): void {
    this.clubService
      .removeMemberFromGroup(this.club.id, groupId, userId)
      .subscribe({ error: () => {} });
  }

  changeRole(member: ClubMember, role: ClubMemberRole): void {
    const id = member.membershipId;
    if (!id || role === member.role || this.roleChangeInProgress.has(id)) return;
    this.roleChangeInProgress.add(id);
    const done = () => this.roleChangeInProgress.delete(id);
    this.clubService.updateMemberRole(this.club.id, id, role).subscribe({
      next: () => {
        done();
        this.say('ROLE_CHANGED_TOAST', member, role);
      },
      error: done,
    });
  }

  private say(key: string, member: ClubMember, role?: ClubMemberRole): void {
    this.toasts.show(
      this.translate.instant(`CLUB_MEMBERS.${key}`, {
        name: member.displayName || member.userId,
        role: role && this.translate.instant(`MEMBERSHIPS.ROLE_${role}`),
      }),
      'success',
    );
  }

  /** Owners manage everyone but themselves; admins manage coaches and members. */
  canManageMember(memberRole: string): boolean {
    if (memberRole === 'OWNER') return false;
    if (this.isOwner) return true;
    return this.isAdmin && memberRole !== 'ADMIN';
  }

  requestRemove(member: ClubMember): void {
    if (!member.membershipId) return;
    this.removeError.set(null);
    this.memberToRemove.set(member);
  }

  confirmRemove(): void {
    const member = this.memberToRemove();
    if (!member?.membershipId || this.removing()) return;
    this.removing.set(true);
    this.removeError.set(null);
    this.clubService.removeMember(this.club.id, member.membershipId).subscribe({
      next: () => {
        this.removing.set(false);
        this.memberToRemove.set(null);
        this.say('REMOVED_TOAST', member);
      },
      error: (err: unknown) => {
        this.removing.set(false);
        this.removeError.set(err);
      },
    });
  }

  initial(name: string | undefined): string {
    return (name || '?').trim().charAt(0).toUpperCase();
  }
}
