import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { DayCode } from '../../../../../models/plan-generation.model';
import { DAYS, PlanAiAnswers } from '../plan-ai.model';
import { RovingRadiosDirective } from '../../../../shared/roving-radios/roving-radios.directive';

/** When and how much: start, length, training days, sessions and hours. */
@Component({
  selector: 'app-ai-schedule-step',
  standalone: true,
  imports: [RovingRadiosDirective, TranslatePipe],
  template: `
    <div class="modal-form">
      <div class="modal-field">
        <label for="ai-start">{{ 'PLAN_AI.START_DATE' | translate }}</label>
        <input
          id="ai-start"
          type="date"
          [value]="answers().startDate"
          (change)="patch.emit({ startDate: $any($event.target).value })"
          [attr.aria-invalid]="errors().includes('PLAN_AI.ERR_START') ? 'true' : null"
          [attr.aria-describedby]="errors().includes('PLAN_AI.ERR_START') ? 'ai-start-error' : null"
        />
        @if (errors().includes('PLAN_AI.ERR_START')) {
          <p id="ai-start-error" class="ai-error" role="alert">
            {{ 'PLAN_AI.ERR_START' | translate }}
          </p>
        }
        <p class="modal-hint">{{ 'PLAN_AI.START_HINT' | translate }}</p>
      </div>
      <div class="modal-field">
        <label for="ai-weeks">{{ 'PLAN_AI.WEEKS' | translate }}</label>
        <input
          id="ai-weeks"
          type="number"
          inputmode="numeric"
          min="1"
          max="52"
          [value]="answers().durationWeeks"
          (input)="patch.emit({ durationWeeks: num($event) })"
          [attr.aria-invalid]="errors().includes('PLAN_AI.ERR_WEEKS') ? 'true' : null"
          [attr.aria-describedby]="errors().includes('PLAN_AI.ERR_WEEKS') ? 'ai-weeks-error' : null"
        />
        @if (errors().includes('PLAN_AI.ERR_WEEKS')) {
          <p id="ai-weeks-error" class="ai-error" role="alert">
            {{ 'PLAN_AI.ERR_WEEKS' | translate }}
          </p>
        }
        @if (answers().goalType === 'RACE' && answers().raceDate) {
          <p class="modal-hint">{{ 'PLAN_AI.WEEKS_FROM_RACE' | translate }}</p>
        } @else {
          <div class="ai-chips">
            @for (w of [4, 8, 12, 16]; track w) {
              <button
                type="button"
                class="ai-chip"
                [attr.aria-pressed]="answers().durationWeeks === w"
                (click)="patch.emit({ durationWeeks: w })"
              >
                {{ 'PLAN_AI.N_WEEKS' | translate: { count: w } }}
              </button>
            }
          </div>
        }
      </div>
    </div>
    @if (errors().includes('PLAN_AI.ERR_RACE_OUTSIDE')) {
      <p class="ai-error" role="alert">{{ 'PLAN_AI.ERR_RACE_OUTSIDE' | translate }}</p>
    }

    <fieldset class="modal-field">
      <legend>{{ 'PLAN_AI.TRAINING_DAYS' | translate }}</legend>
      <div class="ai-chips">
        @for (d of days; track d) {
          <button
            type="button"
            class="ai-chip"
            [attr.aria-pressed]="answers().trainingDays.includes(d)"
            (click)="toggleDay(d)"
          >
            {{ 'PLAN_AI.DAY_' + d | translate }}
          </button>
        }
      </div>
      @if (errors().includes('PLAN_AI.ERR_DAYS')) {
        <p class="ai-error" role="alert">{{ 'PLAN_AI.ERR_DAYS' | translate }}</p>
      }
    </fieldset>

    <fieldset class="modal-field">
      <legend>{{ 'PLAN_AI.LONG_DAY' | translate }}</legend>
      <div class="ai-chips">
        @for (d of answers().trainingDays; track d) {
          <button
            type="button"
            class="ai-chip"
            [attr.aria-pressed]="answers().longSessionDay === d"
            (click)="patch.emit({ longSessionDay: answers().longSessionDay === d ? null : d })"
          >
            {{ 'PLAN_AI.DAY_' + d | translate }}
          </button>
        }
      </div>
    </fieldset>

    <div class="modal-form">
      <div class="modal-field">
        <label for="ai-sessions">{{ 'PLAN_AI.SESSIONS_PER_WEEK' | translate }}</label>
        <input
          id="ai-sessions"
          type="number"
          inputmode="numeric"
          min="1"
          max="14"
          [value]="answers().sessionsPerWeek"
          (input)="patch.emit({ sessionsPerWeek: num($event) })"
          [attr.aria-invalid]="errors().includes('PLAN_AI.ERR_SESSIONS') ? 'true' : null"
          [attr.aria-describedby]="
            errors().includes('PLAN_AI.ERR_SESSIONS') ? 'ai-sessions-error' : null
          "
        />
        @if (errors().includes('PLAN_AI.ERR_SESSIONS')) {
          <p id="ai-sessions-error" class="ai-error" role="alert">
            {{ 'PLAN_AI.ERR_SESSIONS' | translate }}
          </p>
        }
      </div>
      <div class="modal-field">
        <label for="ai-hours">{{ 'PLAN_AI.AVAILABLE_HOURS' | translate }}</label>
        <input
          id="ai-hours"
          type="number"
          inputmode="decimal"
          min="1"
          max="40"
          step="0.5"
          [value]="answers().availableWeeklyHours"
          (input)="patch.emit({ availableWeeklyHours: num($event) })"
          [attr.aria-invalid]="errors().includes('PLAN_AI.ERR_HOURS') ? 'true' : null"
          [attr.aria-describedby]="errors().includes('PLAN_AI.ERR_HOURS') ? 'ai-hours-error' : null"
        />
        @if (errors().includes('PLAN_AI.ERR_HOURS')) {
          <p id="ai-hours-error" class="ai-error" role="alert">
            {{ 'PLAN_AI.ERR_HOURS' | translate }}
          </p>
        }
      </div>
      <div class="modal-field">
        <label for="ai-weekday">{{ 'PLAN_AI.WEEKDAY_MINUTES' | translate }}</label>
        <input
          id="ai-weekday"
          type="number"
          inputmode="numeric"
          min="20"
          max="600"
          step="5"
          [value]="answers().maxWeekdayMinutes"
          (input)="patch.emit({ maxWeekdayMinutes: num($event) })"
          [attr.aria-invalid]="errors().includes('PLAN_AI.ERR_WEEKDAY') ? 'true' : null"
          [attr.aria-describedby]="
            errors().includes('PLAN_AI.ERR_WEEKDAY') ? 'ai-weekday-error' : null
          "
        />
        @if (errors().includes('PLAN_AI.ERR_WEEKDAY')) {
          <p id="ai-weekday-error" class="ai-error" role="alert">
            {{ 'PLAN_AI.ERR_WEEKDAY' | translate }}
          </p>
        }
      </div>
      <fieldset class="modal-field">
        <legend>{{ 'PLAN_AI.INDOOR' | translate }}</legend>
        <div
          class="ui-seg"
          role="radiogroup"
          appRovingRadios
          [attr.aria-label]="'PLAN_AI.INDOOR' | translate"
        >
          @for (opt of indoorOptions; track opt.key) {
            <button
              type="button"
              role="radio"
              class="ui-seg__btn"
              [attr.aria-checked]="answers().indoorTrainer === opt.value"
              (click)="patch.emit({ indoorTrainer: opt.value })"
            >
              {{ opt.key | translate }}
            </button>
          }
        </div>
      </fieldset>
    </div>
  `,
  styleUrl: './plan-ai-steps.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AiScheduleStepComponent {
  readonly answers = input.required<PlanAiAnswers>();
  /** Keys of what is missing or wrong, once Continue was pressed. */
  readonly errors = input<string[]>([]);
  readonly patch = output<Partial<PlanAiAnswers>>();

  readonly days = DAYS;
  readonly indoorOptions = [
    { key: 'PLAN_AI.YES', value: true },
    { key: 'PLAN_AI.NO', value: false },
  ];

  num(event: Event): number | null {
    const raw = (event.target as HTMLInputElement).value;
    return raw === '' ? null : Number(raw);
  }

  /** Days stay in week order; a removed day is no longer the long-session day. */
  toggleDay(day: DayCode): void {
    const a = this.answers();
    const on = a.trainingDays.includes(day);
    const trainingDays = DAYS.filter((d) => (d === day ? !on : a.trainingDays.includes(d)));
    this.patch.emit({
      trainingDays,
      longSessionDay: on && a.longSessionDay === day ? null : a.longSessionDay,
    });
  }
}
