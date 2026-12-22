import { inject, Injectable, signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { ClubTrainingSession } from '../../../../../../services/club.service';
import { ClubSessionService } from '../../../../../../services/club-session.service';
import { ErrorToastService } from '../../../../../../services/error-toast.service';
import { ConfirmDialogService } from '../../../../../shared/confirm-dialog/confirm-dialog.service';
import { runSessionAction } from './club-sessions-tab.helpers';

/** Joining and leaving a club session, one at a time. Provided by the sessions tab. */
@Injectable()
export class SessionParticipation {
  private readonly sessions = inject(ClubSessionService);
  private readonly toasts = inject(ErrorToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly translate = inject(TranslateService);

  /** The session being joined or left, whose button waits. */
  readonly busyId = signal<string | null>(null);

  join(clubId: string, session: ClubTrainingSession, done: () => void): void {
    this.send(clubId, session, 'joinSession', done);
  }

  /** A full session has no sure way back in, so it asks first; otherwise leaving can be undone. */
  async leave(clubId: string, session: ClubTrainingSession, done: () => void): Promise<void> {
    const full =
      session.maxParticipants != null && session.participantIds.length >= session.maxParticipants;
    if (full && !(await this.confirmLeaveFull(session))) return;
    this.send(clubId, session, 'cancelSession', () => {
      done();
      if (!full) this.offerUndo(clubId, session, done);
    });
  }

  private confirmLeaveFull(session: ClubTrainingSession): Promise<boolean> {
    return this.confirmDialog.ask({
      title: this.translate.instant('CLUB_SESSIONS.LEAVE_FULL_TITLE', { title: session.title }),
      message: this.translate.instant('CLUB_SESSIONS.LEAVE_FULL_MESSAGE'),
      confirmLabel: this.translate.instant('CLUB_SESSIONS.BTN_REMOVE_PARTICIPATION'),
      danger: true,
    });
  }

  private offerUndo(clubId: string, session: ClubTrainingSession, done: () => void): void {
    this.toasts.showWithAction(
      this.translate.instant('CLUB_SESSIONS.LEFT_TOAST', { title: session.title }),
      {
        label: this.translate.instant('CALENDAR.UNDO'),
        onClick: () => this.join(clubId, session, done),
      },
    );
  }

  private send(
    clubId: string,
    session: ClubTrainingSession,
    action: 'joinSession' | 'cancelSession',
    done: () => void,
  ): void {
    if (this.busyId()) return;
    this.busyId.set(session.id);
    runSessionAction(this.sessions[action](clubId, session.id), {
      reload: () => {
        this.busyId.set(null);
        done();
      },
      onError: () => this.busyId.set(null),
    });
  }
}
