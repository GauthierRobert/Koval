import { ChangeDetectionStrategy, Component, inject, Input, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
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

@Component({
  selector: 'app-club-members-tab',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, ModalShellComponent],
  templateUrl: './club-members-tab.component.html',
  styleUrl: './club-members-tab.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClubMembersTabComponent implements OnInit {
  @Input() club!: ClubDetail;

  private clubService = inject(ClubService);
  members$ = this.clubService.members$;
  pending$ = this.clubService.pending$;
  tags$ = this.clubService.groups$;

  newTagName = '';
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

  ngOnInit(): void {
    if (this.isAdmin) {
      this.clubService.loadPendingRequests(this.club.id);
    }
  }

  approve(membershipId: string | undefined): void {
    if (!membershipId) return;
    this.clubService.approveMember(this.club.id, membershipId).subscribe({ error: () => {} });
  }

  reject(membershipId: string | undefined): void {
    if (!membershipId) return;
    this.clubService.rejectMember(this.club.id, membershipId).subscribe({ error: () => {} });
  }

  createTag(): void {
    const name = this.newTagName.trim();
    if (!name) return;
    this.clubService.createGroup(this.club.id, name).subscribe({
      next: () => {
        this.newTagName = '';
      },
      error: () => {},
    });
  }

  deleteTag(groupId: string): void {
    this.clubService.deleteGroup(this.club.id, groupId).subscribe({ error: () => {} });
  }

  addToTag(groupId: string, userId: string): void {
    if (!groupId) return;
    this.clubService.addMemberToGroup(this.club.id, groupId, userId).subscribe({ error: () => {} });
  }

  removeFromTag(groupId: string | undefined, userId: string): void {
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

  canChangeRole(memberRole: string): boolean {
    if (memberRole === 'OWNER') return false;
    if (this.isOwner) return true;
    if (this.isAdmin && memberRole !== 'ADMIN') return true;
    return false;
  }

  canRemoveMember(memberRole: string): boolean {
    if (memberRole === 'OWNER') return false;
    if (this.isOwner) return true;
    if (this.isAdmin && memberRole !== 'ADMIN') return true;
    return false;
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
    this.clubService.removeMember(this.club.id, member.membershipId).subscribe({
      next: () => {
        this.removeInProgress = false;
        this.memberToRemove = null;
      },
      error: () => {
        this.removeInProgress = false;
        this.memberToRemove = null;
      },
    });
  }

  getAvailableRoles(): string[] {
    if (this.isOwner) return ['ADMIN', 'COACH', 'MEMBER'];
    return ['COACH', 'MEMBER'];
  }

  getAvailableTags(member: { userId: string }, allGroups: ClubGroup[]): ClubGroup[] {
    return allGroups.filter((g) => !g.memberIds.includes(member.userId));
  }

  getTagIdByName(name: string, allGroups: ClubGroup[]): string | undefined {
    return allGroups.find((g) => g.name === name)?.id;
  }

  getRoleBadgeClass(role: string): string {
    if (role === 'OWNER') return 'badge-owner';
    if (role === 'ADMIN') return 'badge-admin';
    if (role === 'COACH') return 'badge-coach';
    return 'badge-member';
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
