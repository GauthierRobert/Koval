import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnInit,
  Output,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ClubTrainingSession, CreateSessionData } from '../../../../../../../services/club.service';
import { ModalShellComponent } from '../../../../../../shared/modal-shell/modal-shell.component';
import { SessionFormPayload } from '../../club-sessions-tab/session-form-mapper';
import { SessionWhatSectionComponent } from '../../club-sessions-tab/session-form-sections/session-what-section.component';
import { SessionWhereSectionComponent } from '../../club-sessions-tab/session-form-sections/session-where-section.component';
import { SessionWhoSectionComponent } from '../../club-sessions-tab/session-form-sections/session-who-section.component';
import { SessionWhenSectionComponent } from '../../club-sessions-tab/session-form-sections/session-when-section.component';
import { SessionSummaryComponent } from '../../club-sessions-tab/session-form-sections/session-summary.component';

export interface OpenSessionSaveEvent {
  data: CreateSessionData;
  gpxFile: File | null;
}

/** Propose (or edit) a member meetup: an OPEN club session. */
@Component({
  selector: 'app-open-session-form-modal',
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
  templateUrl: './open-session-form-modal.component.html',
  styleUrl: '../../club-sessions-tab/session-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpenSessionFormModalComponent implements OnInit {
  @Input() editingSession: ClubTrainingSession | null = null;
  @Input() isSaving = false;

  @Output() saved = new EventEmitter<OpenSessionSaveEvent>();
  @Output() removeGpx = new EventEmitter<void>();
  @Output() closed = new EventEmitter<void>();

  readonly sports = ['CYCLING', 'RUNNING', 'SWIMMING'] as const;

  form: SessionFormPayload = {};
  gpxFile: File | null = null;

  ngOnInit(): void {
    const session = this.editingSession;
    this.form = session
      ? {
          title: session.title,
          sport: session.sport ?? 'CYCLING',
          scheduledAt: session.scheduledAt?.substring(0, 16) ?? '',
          location: session.location ?? '',
          meetingPointLat: session.meetingPointLat,
          meetingPointLon: session.meetingPointLon,
          description: session.description ?? '',
          maxParticipants: session.maxParticipants,
          durationMinutes: session.durationMinutes,
        }
      : {
          title: '',
          sport: 'CYCLING',
          scheduledAt: '',
          location: '',
          description: '',
          maxParticipants: null,
          durationMinutes: null,
        };
  }

  /** What still has to be filled in before the session can be saved. */
  get missingHintKey(): string | null {
    if (!this.form['title']) return 'CLUB_SESSIONS.HINT_TITLE_REQUIRED';
    if (!this.form['scheduledAt']) return 'CLUB_SESSIONS.HINT_DATE_REQUIRED';
    return null;
  }

  save(): void {
    if (this.missingHintKey) return;
    const f = this.form;
    this.saved.emit({
      data: {
        category: 'OPEN',
        title: f['title'],
        sport: f['sport'],
        scheduledAt: f['scheduledAt'],
        location: f['location'] || undefined,
        meetingPointLat: f['meetingPointLat'],
        meetingPointLon: f['meetingPointLon'],
        description: f['description'] || undefined,
        maxParticipants: f['maxParticipants'] || undefined,
        durationMinutes: f['durationMinutes'] || undefined,
      },
      gpxFile: this.gpxFile,
    });
  }
}
