import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateService, TranslatePipe } from '@ngx-translate/core';
import {
  ClubGroup,
  ClubMember,
  ClubTrainingSession,
  GroupLinkedTraining,
  getEffectiveLinkedTrainings,
} from '../../../services/club.service';
import { formatDuration } from '../format/format.utils';
import { SportIconComponent } from '../sport-icon/sport-icon.component';
import { SessionCardDetailsComponent } from './session-card-details/session-card-details.component';
import { SessionToolsMenuComponent } from './session-tools-menu/session-tools-menu.component';
import { isSessionPast, mayJoinSession, openToAllText } from './session-access.util';
import { TimeOfDayPipe } from '../format/when.pipes';

import { IconComponent } from '../icon/icon.component';

/**
 * One club session as an agenda row: time, identity, attendance and the join/leave action.
 * Clicking the row expands the meeting point, description, attendees, workout and route.
 */
@Component({
  selector: 'app-session-card',
  standalone: true,
  imports: [
    IconComponent,
    CommonModule,
    TimeOfDayPipe,
    TranslatePipe,
    SportIconComponent,
    SessionCardDetailsComponent,
    SessionToolsMenuComponent,
  ],
  templateUrl: './session-card.component.html',
  styleUrl: './session-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionCardComponent {
  @Input() session!: ClubTrainingSession;
  @Input() members: ClubMember[] = [];
  @Input() currentUserId: string | null = null;
  @Input() clubGroups: ClubGroup[] = [];
  @Input() clubId = '';
  @Input() isCoach = false;
  @Input() canCreate = false;
  /** Visitors of a public club read its agenda; signing up is for members. */
  @Input() isMember = true;
  /** Joining or leaving is on its way to the server. */
  @Input() busy = false;
  /** A copy of it is on its way to next week. */
  @Input() copying = false;

  @Output() join = new EventEmitter<ClubTrainingSession>();
  @Output() leave = new EventEmitter<ClubTrainingSession>();
  @Output() edit = new EventEmitter<ClubTrainingSession>();
  @Output() cancelSession = new EventEmitter<ClubTrainingSession>();
  @Output() duplicateSession = new EventEmitter<ClubTrainingSession>();
  @Output() linkTraining = new EventEmitter<ClubTrainingSession>();
  @Output() unlinkTraining = new EventEmitter<{
    session: ClubTrainingSession;
    glt: GroupLinkedTraining;
  }>();
  @Output() toggleDetail = new EventEmitter<ClubTrainingSession>();
  @Output() navigateToTraining = new EventEmitter<string>();
  @Output() downloadGpx = new EventEmitter<ClubTrainingSession>();
  @Output() shareGpx = new EventEmitter<ClubTrainingSession>();

  expanded = false;

  private translate = inject(TranslateService);

  // --- Status ---

  isParticipant(): boolean {
    return !!this.currentUserId && this.session.participantIds.includes(this.currentUserId);
  }

  isFull(): boolean {
    return (
      this.session.maxParticipants != null &&
      this.session.participantIds.length >= this.session.maxParticipants
    );
  }

  isOnWaitingList(): boolean {
    return (
      !!this.currentUserId &&
      !!this.session.waitingList?.some((e) => e.userId === this.currentUserId)
    );
  }

  isCancelled(): boolean {
    return !!this.session.cancelled;
  }

  isPast(): boolean {
    return isSessionPast(this.session);
  }

  canJoin(): boolean {
    return mayJoinSession(this.session, this.clubGroups, this.currentUserId);
  }

  getCannotJoinReason(): string {
    if (!this.session.clubGroupId) return '';
    const group = this.getGroupName(this.session.clubGroupId);
    return this.translate.instant(
      this.session.openToAll
        ? 'CLUB_SESSIONS.TOOLTIP_NOT_OPEN_YET'
        : 'CLUB_SESSIONS.TOOLTIP_RESTRICTED_TO_GROUP',
      { group },
    );
  }

  getOpenToAllLabel(): string {
    const text = openToAllText(this.session);
    return text ? this.translate.instant(text.key, text.params) : '';
  }

  getWaitingListPosition(): number {
    const idx = this.session.waitingList?.findIndex((e) => e.userId === this.currentUserId) ?? -1;
    return idx + 1;
  }

  // --- Display ---

  formatDuration(): string {
    const minutes = this.session.durationMinutes;
    return minutes ? formatDuration(minutes * 60) : '';
  }

  getCreatorName(): string {
    return this.members.find((m) => m.userId === this.session.createdBy)?.displayName || '';
  }

  getGroupName(groupId: string | undefined): string {
    if (!groupId) return '';
    return this.clubGroups.find((g) => g.id === groupId)?.name ?? '';
  }

  getCapacityText(): string {
    const count = this.session.participantIds.length;
    return this.session.maxParticipants == null
      ? String(count)
      : `${count}/${this.session.maxParticipants}`;
  }

  attendanceLabel(): string {
    const count = this.session.participantIds.length;
    const max = this.session.maxParticipants;
    return max == null
      ? this.translate.instant('CLUB_SESSIONS.DETAIL_ATTENDING', { count })
      : this.translate.instant('CLUB_SESSIONS.ATTENDING_OF_MAX', { count, max });
  }

  getAvatarInitials(): string[] {
    return this.session.participantIds
      .map((id) => this.members.find((m) => m.userId === id)?.displayName ?? '')
      .filter(Boolean)
      .slice(0, 3)
      .map((name) => name.charAt(0).toUpperCase());
  }

  getLinkedTrainings(): GroupLinkedTraining[] {
    return getEffectiveLinkedTrainings(this.session);
  }

  // --- Events ---

  toggleExpanded(): void {
    this.expanded = !this.expanded;
    this.toggleDetail.emit(this.session);
  }
}
