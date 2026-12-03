import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
} from '@angular/core';
import { A11yModule } from '@angular/cdk/a11y';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { ClubGroup, ClubMember } from '../../../../../../../services/club.service';
import {
  MeetingPoint,
  MeetingPointPickerComponent,
} from '../../../../../../shared/meeting-point-picker/meeting-point-picker.component';
import { SessionFormPayload } from '../session-form-mapper';
import { CloseOnEscapeDirective } from '../../../../../../shared/close-on-escape/close-on-escape.directive';

export interface RecurringTemplateCreateEvent {
  form: SessionFormPayload;
  gpxFile: File | null;
}

@Component({
  selector: 'app-create-recurring-template-modal',
  standalone: true,
  imports: [
    A11yModule,
    CloseOnEscapeDirective,
    CommonModule,
    FormsModule,
    TranslateModule,
    MeetingPointPickerComponent,
  ],
  templateUrl: './create-recurring-template-modal.component.html',
  styleUrl: './create-recurring-template-modal.component.css',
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

  onMeetingPointChanged(point: MeetingPoint | null): void {
    this.form['meetingPointLat'] = point?.lat ?? null;
    this.form['meetingPointLon'] = point?.lon ?? null;
  }

  onGpxFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.gpxFile = input.files?.[0] ?? null;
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
