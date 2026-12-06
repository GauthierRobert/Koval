import { ChangeDetectionStrategy, Component, inject, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, map } from 'rxjs';
import {
  canManageClub,
  ClubDetail,
  ClubGroup,
  ClubMember,
  ClubMemberRole,
  ClubService,
  isClubAdmin,
} from '../../../../../../services/club.service';
import { ModalShellComponent } from '../../../../../shared/modal-shell/modal-shell.component';
import { uiLocale } from '../../../../../../utils/locale.util';
import { PendingRequestsComponent } from './pending-requests/pending-requests.component';
import { ClubGroupsPanelComponent } from './club-groups-panel/club-groups-panel.component';

import { IconComponent } from '../../../../../shared/icon/icon.component';

/** One member row, with the group data it needs precomputed. */
interface MemberRow {
  member: ClubMember;
  groups: Array<{ name: string; id?: string }>;
  availableGroups: ClubGroup[];
}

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
    ModalShellComponent,
    PendingRequestsComponent,
    ClubGroupsPanelComponent,
  ],
  templateUrl: './club-members-tab.component.html',
  styleUrl: './club-members-tab.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClubMembersTabComponent {
  @Input() club!: ClubDetail;

  private clubService = inject(ClubService);
  readonly groups$ = this.clubService.groups$;
  readonly membersLoading$ = this.clubService.membersLoading$;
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
      const rows: MemberRow[] = visible.map((member) => ({
        member,
        groups: (member.tags ?? []).map((name) => ({
          name,
          id: groups.find((g) => g.name === name)?.id,
        })),
        availableGroups: groups.filter((g) => !g.memberIds.includes(member.userId)),
      }));
      return {
        total: members.length,
        rows,
        showSearch: members.length > SEARCH_THRESHOLD || !!q,
        // Search filters the loaded members only; the next page stays reachable.
        hasMore,
        loadingMore,
      };
    }),
  );

  loadMore(): void {
    this.clubService.loadMoreMembers(this.club.id);
  }

  roleChangeInProgress = new Set<string>();
  removeInProgress = false;
  memberToRemove: ClubMember | null = null;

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

  addToGroup(select: HTMLSelectElement, userId: string): void {
    const groupId = select.value;
    select.value = '';
    if (!groupId) return;
    this.clubService.addMemberToGroup(this.club.id, groupId, userId).subscribe({ error: () => {} });
  }

  removeFromGroup(groupId: string | undefined, userId: string): void {
    if (!groupId) return;
    this.clubService
      .removeMemberFromGroup(this.club.id, groupId, userId)
      .subscribe({ error: () => {} });
  }

  changeRole(membershipId: string | undefined, role: string): void {
    if (!membershipId || this.roleChangeInProgress.has(membershipId)) return;
    this.roleChangeInProgress.add(membershipId);
    this.clubService
      .updateMemberRole(this.club.id, membershipId, role as ClubMemberRole)
      .subscribe({
        next: () => this.roleChangeInProgress.delete(membershipId),
        error: () => this.roleChangeInProgress.delete(membershipId),
      });
  }

  /** Owners manage everyone but themselves; admins manage coaches and members. */
  canManageMember(memberRole: string): boolean {
    if (memberRole === 'OWNER') return false;
    if (this.isOwner) return true;
    return this.isAdmin && memberRole !== 'ADMIN';
  }

  requestRemove(member: ClubMember): void {
    if (!member.membershipId) return;
    this.memberToRemove = member;
  }

  cancelRemove(): void {
    if (this.removeInProgress) return;
    this.memberToRemove = null;
  }

  confirmRemove(): void {
    const member = this.memberToRemove;
    if (!member?.membershipId || this.removeInProgress) return;
    this.removeInProgress = true;
    const done = () => {
      this.removeInProgress = false;
      this.memberToRemove = null;
    };
    this.clubService
      .removeMember(this.club.id, member.membershipId)
      .subscribe({ next: done, error: done });
  }

  initial(name: string | undefined): string {
    return (name || '?').trim().charAt(0).toUpperCase();
  }

  formatDate(dateStr: string | undefined): string {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleDateString(uiLocale(), {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }
}
