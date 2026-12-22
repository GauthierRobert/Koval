import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PlanAiLevel } from '../../../../../models/plan-generation.model';
import { FOCUS_AREAS, LEVELS, PlanAiAnswers } from '../plan-ai.model';
import { RovingRadiosDirective } from '../../../../shared/roving-radios/roving-radios.directive';

/** The athlete: level, history, what to work on and what to avoid. */
@Component({
  selector: 'app-ai-athlete-step',
  standalone: true,
  imports: [RovingRadiosDirective, TranslatePipe],
  template: `
    <fieldset class="modal-field">
      <legend>{{ 'PLAN_AI.LEVEL_LABEL' | translate }}</legend>
      <div
        class="ai-cards ai-cards--described"
        role="radiogroup"
        appRovingRadios
        [attr.aria-label]="'PLAN_AI.LEVEL_LABEL' | translate"
      >
        @for (l of levels; track l) {
          <button
            type="button"
            role="radio"
            class="modal-option"
            [class.selected]="answers().level === l"
            [attr.aria-checked]="answers().level === l"
            (click)="patch.emit({ level: l })"
          >
            <span class="ai-option-text">
              <span class="ai-option-title">{{ 'PLAN_AI.LEVEL_' + l | translate }}</span>
              <span class="ai-option-desc">{{ 'PLAN_AI.LEVEL_' + l + '_DESC' | translate }}</span>
            </span>
          </button>
        }
      </div>
      @if (errors().includes('PLAN_AI.ERR_LEVEL')) {
        <p class="ai-error" role="alert">{{ 'PLAN_AI.ERR_LEVEL' | translate }}</p>
      }
    </fieldset>

    <div class="modal-form">
      <div class="modal-field">
        <label for="ai-years">{{ 'PLAN_AI.YEARS' | translate }}</label>
        <input
          id="ai-years"
          type="number"
          inputmode="numeric"
          min="0"
          max="60"
          [value]="answers().yearsTraining"
          (input)="patch.emit({ yearsTraining: num($event) })"
          [attr.aria-invalid]="errors().includes('PLAN_AI.ERR_YEARS') ? 'true' : null"
          [attr.aria-describedby]="errors().includes('PLAN_AI.ERR_YEARS') ? 'ai-years-error' : null"
        />
        @if (errors().includes('PLAN_AI.ERR_YEARS')) {
          <p id="ai-years-error" class="ai-error" role="alert">
            {{ 'PLAN_AI.ERR_YEARS' | translate }}
          </p>
        }
      </div>
      <div class="modal-field">
        <label for="ai-current">{{ 'PLAN_AI.CURRENT_HOURS' | translate }}</label>
        <input
          id="ai-current"
          type="number"
          inputmode="decimal"
          min="0"
          max="40"
          step="0.5"
          [value]="answers().currentWeeklyHours"
          (input)="patch.emit({ currentWeeklyHours: num($event) })"
          [attr.aria-invalid]="errors().includes('PLAN_AI.ERR_CURRENT_HOURS') ? 'true' : null"
          [attr.aria-describedby]="
            errors().includes('PLAN_AI.ERR_CURRENT_HOURS') ? 'ai-current-error' : null
          "
        />
        @if (errors().includes('PLAN_AI.ERR_CURRENT_HOURS')) {
          <p id="ai-current-error" class="ai-error" role="alert">
            {{ 'PLAN_AI.ERR_CURRENT_HOURS' | translate }}
          </p>
        }
      </div>
    </div>

    @if (focusAreas().length) {
      <fieldset class="modal-field">
        <legend>{{ 'PLAN_AI.FOCUS_LABEL' | translate }}</legend>
        <div class="ai-chips">
          @for (f of focusAreas(); track f) {
            <button
              type="button"
              class="ai-chip"
              [attr.aria-pressed]="answers().focusAreas.includes(f)"
              (click)="toggleFocus(f)"
            >
              {{ 'PLAN_AI.FOCUS.' + f | translate }}
            </button>
          }
        </div>
      </fieldset>
    }

    <div class="modal-field">
      <label for="ai-constraints">{{ 'PLAN_AI.CONSTRAINTS' | translate }}</label>
      <textarea
        id="ai-constraints"
        rows="2"
        maxlength="600"
        [value]="answers().constraints"
        [placeholder]="'PLAN_AI.CONSTRAINTS_PLACEHOLDER' | translate"
        (input)="patch.emit({ constraints: $any($event.target).value })"
      ></textarea>
    </div>
    <div class="modal-field">
      <label for="ai-preferences">{{ 'PLAN_AI.PREFERENCES' | translate }}</label>
      <textarea
        id="ai-preferences"
        rows="2"
        maxlength="600"
        [value]="answers().preferences"
        [placeholder]="'PLAN_AI.PREFERENCES_PLACEHOLDER' | translate"
        (input)="patch.emit({ preferences: $any($event.target).value })"
      ></textarea>
    </div>
  `,
  styleUrl: './plan-ai-steps.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AiAthleteStepComponent {
  readonly answers = input.required<PlanAiAnswers>();
  /** Keys of what is missing or wrong, once Continue was pressed. */
  readonly errors = input<string[]>([]);
  readonly patch = output<Partial<PlanAiAnswers>>();

  readonly levels: readonly PlanAiLevel[] = LEVELS;
  readonly focusAreas = computed(() => {
    const sport = this.answers().sport;
    return sport ? FOCUS_AREAS[sport] : [];
  });

  num(event: Event): number | null {
    const raw = (event.target as HTMLInputElement).value;
    return raw === '' ? null : Number(raw);
  }

  toggleFocus(area: string): void {
    const current = this.answers().focusAreas;
    this.patch.emit({
      focusAreas: current.includes(area) ? current.filter((f) => f !== area) : [...current, area],
    });
  }
}
