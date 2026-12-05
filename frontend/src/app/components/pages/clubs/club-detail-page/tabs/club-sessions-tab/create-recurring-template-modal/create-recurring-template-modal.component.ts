import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ClubGroup, ClubMember } from '../../../../../../../services/club.service';
import { SessionWhatSectionComponent } from '../session-form-sections/session-what-section.component';
import { SessionWhereSectionComponent } from '../session-form-sections/session-where-section.component';
import { SessionWhoSectionComponent } from '../session-form-sections/session-who-section.component';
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
    FormsModule,
    TranslatePipe,
    ModalShellComponent,
    SessionWhatSectionComponent,
    SessionWhereSectionComponent,
    SessionWhoSectionComponent,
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
    return (
      !!this.form['title'] &&
      !!this.form['sport'] &&
      !!this.form['dayOfWeek'] &&
      !!this.form['timeOfDay']
    );
  }

  close(): void {
    this.closed.emit();
  }

  save(): void {
    if (!this.isFormValid) return;
    this.saved.emit({ form: { ...this.form }, gpxFile: this.gpxFile });
  }
}
