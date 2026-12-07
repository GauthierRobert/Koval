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
import { ClubGroup, ClubMember } from '../../../../../../../services/club.service';
import { SessionWhatSectionComponent } from '../session-form-sections/session-what-section.component';
import { SessionWhereSectionComponent } from '../session-form-sections/session-where-section.component';
import { SessionWhoSectionComponent } from '../session-form-sections/session-who-section.component';
import { SessionWhenSectionComponent } from '../session-form-sections/session-when-section.component';
import { SessionSummaryComponent } from '../session-form-sections/session-summary.component';
import { SessionFormPayload } from '../session-form-mapper';
import { ModalShellComponent } from '../../../../../../shared/modal-shell/modal-shell.component';

export interface RecurringTemplateCreateEvent {
  form: SessionFormPayload;
  gpxFile: File | null;
}

@Component({
  selector: 'app-create-recurring-template-modal',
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
  templateUrl: './create-recurring-template-modal.component.html',
  styleUrl: '../session-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateRecurringTemplateModalComponent implements OnChanges {
  @Input() isOpen = false;
  @Input() isSaving = false;
  @Input() clubGroups: ClubGroup[] = [];
  @Input() coachMembers: ClubMember[] = [];
  @Input() sports: readonly string[] = [];
  @Input() daysOfWeek: readonly string[] = [];

  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<RecurringTemplateCreateEvent>();

  form: SessionFormPayload = {};
  gpxFile: File | null = null;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['isOpen'] && this.isOpen) {
      this.resetForm();
    }
  }

  private resetForm(): void {
    this.gpxFile = null;
    this.form = {
      sport: 'CYCLING',
      title: '',
      clubGroupId: '',
      responsibleCoachId: '',
      openToAll: false,
      openToAllDelayValue: 2,
      openToAllDelayUnit: 'DAYS',
      dayOfWeek: '',
      timeOfDay: '',
      endDate: '',
      maxParticipants: '',
      durationMinutes: '',
      location: '',
      meetingPointLat: null,
      meetingPointLon: null,
      description: '',
    };
  }

  get isFormValid(): boolean {
    return !this.missingHintKey;
  }

  /** What still has to be filled in before the template can be created. */
  get missingHintKey(): string | null {
    if (!this.form['title']) return 'CLUB_SESSIONS.HINT_TITLE_REQUIRED';
    if (!this.form['sport']) return 'CLUB_SESSIONS.HINT_SPORT_REQUIRED';
    if (!this.form['dayOfWeek']) return 'CLUB_SESSIONS.HINT_DAY_REQUIRED';
    if (!this.form['timeOfDay']) return 'CLUB_SESSIONS.HINT_TIME_REQUIRED';
    return null;
  }

  close(): void {
    this.closed.emit();
  }

  save(): void {
    if (!this.isFormValid) return;
    this.saved.emit({ form: { ...this.form }, gpxFile: this.gpxFile });
  }
}
