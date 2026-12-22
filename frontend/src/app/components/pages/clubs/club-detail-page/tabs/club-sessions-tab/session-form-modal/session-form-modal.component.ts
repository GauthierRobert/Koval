import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import {
  ClubGroup,
  ClubMember,
  ClubTrainingSession,
  RecurringSessionTemplate,
} from '../../../../../../../services/club.service';
import { focusFirstInvalid } from '../../../../../../../utils/focus-invalid.util';
import { SessionWhatSectionComponent } from '../session-form-sections/session-what-section.component';
import { SessionWhereSectionComponent } from '../session-form-sections/session-where-section.component';
import { SessionWhoSectionComponent } from '../session-form-sections/session-who-section.component';
import { SessionWhenSectionComponent } from '../session-form-sections/session-when-section.component';
import { SessionSummaryComponent } from '../session-form-sections/session-summary.component';
import { initialSessionForm, SessionFormPayload } from '../session-form-mapper';
import { SessionField, sessionFormProblems, SessionFormProblems } from '../session-form-problems';
import { ModalShellComponent } from '../../../../../../shared/modal-shell/modal-shell.component';
import { SaveErrorComponent } from '../../../../../../shared/save-error/save-error.component';

/** A new one-off or weekly session, one session being edited, or a whole weekly series. */
export type SessionFormKind = 'single' | 'recurring' | 'edit' | 'series';

export interface SessionFormSaveEvent {
  form: SessionFormPayload;
  gpxFile: File | null;
}

const COPY: Record<SessionFormKind, { title: string; subtitle?: string; submit: string }> = {
  single: {
    title: 'CLUB_SESSIONS.FORM_CREATE_SINGLE_TITLE',
    submit: 'CLUB_SESSIONS.BTN_CREATE_SESSION_SUBMIT',
  },
  recurring: {
    title: 'CLUB_SESSIONS.FORM_CREATE_RECURRING_TITLE',
    subtitle: 'CLUB_SESSIONS.FORM_CREATE_RECURRING_SUBTITLE',
    submit: 'CLUB_SESSIONS.BTN_CREATE_TEMPLATE_SUBMIT',
  },
  edit: { title: 'CLUB_SESSIONS.FORM_EDIT_TITLE', submit: 'CLUB_SESSIONS.BTN_SAVE_SESSION' },
  series: {
    title: 'CLUB_SESSIONS.FORM_EDIT_SERIES_TITLE',
    subtitle: 'CLUB_SESSIONS.FORM_EDIT_SERIES_SUBTITLE',
    submit: 'CLUB_SESSIONS.BTN_SAVE_SERIES',
  },
};

const TEST_IDS: Record<SessionFormKind, { dialog: string; submit: string }> = {
  single: { dialog: 'create-single-session-modal', submit: 'btn-create-session' },
  recurring: { dialog: 'create-recurring-template-modal', submit: 'btn-create-template' },
  edit: { dialog: 'session-form-modal', submit: 'btn-save-session' },
  series: { dialog: 'session-form-modal', submit: 'btn-save-session' },
};

/**
 * The form of a club session, whatever is being created or changed. Rendered only while open: the
 * fields start from the session (or the series) it is given.
 */
@Component({
  selector: 'app-session-form-modal',
  standalone: true,
  imports: [
    TranslatePipe,
    ModalShellComponent,
    SaveErrorComponent,
    SessionWhatSectionComponent,
    SessionWhereSectionComponent,
    SessionWhoSectionComponent,
    SessionWhenSectionComponent,
    SessionSummaryComponent,
  ],
  templateUrl: './session-form-modal.component.html',
  styleUrl: '../session-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionFormModalComponent implements OnInit {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly kind = input.required<SessionFormKind>();
  readonly session = input<ClubTrainingSession | null>(null);
  readonly template = input<RecurringSessionTemplate | null>(null);
  readonly clubGroups = input<ClubGroup[]>([]);
  readonly coachMembers = input<ClubMember[]>([]);
  readonly saving = input(false);
  readonly saveError = input<unknown>(null);

  readonly closed = output<void>();
  readonly saved = output<SessionFormSaveEvent>();
  readonly removeGpx = output<void>();

  readonly sports = ['CYCLING', 'RUNNING', 'SWIMMING', 'TRIATHLON', 'OTHER'];
  readonly copy = computed(() => COPY[this.kind()]);
  readonly testIds = computed(() => TEST_IDS[this.kind()]);
  readonly mode = computed<'once' | 'weekly'>(() =>
    this.kind() === 'recurring' || this.kind() === 'series' ? 'weekly' : 'once',
  );

  form: SessionFormPayload = {};
  gpxFile: File | null = null;
  private initial = '';
  private readonly submitted = signal(false);
  /** Fields left at least once: their problem is worth showing. */
  private readonly left = signal<ReadonlySet<string>>(new Set());

  ngOnInit(): void {
    this.form = initialSessionForm(this.mode(), this.session(), this.template());
    this.initial = JSON.stringify(this.form);
  }

  hasChanges(): boolean {
    return this.gpxFile !== null || JSON.stringify(this.form) !== this.initial;
  }

  leaveField(event: FocusEvent): void {
    const field = (event.target as HTMLElement).dataset['field'];
    if (field) this.left.update((fields) => new Set(fields).add(field));
  }

  /** The problems worth showing now: every one after a submit, else those of the fields left. */
  get shownProblems(): SessionFormProblems {
    const problems = this.problems;
    if (this.submitted()) return problems;
    return Object.fromEntries(
      Object.entries(problems).filter(([field]) => this.left().has(field)),
    ) as Partial<Record<SessionField, string>>;
  }

  save(): void {
    if (this.saving()) return;
    this.submitted.set(true);
    if (Object.keys(this.problems).length > 0) {
      focusFirstInvalid(this.host, this.injector);
      return;
    }
    this.saved.emit({ form: { ...this.form }, gpxFile: this.gpxFile });
  }

  private get problems(): SessionFormProblems {
    // A session that never had a date may stay without one.
    const dated = this.kind() !== 'edit' || !!this.session()?.scheduledAt;
    return sessionFormProblems(this.form, this.mode(), dated);
  }
}
