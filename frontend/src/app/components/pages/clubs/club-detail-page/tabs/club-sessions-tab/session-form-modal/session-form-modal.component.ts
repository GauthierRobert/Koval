import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import {
  ClubGroup,
  ClubMember,
  ClubTrainingSession,
} from '../../../../../../../services/club.service';
import { SessionWhatSectionComponent } from '../session-form-sections/session-what-section.component';
import { SessionWhereSectionComponent } from '../session-form-sections/session-where-section.component';
import { SessionWhoSectionComponent } from '../session-form-sections/session-who-section.component';
import { SessionWhenSectionComponent } from '../session-form-sections/session-when-section.component';
import { SessionSummaryComponent } from '../session-form-sections/session-summary.component';
import { SessionFormPayload } from '../session-form-mapper';
import { ModalShellComponent } from '../../../../../../shared/modal-shell/modal-shell.component';

export interface SessionFormSaveEvent {
  form: SessionFormPayload;
  editingSession: ClubTrainingSession | null;
  editAllFutureMode: boolean;
  gpxFile: File | null;
}

@Component({
  selector: 'app-session-form-modal',
  standalone: true,
  imports: [
    TranslatePipe,
    ModalShellComponent,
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
export class SessionFormModalComponent implements OnChanges {
  @Input() isOpen = false;
  @Input() isSaving = false;
  @Input() editingSession: ClubTrainingSession | null = null;
  @Input() editAllFutureMode = false;
  @Input() clubGroups: ClubGroup[] = [];
  @Input() coachMembers: ClubMember[] = [];
  @Input() sports: readonly string[] = [];

  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<SessionFormSaveEvent>();

  form: SessionFormPayload = {};
  gpxFile: File | null = null;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['isOpen'] && this.isOpen) {
      this.initForm();
    }
  }

  private initForm(): void {
    this.gpxFile = null;
    if (!this.editingSession) {
      this.form = {};
      return;
    }
    this.form = {
      title: this.editingSession.title,
      sport: this.editingSession.sport || 'CYCLING',
      scheduledAt: this.editingSession.scheduledAt
        ? this.toDatetimeLocal(this.editingSession.scheduledAt)
        : '',
      location: this.editingSession.location || '',
      meetingPointLat: this.editingSession.meetingPointLat ?? null,
      meetingPointLon: this.editingSession.meetingPointLon ?? null,
      description: this.editingSession.description || '',
      maxParticipants: this.editingSession.maxParticipants || '',
      durationMinutes: this.editingSession.durationMinutes || '',
      clubGroupId: this.editingSession.clubGroupId || '',
      responsibleCoachId: this.editingSession.responsibleCoachId || '',
      openToAll: this.editingSession.openToAll || false,
      openToAllDelayValue: this.editingSession.openToAllDelayValue || 2,
      openToAllDelayUnit: this.editingSession.openToAllDelayUnit || 'DAYS',
    };
  }

  toDatetimeLocal(isoStr: string): string {
    const d = new Date(isoStr);
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  removeGpx(): void {
    this.saved.emit({
      form: { __action: 'removeGpx' },
      editingSession: this.editingSession,
      editAllFutureMode: this.editAllFutureMode,
      gpxFile: null,
    });
  }

  get isFormValid(): boolean {
    return !this.missingHintKey;
  }

  /** What still has to be filled in before the session can be saved. */
  get missingHintKey(): string | null {
    if (!this.form['title']) return 'CLUB_SESSIONS.HINT_TITLE_REQUIRED';
    if (!this.form['sport']) return 'CLUB_SESSIONS.HINT_SPORT_REQUIRED';
    // A dated session (and a series, whose day and time come from it) keeps a date.
    if (this.editingSession?.scheduledAt && !this.form['scheduledAt']) {
      return 'CLUB_SESSIONS.HINT_DATE_REQUIRED';
    }
    return null;
  }

  close(): void {
    this.closed.emit();
  }

  save(): void {
    if (!this.isFormValid) return;
    this.saved.emit({
      form: { ...this.form },
      editingSession: this.editingSession,
      editAllFutureMode: this.editAllFutureMode,
      gpxFile: this.gpxFile,
    });
  }
}
