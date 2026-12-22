import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ClubGroup, ClubMember } from '../../../../../../../services/club.service';
import { SessionFormPayload } from '../session-form-mapper';
import { SessionFormProblems } from '../session-form-problems';
import { IconComponent } from '../../../../../../shared/icon/icon.component';

/** "Who can join" block: group, capacity, responsible coach, open-to-all delay. */
@Component({
  selector: 'app-session-who-section',
  standalone: true,
  imports: [FormsModule, TranslatePipe, IconComponent],
  styleUrl: '../session-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fieldset class="sf-section">
      <legend class="sf-head">
        <span class="sf-head__icon" aria-hidden="true">
          <svg appIcon="users" width="16" height="16" stroke-width="2"></svg>
        </span>
        <span class="sf-head__title">{{ 'CLUB_SESSIONS.FORM_SECTION_WHO' | translate }}</span>
      </legend>
      <div class="modal-form">
        @if (clubGroups.length > 0) {
          <label class="modal-field">
            <span class="modal-label">{{ 'CLUB_SESSIONS.FORM_LABEL_GROUP' | translate }}</span>
            <select [(ngModel)]="form['clubGroupId']">
              <option value="">{{ 'CLUB_SESSIONS.FORM_GROUP_ALL_MEMBERS' | translate }}</option>
              @for (g of clubGroups; track g.id) {
                <option [value]="g.id">{{ g.name }}</option>
              }
            </select>
          </label>
        }
        <label class="modal-field">
          <span class="modal-label">
            {{ 'CLUB_SESSIONS.FORM_LABEL_MAX_PARTICIPANTS' | translate }}
            <span class="sf-optional">{{ 'CLUB_SESSIONS.FORM_OPTIONAL' | translate }}</span>
          </span>
          <input
            type="number"
            inputmode="numeric"
            [(ngModel)]="form['maxParticipants']"
            [placeholder]="'CLUB_SESSIONS.FORM_PLACEHOLDER_MAX_PARTICIPANTS' | translate"
            min="1"
            data-field="maxParticipants"
            [attr.aria-invalid]="problems.maxParticipants ? 'true' : null"
            data-testid="form-max-participants"
          />
          @if (problems.maxParticipants; as key) {
            <span class="modal-error" role="alert">{{ key | translate }}</span>
          }
        </label>
        @if (coachMembers.length > 0) {
          <label class="modal-field">
            <span class="modal-label">{{
              'CLUB_SESSIONS.FORM_LABEL_RESPONSIBLE_COACH' | translate
            }}</span>
            <select [(ngModel)]="form['responsibleCoachId']">
              <option value="">{{ 'CLUB_SESSIONS.FORM_COACH_NONE' | translate }}</option>
              @for (m of coachMembers; track m.userId) {
                <option [value]="m.userId">{{ m.displayName }}</option>
              }
            </select>
          </label>
        }
      </div>
      <!-- Without a group, everyone can join already. -->
      @if (form['clubGroupId']) {
        <label class="sf-toggle">
          <input type="checkbox" [(ngModel)]="form['openToAll']" />
          <span class="sf-switch" aria-hidden="true"></span>
          <span class="sf-toggle__text">
            <span class="sf-toggle__title">{{
              'CLUB_SESSIONS.FORM_FIELD_OPEN_TO_ALL' | translate
            }}</span>
            <span class="modal-hint">{{ 'CLUB_SESSIONS.FORM_HINT_OPEN_TO_ALL' | translate }}</span>
          </span>
        </label>
        @if (form['openToAll']) {
          <div class="modal-form sf-nested">
            <label class="modal-field">
              <span class="modal-label">{{
                'CLUB_SESSIONS.FORM_LABEL_OPEN_TO_ALL_DELAY' | translate
              }}</span>
              <input
                type="number"
                inputmode="numeric"
                [(ngModel)]="form['openToAllDelayValue']"
                min="1"
                data-field="openDelay"
                [attr.aria-invalid]="problems.openDelay ? 'true' : null"
                [placeholder]="'CLUB_SESSIONS.FORM_PLACEHOLDER_OPEN_TO_ALL_DELAY' | translate"
              />
              @if (problems.openDelay; as key) {
                <span class="modal-error" role="alert">{{ key | translate }}</span>
              }
            </label>
            <label class="modal-field">
              <span class="modal-label">{{
                'CLUB_SESSIONS.FORM_LABEL_DELAY_UNIT' | translate
              }}</span>
              <select [(ngModel)]="form['openToAllDelayUnit']">
                <option value="DAYS">{{ 'CLUB_SESSIONS.FORM_DELAY_UNIT_DAYS' | translate }}</option>
                <option value="HOURS">
                  {{ 'CLUB_SESSIONS.FORM_DELAY_UNIT_HOURS' | translate }}
                </option>
              </select>
            </label>
          </div>
        }
      }
    </fieldset>
  `,
})
export class SessionWhoSectionComponent {
  @Input({ required: true }) form!: SessionFormPayload;
  @Input() clubGroups: ClubGroup[] = [];
  @Input() coachMembers: ClubMember[] = [];
  @Input() problems: SessionFormProblems = {};
}
