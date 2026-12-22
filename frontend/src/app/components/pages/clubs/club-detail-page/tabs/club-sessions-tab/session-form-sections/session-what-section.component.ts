import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { SportIconComponent } from '../../../../../../shared/sport-icon/sport-icon.component';
import { IconComponent } from '../../../../../../shared/icon/icon.component';
import { SessionFormPayload } from '../session-form-mapper';
import { SessionFormProblems } from '../session-form-problems';
import { sessionSportIcon } from './session-form-format';

/** "Session" block shared by every session dialog: sport, title, description. */
@Component({
  selector: 'app-session-what-section',
  standalone: true,
  imports: [FormsModule, TranslatePipe, SportIconComponent, IconComponent],
  styleUrl: '../session-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fieldset class="sf-section">
      <legend class="sf-head">
        <span class="sf-head__icon" aria-hidden="true">
          <svg appIcon="workout" width="16" height="16" stroke-width="2"></svg>
        </span>
        <span class="sf-head__title">{{ 'CLUB_SESSIONS.FORM_SECTION_WHAT' | translate }}</span>
      </legend>

      <label class="modal-field">
        <span class="modal-label">{{ 'CLUB_SESSIONS.FORM_FIELD_TITLE' | translate }}</span>
        <input
          type="text"
          class="sf-title-input"
          cdkFocusInitial
          autocomplete="off"
          enterkeyhint="next"
          [(ngModel)]="form['title']"
          [placeholder]="'CLUB_SESSIONS.FORM_PLACEHOLDER_TITLE' | translate"
          maxlength="120"
          data-field="title"
          [attr.aria-invalid]="problems.title ? 'true' : null"
          data-testid="form-session-title"
        />
        @if (problems.title; as key) {
          <span class="modal-error" role="alert">{{ key | translate }}</span>
        }
      </label>

      <div
        class="modal-field"
        role="radiogroup"
        [attr.aria-label]="'CLUB_SESSIONS.FORM_FIELD_SPORT' | translate"
        data-testid="form-session-sport"
      >
        <span class="modal-label" aria-hidden="true">{{
          'CLUB_SESSIONS.FORM_FIELD_SPORT' | translate
        }}</span>
        <div class="sf-chips">
          @for (s of sports; track s) {
            <label class="sf-chip sf-chip--sport" [attr.data-testid]="'form-session-sport-' + s">
              <input type="radio" name="session-sport" [value]="s" [(ngModel)]="form['sport']" />
              <app-sport-icon [sport]="icon(s)" [size]="16" />
              {{ 'SPORT.' + s | translate }}
            </label>
          }
        </div>
      </div>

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
  @Input() problems: SessionFormProblems = {};

  readonly icon = sessionSportIcon;
}
