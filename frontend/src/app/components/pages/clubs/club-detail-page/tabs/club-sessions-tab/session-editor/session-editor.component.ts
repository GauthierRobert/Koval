import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import {
  ClubGroup,
  ClubMember,
  ClubTrainingSession,
} from '../../../../../../../services/club.service';
import { ClubSessionService } from '../../../../../../../services/club-session.service';
import {
  submitCreateRecurring,
  submitCreateSingle,
  submitEditSession,
} from '../club-sessions-tab.helpers';
import {
  CreateRecurringTemplateModalComponent,
  RecurringTemplateCreateEvent,
} from '../create-recurring-template-modal/create-recurring-template-modal.component';
import {
  CreateSingleSessionModalComponent,
  SingleSessionCreateEvent,
} from '../create-single-session-modal/create-single-session-modal.component';
import { EditRecurringChoiceComponent } from '../edit-recurring-choice/edit-recurring-choice.component';
import { DAYS_OF_WEEK } from '../session-form-mapper';
import {
  SessionFormModalComponent,
  SessionFormSaveEvent,
} from '../session-form-modal/session-form-modal.component';
import { CreateSessionMode } from '../sessions-toolbar/sessions-toolbar.component';

/**
 * Creating and editing club sessions: the one-off, weekly and edit forms, and the question a
 * weekly session asks first (this one or all the next ones?). Opened with {@link create} and
 * {@link edit}.
 */
@Component({
  selector: 'app-session-editor',
  standalone: true,
  imports: [
    CreateRecurringTemplateModalComponent,
    CreateSingleSessionModalComponent,
    EditRecurringChoiceComponent,
    SessionFormModalComponent,
  ],
  templateUrl: './session-editor.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionEditorComponent {
  private readonly sessionService = inject(ClubSessionService);

  readonly clubId = input.required<string>();
  readonly clubGroups = input<ClubGroup[]>([]);
  readonly coachMembers = input<ClubMember[]>([]);
  readonly canCreateRecurring = input(false);

  /** Saved and closed; with the day of a new one-off session, to show it. */
  readonly saved = output<Date | null>();
  /** Something changed on the server while the form stays open (route file removed). */
  readonly changed = output<void>();

  readonly form = signal<CreateSessionMode | 'edit' | null>(null);
  readonly saving = signal(false);
  readonly editing = signal<ClubTrainingSession | null>(null);
  readonly allFuture = signal(false);
  /** A weekly session waiting for "this one or all of them?". */
  readonly askingScope = signal<ClubTrainingSession | null>(null);

  readonly sports = ['CYCLING', 'RUNNING', 'SWIMMING', 'TRIATHLON', 'OTHER'];
  readonly daysOfWeek = DAYS_OF_WEEK;

  create(mode: CreateSessionMode): void {
    if (mode === 'recurring' && !this.canCreateRecurring()) return;
    this.form.set(mode);
  }

  edit(session: ClubTrainingSession): void {
    if (session.recurringTemplateId) this.askingScope.set(session);
    else this.startEditing(session, false);
  }

  startEditing(session: ClubTrainingSession, allFuture: boolean): void {
    this.askingScope.set(null);
    this.editing.set(session);
    this.allFuture.set(allFuture);
    this.form.set('edit');
  }

  close(): void {
    this.form.set(null);
    this.editing.set(null);
    this.allFuture.set(false);
  }

  saveEdit(event: SessionFormSaveEvent): void {
    submitEditSession(this.sessionService, this.clubId(), event, this.callbacks(null));
  }

  saveSingle(event: SingleSessionCreateEvent): void {
    submitCreateSingle(
      this.sessionService,
      this.clubId(),
      event,
      this.canCreateRecurring(),
      this.callbacks(event.form['scheduledAt']),
    );
  }

  saveRecurring(event: RecurringTemplateCreateEvent): void {
    submitCreateRecurring(this.sessionService, this.clubId(), event, this.callbacks(null));
  }

  private callbacks(scheduledAt: unknown) {
    const day = typeof scheduledAt === 'string' && scheduledAt ? new Date(scheduledAt) : null;
    return {
      setSaving: (saving: boolean) => this.saving.set(saving),
      onDone: () => {
        this.saving.set(false);
        this.close();
        this.saved.emit(day && !isNaN(day.getTime()) ? day : null);
      },
      reload: () => this.changed.emit(),
    };
  }
}
