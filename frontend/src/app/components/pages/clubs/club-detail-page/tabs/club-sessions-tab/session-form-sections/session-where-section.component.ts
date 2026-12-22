import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnInit,
  Output,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import {
  MeetingPoint,
  MeetingPointPickerComponent,
} from '../../../../../../shared/meeting-point-picker/meeting-point-picker.component';
import { IconComponent } from '../../../../../../shared/icon/icon.component';
import { SessionFormPayload } from '../session-form-mapper';

/** "Where" block shared by every session dialog: location, meeting point, GPX route. */
@Component({
  selector: 'app-session-where-section',
  standalone: true,
  imports: [IconComponent, FormsModule, TranslatePipe, MeetingPointPickerComponent],
  styleUrl: '../session-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fieldset class="sf-section">
      <legend class="sf-head">
        <span class="sf-head__icon" aria-hidden="true">
          <svg appIcon="route" width="16" height="16" stroke-width="2"></svg>
        </span>
        <span class="sf-head__title">{{ 'CLUB_SESSIONS.FORM_SECTION_WHERE' | translate }}</span>
        <span class="sf-optional">{{ 'CLUB_SESSIONS.FORM_OPTIONAL' | translate }}</span>
      </legend>

      <label class="modal-field">
        <span class="modal-label">{{ 'CLUB_SESSIONS.FORM_LABEL_LOCATION' | translate }}</span>
        <input
          type="text"
          autocomplete="off"
          [(ngModel)]="form['location']"
          [placeholder]="'CLUB_SESSIONS.FORM_PLACEHOLDER_LOCATION' | translate"
          data-testid="form-session-location"
        />
      </label>

      <div class="sf-addons">
        <button
          type="button"
          class="sf-addon"
          [class.is-set]="hasPoint"
          [attr.aria-expanded]="showMap"
          aria-controls="session-meeting-point"
          (click)="showMap = !showMap"
          data-testid="form-toggle-meeting-point"
        >
          <svg appIcon="flag" width="16" height="16" stroke-width="2" aria-hidden="true"></svg>
          <span class="sf-addon__text">
            <span class="sf-addon__title">{{
              'CLUB_SESSIONS.FORM_FIELD_MEETING_POINT' | translate
            }}</span>
            <span class="sf-addon__hint">{{
              (hasPoint
                ? 'CLUB_SESSIONS.FORM_MEETING_POINT_SET'
                : 'CLUB_SESSIONS.FORM_MEETING_POINT_HINT'
              ) | translate
            }}</span>
          </span>
          <svg
            appIcon="chevron-down"
            class="sf-addon__chevron"
            [class.is-open]="showMap"
            width="16"
            height="16"
            stroke-width="2"
            aria-hidden="true"
          ></svg>
        </button>

        @if (withRoute) {
          <label class="sf-addon" [class.is-set]="gpxFile || existingGpxName">
            <svg appIcon="upload" width="16" height="16" stroke-width="2" aria-hidden="true"></svg>
            <span class="sf-addon__text">
              <span class="sf-addon__title">{{ 'CLUB_SESSIONS.FORM_LABEL_GPX' | translate }}</span>
              <span class="sf-addon__hint sf-addon__file">{{
                gpxFile?.name || existingGpxName || ('CLUB_SESSIONS.FORM_GPX_NONE' | translate)
              }}</span>
            </span>
            <span class="sf-addon__action">{{
              (gpxFile || existingGpxName
                ? 'CLUB_SESSIONS.FORM_GPX_REPLACE'
                : 'CLUB_SESSIONS.FORM_GPX_CHOOSE'
              ) | translate
            }}</span>
            <input type="file" accept=".gpx" (change)="onGpxFileSelected($event)" />
          </label>
        }
      </div>

      @if (showMap) {
        <div id="session-meeting-point" class="sf-map">
          <app-meeting-point-picker
            [lat]="form['meetingPointLat']"
            [lon]="form['meetingPointLon']"
            (pointChanged)="onMeetingPointChanged($event)"
          />
        </div>
      }

      @if (withRoute && existingGpxName && !gpxFile) {
        <button
          type="button"
          class="btn-ghost small sf-remove"
          [disabled]="removing"
          (click)="removeGpx.emit()"
        >
          <svg appIcon="trash" width="14" height="14" stroke-width="2" aria-hidden="true"></svg>
          {{ 'CLUB_SESSIONS.FORM_GPX_REMOVE' | translate }}
        </button>
      }
    </fieldset>
  `,
})
export class SessionWhereSectionComponent implements OnInit {
  @Input({ required: true }) form!: SessionFormPayload;
  @Input() gpxFile: File | null = null;
  /** A route file belongs to one session: a weekly series has none. */
  @Input() withRoute = true;
  @Input() removing = false;
  /** Route already attached to the session being edited (offers a remove button). */
  @Input() existingGpxName: string | null | undefined = null;

  @Output() gpxFileChange = new EventEmitter<File | null>();
  @Output() removeGpx = new EventEmitter<void>();

  /** The map is heavy: rendered only on demand, or when the session already has a point. */
  showMap = false;

  ngOnInit(): void {
    this.showMap = this.hasPoint;
  }

  get hasPoint(): boolean {
    return this.form['meetingPointLat'] != null && this.form['meetingPointLon'] != null;
  }

  onMeetingPointChanged(point: MeetingPoint | null): void {
    this.form['meetingPointLat'] = point?.lat ?? null;
    this.form['meetingPointLon'] = point?.lon ?? null;
  }

  onGpxFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.gpxFileChange.emit(input.files?.[0] ?? null);
  }
}
