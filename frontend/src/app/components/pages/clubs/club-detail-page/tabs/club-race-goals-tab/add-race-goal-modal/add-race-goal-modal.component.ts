import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { ModalShellComponent } from '../../../../../../shared/modal-shell/modal-shell.component';
import { ClubRaceGoalResponse } from '../../../../../../../models/club.model';
import { RacePriority, parseRaceDate } from '../race-goals.utils';
import { uiLocale } from '../../../../../../../utils/locale.util';

export interface AddRaceGoalForm {
  priority: RacePriority;
  targetTime: string;
  notes: string;
}

/** Adds a club race to the current athlete's own goals (priority, target time, notes). */
@Component({
  selector: 'app-add-race-goal-modal',
  standalone: true,
  imports: [DatePipe, FormsModule, TranslateModule, ModalShellComponent],
  template: `
    <app-modal-shell
      size="sm"
      [title]="'CLUB_RACE_GOALS.ADD_MODAL_TITLE' | translate"
      [closeOnBackdrop]="!saving()"
      (closed)="!saving() && cancelled.emit()"
    >
      <div class="race">
        <span class="race__title">{{ goal().title }}</span>
        <span class="ui-meta">
          @if (raceDate) {
            <span>{{ raceDate | date: 'EEE d MMM y' : undefined : locale }}</span>
          }
          @if (goal().distance) {
            <span>{{ goal().distance }}</span>
          }
          @if (goal().location) {
            <span>{{ goal().location }}</span>
          }
        </span>
      </div>

      <form class="form" id="add-race-goal-form" (ngSubmit)="submit()">
        <fieldset class="field">
          <legend class="field__label">
            {{ 'CLUB_RACE_GOALS.ADD_FIELD_PRIORITY' | translate }}
          </legend>
          <div class="ui-seg prio">
            @for (p of priorities; track p) {
              <button
                type="button"
                class="ui-seg__btn"
                [attr.aria-pressed]="form.priority === p"
                (click)="form.priority = p"
              >
                {{ 'CLUB_RACE_GOALS.PRIORITY_SHORT_' + p | translate }}
              </button>
            }
          </div>
          <span class="field__hint">{{
            'CLUB_RACE_GOALS.PRIORITY_HINT_' + form.priority | translate
          }}</span>
        </fieldset>

        <label class="field">
          <span class="field__label">
            {{ 'CLUB_RACE_GOALS.ADD_FIELD_TARGET_TIME' | translate }}
            <span class="field__optional">{{ 'CLUBS_LIST.FORM_OPTIONAL' | translate }}</span>
          </span>
          <input
            name="targetTime"
            type="text"
            inputmode="numeric"
            [(ngModel)]="form.targetTime"
            [placeholder]="'CLUB_RACE_GOALS.ADD_FIELD_TARGET_TIME_PLACEHOLDER' | translate"
          />
        </label>

        <label class="field">
          <span class="field__label">
            {{ 'CLUB_RACE_GOALS.ADD_FIELD_NOTES' | translate }}
            <span class="field__optional">{{ 'CLUBS_LIST.FORM_OPTIONAL' | translate }}</span>
          </span>
          <textarea
            name="notes"
            rows="3"
            [(ngModel)]="form.notes"
            [placeholder]="'CLUB_RACE_GOALS.ADD_FIELD_NOTES_PLACEHOLDER' | translate"
          ></textarea>
        </label>
      </form>

      <div modal-footer class="actions">
        <button
          type="button"
          class="btn-secondary"
          [disabled]="saving()"
          (click)="cancelled.emit()"
        >
          {{ 'CLUB_RACE_GOALS.ADD_BTN_CANCEL' | translate }}
        </button>
        <button type="submit" form="add-race-goal-form" class="btn-primary" [disabled]="saving()">
          @if (saving()) {
            <span class="btn-spinner"></span>
          }
          {{ 'CLUB_RACE_GOALS.ADD_BTN_CONFIRM' | translate }}
        </button>
      </div>
    </app-modal-shell>
  `,
  styles: [
    `
      .race {
        display: flex;
        flex-direction: column;
        gap: 2px;
        padding: 12px;
        background: var(--overlay-3);
        border: 1px solid var(--glass-border);
        border-radius: var(--radius-md);
      }
      .race__title {
        font-size: var(--text-base);
        font-weight: var(--weight-semibold);
        color: var(--text-color);
      }
      .form {
        display: flex;
        flex-direction: column;
        gap: var(--space-md);
      }
      .field {
        display: flex;
        flex-direction: column;
        gap: 6px;
        margin: 0;
        padding: 0;
        border: none;
        min-width: 0;
      }
      .field__label {
        padding: 0;
        font-size: var(--text-sm);
        font-weight: var(--weight-semibold);
        color: var(--text-color);
      }
      .field__optional {
        margin-left: 4px;
        font-weight: var(--weight-regular);
        color: var(--text-dim);
      }
      .field__hint {
        font-size: var(--text-sm);
        color: var(--text-dim);
      }
      .field input,
      .field textarea {
        width: 100%;
        box-sizing: border-box;
      }
      .field textarea {
        resize: vertical;
      }
      .prio {
        align-self: flex-start;
      }
      .actions {
        display: flex;
        justify-content: flex-end;
        gap: var(--space-sm);
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AddRaceGoalModalComponent {
  readonly goal = input.required<ClubRaceGoalResponse>();
  readonly saving = input(false);
  readonly confirmed = output<AddRaceGoalForm>();
  readonly cancelled = output<void>();

  readonly priorities: RacePriority[] = ['A', 'B', 'C'];
  readonly locale = uiLocale();
  form: AddRaceGoalForm = { priority: 'A', targetTime: '', notes: '' };

  get raceDate(): Date | null {
    return parseRaceDate(this.goal().raceDate);
  }

  submit(): void {
    if (this.saving()) return;
    this.confirmed.emit({ ...this.form });
  }
}
