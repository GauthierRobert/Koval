import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { SessionFormPayload } from '../session-form-mapper';

/** "Session" block shared by every session dialog: title, sport, description. */
@Component({
  selector: 'app-session-what-section',
  standalone: true,
  imports: [FormsModule, TranslatePipe],
  styleUrl: '../session-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fieldset class="sf-section">
      <legend class="sf-section__title">
        {{ 'CLUB_SESSIONS.FORM_SECTION_WHAT' | translate }}
      </legend>
      <label class="modal-field">
        <span class="modal-label">{{ 'CLUB_SESSIONS.FORM_FIELD_TITLE' | translate }}</span>
        <input
          type="text"
          cdkFocusInitial
          autocomplete="off"
          enterkeyhint="next"
          [(ngModel)]="form['title']"
          [placeholder]="'CLUB_SESSIONS.FORM_PLACEHOLDER_TITLE' | translate"
          maxlength="120"
          data-testid="form-session-title"
        />
      </label>
      <label class="modal-field">
        <span class="modal-label">{{ 'CLUB_SESSIONS.FORM_FIELD_SPORT' | translate }}</span>
        <select [(ngModel)]="form['sport']" data-testid="form-session-sport">
          @for (s of sports; track s) {
            <option [value]="s">{{ 'SPORT.' + s | translate }}</option>
          }
        </select>
      </label>
      <label class="modal-field">
        <span class="modal-label">
          {{ 'CLUB_SESSIONS.FORM_LABEL_DESCRIPTION' | translate }}
          <span class="sf-optional">{{ 'CLUB_SESSIONS.FORM_OPTIONAL' | translate }}</span>
        </span>
        <textarea
          [(ngModel)]="form['description']"
          [placeholder]="'CLUB_SESSIONS.FORM_PLACEHOLDER_DESCRIPTION' | translate"
          rows="3"
          data-testid="form-session-description"
        ></textarea>
      </label>
    </fieldset>
  `,
})
export class SessionWhatSectionComponent {
  @Input({ required: true }) form!: SessionFormPayload;
  @Input() sports: readonly string[] = [];
}
