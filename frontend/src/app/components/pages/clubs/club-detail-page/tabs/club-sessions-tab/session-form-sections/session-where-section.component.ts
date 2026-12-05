import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import {
  MeetingPoint,
  MeetingPointPickerComponent,
} from '../../../../../../shared/meeting-point-picker/meeting-point-picker.component';
import { SessionFormPayload } from '../session-form-mapper';

/** "Where" block shared by every session dialog: location, meeting point, GPX route. */
@Component({
  selector: 'app-session-where-section',
  standalone: true,
  imports: [FormsModule, TranslatePipe, MeetingPointPickerComponent],
  styleUrl: '../session-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fieldset class="sf-section">
      <legend class="sf-section__title">
        {{ 'CLUB_SESSIONS.FORM_SECTION_WHERE' | translate }}
      </legend>
      <label class="modal-field">
        <span class="modal-label">
          {{ 'CLUB_SESSIONS.FORM_LABEL_LOCATION' | translate }}
          <span class="sf-optional">{{ 'CLUB_SESSIONS.FORM_OPTIONAL' | translate }}</span>
        </span>
        <input
          type="text"
          autocomplete="off"
          [(ngModel)]="form['location']"
          [placeholder]="'CLUB_SESSIONS.FORM_PLACEHOLDER_LOCATION' | translate"
          data-testid="form-session-location"
        />
      </label>
      <div class="modal-field">
        <span class="modal-label">
          {{ 'CLUB_SESSIONS.FORM_FIELD_MEETING_POINT' | translate }}
          <span class="sf-optional">{{ 'CLUB_SESSIONS.FORM_OPTIONAL' | translate }}</span>
        </span>
        <app-meeting-point-picker
          [lat]="form['meetingPointLat']"
          [lon]="form['meetingPointLon']"
          (pointChanged)="onMeetingPointChanged($event)"
        />
      </div>
      <div class="modal-field">
        <span class="modal-label">
          {{ 'CLUB_SESSIONS.FORM_LABEL_GPX' | translate }}
          <span class="sf-optional">{{ 'CLUB_SESSIONS.FORM_OPTIONAL' | translate }}</span>
        </span>
        @if (existingGpxName) {
          <div class="sf-existing">
            <span>{{ existingGpxName }}</span>
            <button type="button" class="btn-ghost-danger small" (click)="removeGpx.emit()">
              {{ 'COMMON.DELETE' | translate }}
            </button>
          </div>
        }
        <label class="sf-file">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" />
          </svg>
          <span class="sf-file__name" [class.is-set]="gpxFile">{{
            gpxFile?.name || ('CLUB_SESSIONS.FORM_GPX_NONE' | translate)
          }}</span>
          <span class="sf-file__action">{{ 'CLUB_SESSIONS.FORM_GPX_CHOOSE' | translate }}</span>
          <input type="file" accept=".gpx" (change)="onGpxFileSelected($event)" />
        </label>
      </div>
    </fieldset>
  `,
})
export class SessionWhereSectionComponent {
  @Input({ required: true }) form!: SessionFormPayload;
  @Input() gpxFile: File | null = null;
  /** Route already attached to the session being edited (shows a delete button). */
  @Input() existingGpxName: string | null | undefined = null;

  @Output() gpxFileChange = new EventEmitter<File | null>();
  @Output() removeGpx = new EventEmitter<void>();

  onMeetingPointChanged(point: MeetingPoint | null): void {
    this.form['meetingPointLat'] = point?.lat ?? null;
    this.form['meetingPointLon'] = point?.lon ?? null;
  }

  onGpxFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.gpxFileChange.emit(input.files?.[0] ?? null);
  }
}
