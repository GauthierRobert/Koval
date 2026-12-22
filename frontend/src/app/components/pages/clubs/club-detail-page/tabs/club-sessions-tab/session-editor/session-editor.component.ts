import { LiveAnnouncer } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslateService } from '@ngx-translate/core';
import {
  ClubGroup,
  ClubMember,
  ClubTrainingSession,
  RecurringSessionTemplate,
} from '../../../../../../../services/club.service';
import { ClubSessionService } from '../../../../../../../services/club-session.service';
import { ErrorToastService } from '../../../../../../../services/error-toast.service';
import { failureMessage } from '../../../../../../../utils/failure-message.util';
import { nextDateFor } from '../club-session-calendar.utils';
import { saveSessionForm, SessionSaveResult } from '../club-sessions-tab.helpers';
import { EditRecurringChoiceComponent } from '../edit-recurring-choice/edit-recurring-choice.component';
import {
  SessionFormKind,
  SessionFormModalComponent,
  SessionFormSaveEvent,
} from '../session-form-modal/session-form-modal.component';
import { CreateSessionMode } from '../sessions-toolbar/sessions-toolbar.component';

/**
 * Creating and editing club sessions: the session form, and the question a weekly session asks
 * first (this one or all the next ones?). Opened with {@link create} and {@link edit}.
 */
@Component({
  selector: 'app-session-editor',
  standalone: true,
  imports: [EditRecurringChoiceComponent, SessionFormModalComponent],
  templateUrl: './session-editor.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionEditorComponent {
  private readonly sessionService = inject(ClubSessionService);
  private readonly toasts = inject(ErrorToastService);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly translate = inject(TranslateService);

  readonly clubId = input.required<string>();
  readonly clubGroups = input<ClubGroup[]>([]);
  readonly coachMembers = input<ClubMember[]>([]);
  readonly canCreateRecurring = input(false);

  /** Saved and closed; with the day of the session when the agenda has to move to show it. */
  readonly saved = output<Date | null>();
  /** Something changed on the server while the form stays open (route file removed). */
  readonly changed = output<void>();

  readonly form = signal<SessionFormKind | null>(null);
  readonly saving = signal(false);
  readonly saveError = signal<unknown>(null);
  readonly editing = signal<ClubTrainingSession | null>(null);
  readonly template = signal<RecurringSessionTemplate | null>(null);
  /** A weekly session waiting for "this one or all of them?". */
  readonly askingScope = signal<ClubTrainingSession | null>(null);

  private readonly templates = toSignal(this.sessionService.recurringTemplates$, {
    initialValue: [],
  });

  create(mode: CreateSessionMode): void {
    if (mode === 'recurring' && !this.canCreateRecurring()) return;
    this.open(mode);
  }

  edit(session: ClubTrainingSession): void {
    // A series is only for coaches and admins to change.
    if (session.recurringTemplateId && this.canCreateRecurring()) this.askingScope.set(session);
    else this.startEditing(session, false);
  }

  startEditing(session: ClubTrainingSession, allFuture: boolean): void {
    this.askingScope.set(null);
    if (!allFuture) {
      this.open('edit', session);
      return;
    }
    const template = this.templates().find((t) => t.id === session.recurringTemplateId);
    if (template) {
      this.open('series', session, template);
      return;
    }
    // Saving without knowing the series (its end date…) would wipe what the form cannot show.
    this.toasts.show(this.translate.instant('CLUB_SESSIONS.SERIES_LOAD_ERROR'));
    this.sessionService.loadRecurringTemplates(this.clubId());
  }

  close(): void {
    this.form.set(null);
    this.editing.set(null);
    this.template.set(null);
  }

  save(kind: SessionFormKind, event: SessionFormSaveEvent): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.saveError.set(null);
    const session = this.editing();
    const category =
      session?.category ?? (kind === 'edit' || this.canCreateRecurring() ? 'SCHEDULED' : 'OPEN');
    saveSessionForm(this.sessionService, this.clubId(), kind, event, session, category).subscribe({
      next: (result) => this.finish(kind, event, session, result),
      error: (err: unknown) => {
        this.saving.set(false);
        this.saveError.set(err);
      },
    });
  }

  removeGpx(): void {
    const session = this.editing();
    if (!session || this.saving()) return;
    this.saving.set(true);
    this.saveError.set(null);
    this.sessionService.deleteSessionGpx(this.clubId(), session.id).subscribe({
      next: () => {
        this.saving.set(false);
        this.editing.set({ ...session, gpxFileName: undefined });
        this.changed.emit();
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.saveError.set(err);
      },
    });
  }

  private open(
    kind: SessionFormKind,
    session: ClubTrainingSession | null = null,
    template: RecurringSessionTemplate | null = null,
  ): void {
    this.saving.set(false);
    this.saveError.set(null);
    this.editing.set(session);
    this.template.set(template);
    this.form.set(kind);
  }

  private finish(
    kind: SessionFormKind,
    { form }: SessionFormSaveEvent,
    session: ClubTrainingSession | null,
    { routeError }: SessionSaveResult,
  ): void {
    this.saving.set(false);
    this.close();
    const title = form['title'];
    if (routeError) {
      this.toasts.dismissMessage(failureMessage(routeError, this.translate));
      this.toasts.show(this.translate.instant('CLUB_SESSIONS.ROUTE_UPLOAD_ERROR', { title }));
    } else if (kind === 'recurring' || kind === 'series') {
      const key = kind === 'series' ? 'SERIES_SAVED_TOAST' : 'SERIES_CREATED_TOAST';
      this.toasts.show(this.translate.instant(`CLUB_SESSIONS.${key}`, { title }), 'success', 4000);
    } else {
      void this.announcer.announce(this.translate.instant('CLUB_SESSIONS.SAVED_SAID', { title }));
    }
    this.saved.emit(this.dayToShow(kind, form, session));
  }

  private dayToShow(
    kind: SessionFormKind,
    form: SessionFormSaveEvent['form'],
    session: ClubTrainingSession | null,
  ): Date | null {
    if (kind === 'series') return null;
    if (kind === 'recurring') return nextDateFor(form['dayOfWeek'], form['timeOfDay'], new Date());
    const day = form['scheduledAt'] ? new Date(form['scheduledAt']) : null;
    if (!day || isNaN(day.getTime())) return null;
    const before = session?.scheduledAt ? new Date(session.scheduledAt).toDateString() : null;
    return day.toDateString() === before ? null : day;
  }
}
