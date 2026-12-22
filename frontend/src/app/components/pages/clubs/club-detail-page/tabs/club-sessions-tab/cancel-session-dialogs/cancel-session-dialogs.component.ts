import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ClubTrainingSession } from '../../../../../../../services/club.service';
import { ClubSessionService } from '../../../../../../../services/club-session.service';
import { SaveErrorComponent } from '../../../../../../shared/save-error/save-error.component';
import { DayTimePipe } from '../../../../../../shared/format/when.pipes';
import { ModalShellComponent } from '../../../../../../shared/modal-shell/modal-shell.component';
import { confirmSessionCancellation, confirmSessionDeletion } from '../club-sessions-tab.helpers';

/**
 * Cancelling a club session, in one dialog: this week or the whole weekly series, why, and the
 * rarer "delete" way out (with its own confirmation). Opened with {@link open}; `changed` fires
 * once the server has done it.
 */
@Component({
  selector: 'app-cancel-session-dialogs',
  standalone: true,
  imports: [DayTimePipe, FormsModule, ModalShellComponent, SaveErrorComponent, TranslatePipe],
  templateUrl: './cancel-session-dialogs.component.html',
  styleUrl: './cancel-session-dialogs.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CancelSessionDialogsComponent {
  private readonly sessionService = inject(ClubSessionService);

  readonly clubId = input.required<string>();
  readonly changed = output<void>();

  readonly target = signal<ClubTrainingSession | null>(null);
  readonly step = signal<'cancel' | 'delete'>('cancel');
  readonly scope = signal<'single' | 'series'>('single');
  readonly busy = signal(false);
  readonly failure = signal<unknown>(null);
  reason = '';

  open(session: ClubTrainingSession): void {
    this.reason = '';
    this.busy.set(false);
    this.failure.set(null);
    this.scope.set('single');
    // Already cancelled: the only thing left to do is remove it from the agenda.
    this.step.set(session.cancelled ? 'delete' : 'cancel');
    this.target.set(session);
  }

  showDelete(): void {
    this.failure.set(null);
    this.step.set('delete');
  }

  close(): void {
    this.target.set(null);
  }

  confirmCancel(session: ClubTrainingSession): void {
    this.busy.set(true);
    this.failure.set(null);
    confirmSessionCancellation(
      this.sessionService,
      this.clubId(),
      session,
      this.scope(),
      this.reason,
      this.callbacks,
    );
  }

  confirmDelete(session: ClubTrainingSession): void {
    this.busy.set(true);
    this.failure.set(null);
    confirmSessionDeletion(
      this.sessionService,
      this.clubId(),
      session,
      this.scope(),
      this.callbacks,
    );
  }

  private readonly callbacks = {
    reload: () => this.changed.emit(),
    onClose: () => this.close(),
    onError: (err: unknown) => {
      this.busy.set(false);
      this.failure.set(err);
    },
  };
}
