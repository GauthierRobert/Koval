import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalShellComponent } from '../../../../../../shared/modal-shell/modal-shell.component';
import { SaveErrorComponent } from '../../../../../../shared/save-error/save-error.component';
import { focusFirstInvalid } from '../../../../../../../utils/focus-invalid.util';
import { ClubRaceGoalResponse } from '../../../../../../../models/club.model';
import { isTargetTime, RacePriority, parseRaceDate } from '../race-goals.utils';
import { uiLocale } from '../../../../../../../utils/locale.util';
import {
  SegmentedComponent,
  SegmentedOption,
} from '../../../../../../shared/segmented/segmented.component';

export interface AddRaceGoalForm {
  priority: RacePriority;
  targetTime: string;
  notes: string;
}

/** Adds a club race to the current athlete's own goals (priority, target time, notes). */
@Component({
  selector: 'app-add-race-goal-modal',
  standalone: true,
  imports: [
    SegmentedComponent,
    DatePipe,
    FormsModule,
    TranslatePipe,
    ModalShellComponent,
    SaveErrorComponent,
  ],
  template: `
    <app-modal-shell
      #modal
      size="sm"
      [unsaved]="hasChanges()"
      data-testid="add-race-goal-modal"
      [title]="'CLUB_RACE_GOALS.ADD_MODAL_TITLE' | translate"
      [subtitle]="goal().title"
      [dismissible]="!saving()"
      (closed)="cancelled.emit()"
    >
      <form class="modal-stack" id="add-race-goal-form" (ngSubmit)="submit()">
        @if (raceDate || goal().distance || goal().location) {
          <p class="race-meta ui-meta">
            @if (raceDate) {
              <span>{{ raceDate | date: 'EEE d MMM y' : undefined : locale }}</span>
            }
            @if (goal().distance) {
              <span>{{ goal().distance }}</span>
            }
            @if (goal().location) {
              <span>{{ goal().location }}</span>
            }
          </p>
        }

        <fieldset class="modal-field">
          <legend>{{ 'CLUB_RACE_GOALS.ADD_FIELD_PRIORITY' | translate }}</legend>
          <app-segmented
            label="CLUB_RACE_GOALS.ADD_FIELD_PRIORITY"
            [options]="priorities"
            [value]="form.priority"
            [fill]="true"
            (valueChange)="form.priority = $event"
          />
          <span class="modal-hint">{{
            'CLUB_RACE_GOALS.PRIORITY_HINT_' + form.priority | translate
          }}</span>
        </fieldset>

        <label class="modal-field">
          <span class="modal-label">
            {{ 'CLUB_RACE_GOALS.ADD_FIELD_TARGET_TIME' | translate }}
            <span class="optional">{{ 'CLUBS_LIST.FORM_OPTIONAL' | translate }}</span>
          </span>
          <input
            name="targetTime"
            type="text"
            inputmode="numeric"
            autocomplete="off"
            enterkeyhint="next"
            [(ngModel)]="form.targetTime"
            (blur)="checkTime()"
            [attr.aria-invalid]="badTime() ? 'true' : null"
            aria-describedby="target-time-note"
            [placeholder]="'CLUB_RACE_GOALS.ADD_FIELD_TARGET_TIME_PLACEHOLDER' | translate"
          />
          @if (badTime()) {
            <span id="target-time-note" class="modal-error" role="alert">{{
              'CLUB_RACE_GOALS.TARGET_TIME_INVALID' | translate
            }}</span>
          } @else {
            <span id="target-time-note" class="modal-hint">{{
              'CLUB_RACE_GOALS.TARGET_TIME_HINT' | translate
            }}</span>
          }
        </label>

        <label class="modal-field">
          <span class="modal-label">
            {{ 'CLUB_RACE_GOALS.ADD_FIELD_NOTES' | translate }}
            <span class="optional">{{ 'CLUBS_LIST.FORM_OPTIONAL' | translate }}</span>
          </span>
          <textarea
            name="notes"
            rows="3"
            [(ngModel)]="form.notes"
            [placeholder]="'CLUB_RACE_GOALS.ADD_FIELD_NOTES_PLACEHOLDER' | translate"
          ></textarea>
        </label>
        <app-save-error [error]="saveError()" />
      </form>

      <div modal-footer>
        <button
          type="button"
          class="btn-ghost-neutral"
          [disabled]="saving()"
          (click)="modal.dismiss()"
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
      .race-meta {
        margin: 0;
      }
      .optional {
        margin-left: var(--space-xs);
        font-weight: var(--weight-regular);
        color: var(--text-dim);
      }
      textarea {
        resize: vertical;
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AddRaceGoalModalComponent {
  readonly goal = input.required<ClubRaceGoalResponse>();
  readonly saving = input(false);
  readonly saveError = input<unknown>(null);
  readonly confirmed = output<AddRaceGoalForm>();
  readonly cancelled = output<void>();

  readonly priorities: SegmentedOption<RacePriority>[] = (['A', 'B', 'C'] as const).map((p) => ({
    value: p,
    label: `CLUB_RACE_GOALS.PRIORITY_SHORT_${p}`,
  }));
  readonly locale = uiLocale();
  form: AddRaceGoalForm = { priority: 'A', targetTime: '', notes: '' };

  readonly badTime = signal(false);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  hasChanges(): boolean {
    return this.form.priority !== 'A' || !!this.form.targetTime || !!this.form.notes;
  }

  checkTime(): void {
    const time = this.form.targetTime.trim();
    this.badTime.set(!!time && !isTargetTime(time));
  }

  get raceDate(): Date | null {
    return parseRaceDate(this.goal().raceDate);
  }

  submit(): void {
    if (this.saving()) return;
    this.checkTime();
    if (this.badTime()) {
      focusFirstInvalid(this.host, this.injector);
      return;
    }
    this.confirmed.emit({ ...this.form });
  }
}
