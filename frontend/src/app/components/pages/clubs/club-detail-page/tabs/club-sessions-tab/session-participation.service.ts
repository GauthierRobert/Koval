import { inject, Injectable, signal } from '@angular/core';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { TranslateService } from '@ngx-translate/core';
import { ClubTrainingSession } from '../../../../../../services/club.service';
import { ClubSessionService } from '../../../../../../services/club-session.service';
import { AuthService } from '../../../../../../services/auth.service';
import { ErrorToastService } from '../../../../../../services/error-toast.service';
import { ConfirmDialogService } from '../../../../../shared/confirm-dialog/confirm-dialog.service';
import { runSessionAction } from './club-sessions-tab.helpers';

const isFull = (session: ClubTrainingSession) =>
  session.maxParticipants != null && session.participantIds.length >= session.maxParticipants;

/** Joining and leaving a club session, one at a time. Provided by the sessions tab. */
@Injectable()
export class SessionParticipation {
  private readonly sessions = inject(ClubSessionService);
  private readonly toasts = inject(ErrorToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly translate = inject(TranslateService);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly auth = inject(AuthService);

  /** The session being joined or left, whose button waits. */
  private readonly busyId = signal<string | null>(null);
  /** The session as it was before the last answer: out of date until the reloaded list replaces it. */
  private readonly outdated = signal<ClubTrainingSession | null>(null);

  /** Its button waits: a request is on its way, or the card still shows what was before it. */
  isBusy(session: ClubTrainingSession): boolean {
    return this.busyId() === session.id || this.outdated() === session;
  }

  join(clubId: string, session: ClubTrainingSession, done: () => void): void {
    const full = isFull(session);
    this.send(clubId, session, 'joinSession', () => {
      done();
      this.say(full ? 'ON_WAITLIST_SAID' : 'JOINED_SAID', session);
    });
  }

  /** The button and the tag change on the card; a screen reader hears it. */
  private say(key: string, session: ClubTrainingSession): void {
    void this.announcer.announce(
      this.translate.instant(`CLUB_SESSIONS.${key}`, { title: session.title }),
    );
  }

  /**
   * Leaving a full session has no sure way back in, so it asks first; otherwise it can be undone.
   * Whoever only waits for a place has none to lose: no question, no undo.
   */
  async leave(clubId: string, session: ClubTrainingSession, done: () => void): Promise<void> {
    const waiting = !session.participantIds.includes(this.auth.currentUser?.id ?? '');
    if (waiting) {
      this.send(clubId, session, 'cancelSession', () => {
        done();
        this.say('LEFT_WAITLIST_SAID', session);
      });
      return;
    }
    const full = isFull(session);
    if (full && !(await this.confirmLeaveFull(session))) return;
    this.send(clubId, session, 'cancelSession', () => {
      done();
      if (full) this.say('LEFT_TOAST', session);
      else this.offerUndo(clubId, session, done);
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
        undo: true,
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
        this.outdated.set(session);
        done();
      },
      onError: () => this.busyId.set(null),
    });
  }
}
