import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  ClubService,
  ClubTrainingSession,
  getEffectiveLinkedTrainings,
} from '../../../../../services/club.service';
import { ClubSessionService } from '../../../../../services/club-session.service';
import { ErrorToastService } from '../../../../../services/error-toast.service';
import { formatDayTime, getMonday } from '../../../../../utils/date.utils';
import { TrainingActionModalComponent } from '../../../../shared/training-action-modal/training-action-modal.component';

const WEEK_MS = 7 * 86_400_000;

/** The dialog that attaches a workout to a club session. */
@Component({
  selector: 'app-club-session-training',
  standalone: true,
  imports: [TrainingActionModalComponent],
  template: `
    <app-training-action-modal
      [isOpen]="!!session()"
      mode="session"
      [clubId]="clubId()"
      [sessionId]="session()?.id"
      [sessionInfo]="info()"
      [existingLinkedTrainings]="linked()"
      [sessionGroupId]="session()?.clubGroupId || undefined"
      (closed)="closed.emit()"
      (completed)="onCompleted()"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClubSessionTrainingComponent {
  private readonly clubService = inject(ClubService);
  private readonly clubSessions = inject(ClubSessionService);

  private readonly toasts = inject(ErrorToastService);
  private readonly translate = inject(TranslateService);

  readonly clubId = input.required<string>();
  /** The session that gets the workout; the dialog is open while there is one. */
  readonly session = input<ClubTrainingSession | null>(null);
  readonly closed = output<void>();

  private readonly groups = toSignal(this.clubService.groups$, { initialValue: [] });

  readonly linked = computed(() => {
    const session = this.session();
    return session ? getEffectiveLinkedTrainings(session) : [];
  });

  readonly info = computed(() => {
    const session = this.session();
    if (!session) return null;
    return {
      scheduledAt: session.scheduledAt ? formatDayTime(session.scheduledAt) : undefined,
      sport: session.sport,
      clubGroupName: this.groups().find((g) => g.id === session.clubGroupId)?.name,
    };
  });

  /** Says it, and reloads the week of the session so its card shows the new workout. */
  onCompleted(): void {
    const { title, scheduledAt } = this.session() ?? {};
    this.toasts.show(
      this.translate.instant('CLUB_SESSIONS.LINKED_TOAST', { title }),
      'success',
      4000,
    );
    this.closed.emit();
    const monday = getMonday(scheduledAt ? new Date(scheduledAt) : new Date());
    this.clubSessions.loadSessionsForRange(
      this.clubId(),
      monday.toISOString(),
      new Date(monday.getTime() + WEEK_MS).toISOString(),
    );
  }
}
