import { inject, Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { ClubTrainingSession, GroupLinkedTraining } from '../../../../../../services/club.service';
import { ClubSessionService } from '../../../../../../services/club-session.service';
import { ErrorToastService } from '../../../../../../services/error-toast.service';
import { formatDayHeader } from '../../../../../../utils/date.utils';

/** What a coach does to a session in one tap, with a toast that takes them further or back. */
@Injectable()
export class SessionQuickActions {
  private readonly sessions = inject(ClubSessionService);
  private readonly toasts = inject(ErrorToastService);
  private readonly translate = inject(TranslateService);

  /** The copy lands a week later, so tell the coach where it went and offer to go there. */
  duplicate(
    clubId: string,
    session: ClubTrainingSession,
    done: () => void,
    showDay: (day: Date) => void,
  ): void {
    this.sessions.duplicateSession(clubId, session.id).subscribe({
      next: (copy) => {
        done();
        const day = copy?.scheduledAt ? new Date(copy.scheduledAt) : null;
        if (!day) return;
        const date = formatDayHeader(day, 'long');
        this.toasts.showWithAction(
          this.translate.instant('CLUB_SESSIONS.DUPLICATED_TOAST', { title: copy.title, date }),
          {
            label: this.translate.instant('CLUB_SESSIONS.DUPLICATED_SHOW'),
            onClick: () => showDay(day),
          },
        );
      },
      error: () => undefined,
    });
  }

  /** Takes a workout off the session, and offers to put it back. */
  unlink(
    clubId: string,
    session: ClubTrainingSession,
    linked: GroupLinkedTraining,
    done: () => void,
  ): void {
    const group = linked.clubGroupId || undefined;
    this.sessions.unlinkTrainingFromSession(clubId, session.id, group).subscribe({
      next: () => {
        done();
        this.toasts.showWithAction(
          this.translate.instant('CLUB_SESSIONS.UNLINKED_TOAST', {
            training:
              linked.trainingTitle ||
              this.translate.instant('CLUB_SESSIONS.LINKED_TRAINING_FALLBACK'),
            title: session.title,
          }),
          {
            label: this.translate.instant('CALENDAR.UNDO'),
            undo: true,
            onClick: () =>
              this.sessions
                .linkTrainingToSession(clubId, session.id, linked.trainingId, group)
                .subscribe({ next: done, error: () => undefined }),
          },
        );
      },
      error: () => undefined,
    });
  }
}
