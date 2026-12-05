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
import { SportIconComponent } from '../sport-icon/sport-icon.component';
import { SessionCardDetailsComponent } from './session-card-details/session-card-details.component';
import { uiLocale } from '../../../utils/locale.util';

import { IconComponent } from '../icon/icon.component';

/**
 * One club session as an agenda row: time, identity, attendance and the join/leave action.
 * Clicking the row (or the chevron) expands description, workout, attendees and route.
 */
@Component({
  selector: 'app-session-card',
  standalone: true,
  imports: [
    IconComponent,
    CommonModule,
    TranslatePipe,
    SportIconComponent,
    SessionCardDetailsComponent,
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
    if (!this.session.scheduledAt) return false;
    const end =
      new Date(this.session.scheduledAt).getTime() + (this.session.durationMinutes ?? 0) * 60_000;
    return end < Date.now();
  }

  private isInSessionGroup(): boolean {
    if (!this.session.clubGroupId || !this.currentUserId) return true;
    return this.clubGroups.some(
      (g) => g.id === this.session.clubGroupId && g.memberIds.includes(this.currentUserId!),
    );
  }

  private openToAllFromMs(): number | null {
    if (!this.session.openToAll || !this.session.scheduledAt) return null;
    const delay = this.session.openToAllDelayValue ?? 2;
    const unit = this.session.openToAllDelayUnit ?? 'DAYS';
    const offsetMs = unit === 'HOURS' ? delay * 3600_000 : delay * 86400_000;
    return new Date(this.session.scheduledAt).getTime() - offsetMs;
  }

  canJoin(): boolean {
    if (this.isInSessionGroup()) return true;
    const from = this.openToAllFromMs();
    return from !== null && Date.now() >= from;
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

  /** "Open to everyone in 5h" — only while the group-only window is still running. */
  getOpenToAllLabel(): string {
    const from = this.openToAllFromMs();
    if (from === null) return '';
    const remainMs = from - Date.now();
    if (remainMs <= 0) return this.translate.instant('CLUB_SESSIONS.OPEN_TO_ALL_OPENED');
    const remainH = Math.ceil(remainMs / 3600_000);
    if (remainH <= 48)
      return this.translate.instant('CLUB_SESSIONS.OPEN_TO_ALL_IN_HOURS', { remainH });
    return this.translate.instant('CLUB_SESSIONS.OPEN_TO_ALL_IN_DAYS', {
      remainD: Math.ceil(remainMs / 86400_000),
    });
  }

  getWaitingListPosition(): number {
    const idx = this.session.waitingList?.findIndex((e) => e.userId === this.currentUserId) ?? -1;
    return idx + 1;
  }

  // --- Display ---

  formatTime(): string {
    if (!this.session.scheduledAt) return '—';
    return new Date(this.session.scheduledAt).toLocaleTimeString(uiLocale(), {
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  formatDuration(): string {
    const m = this.session.durationMinutes;
    if (!m) return '';
    const h = Math.floor(m / 60);
    const rest = m % 60;
    if (!h) return `${rest} min`;
    return rest ? `${h} h ${rest.toString().padStart(2, '0')}` : `${h} h`;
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

  getAvatarInitials(): string[] {
    return this.session.participantIds.slice(0, 3).map((id) => {
      const name = this.members.find((m) => m.userId === id)?.displayName || id;
      return name.charAt(0).toUpperCase();
    });
  }

  getLinkedTrainings(): GroupLinkedTraining[] {
    return getEffectiveLinkedTrainings(this.session);
  }

  // --- Events ---

  toggleExpanded(): void {
    this.expanded = !this.expanded;
    this.toggleDetail.emit(this.session);
  }

  private stop(event: Event): void {
    event.stopPropagation();
  }

  onEdit(event: Event): void {
    this.stop(event);
    this.edit.emit(this.session);
  }

  onDuplicateSession(event: Event): void {
    this.stop(event);
    this.duplicateSession.emit(this.session);
  }

  onCancelSession(event: Event): void {
    this.stop(event);
    this.cancelSession.emit(this.session);
  }

  onJoin(event: Event): void {
    this.stop(event);
    this.join.emit(this.session);
  }

  onLeave(event: Event): void {
    this.stop(event);
    this.leave.emit(this.session);
  }

  onLinkTraining(event: Event): void {
    this.stop(event);
    this.linkTraining.emit(this.session);
  }

  onUnlinkTraining(glt: GroupLinkedTraining, event: Event): void {
    this.stop(event);
    this.unlinkTraining.emit({ session: this.session, glt });
  }

  onNavigateToTraining(trainingId: string, event: Event): void {
    this.stop(event);
    this.navigateToTraining.emit(trainingId);
  }

  onDownloadGpx(event: Event): void {
    this.stop(event);
    this.downloadGpx.emit(this.session);
  }
}
