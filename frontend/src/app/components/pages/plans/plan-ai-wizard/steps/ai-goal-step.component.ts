import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SportIconComponent } from '../../../../shared/sport-icon/sport-icon.component';
import { PlanAiGoalType, PlanAiSport } from '../../../../../models/plan-generation.model';
import { GOAL_TYPES, PlanAiAnswers, SPORTS } from '../plan-ai.model';
import { RovingRadiosDirective } from '../../../../shared/roving-radios/roving-radios.directive';

/** Sport and goal: the two choices everything else depends on. */
@Component({
  selector: 'app-ai-goal-step',
  standalone: true,
  imports: [RovingRadiosDirective, TranslatePipe, SportIconComponent],
  template: `
    <fieldset class="modal-field">
      <legend>{{ 'PLAN_AI.SPORT_LABEL' | translate }}</legend>
      <div
        class="ai-cards"
        role="radiogroup"
        appRovingRadios
        [attr.aria-label]="'PLAN_AI.SPORT_LABEL' | translate"
      >
        @for (s of sports; track s) {
          <button
            type="button"
            role="radio"
            class="modal-option"
            [class.selected]="answers().sport === s"
            [attr.aria-checked]="answers().sport === s"
            (click)="pickSport(s)"
          >
            <app-sport-icon [sport]="s === 'TRIATHLON' ? 'BRICK' : s" [size]="20" />
            <span class="ai-option-title">{{ 'PLAN_AI.SPORT_' + s | translate }}</span>
          </button>
        }
      </div>
      @if (errors().includes('PLAN_AI.ERR_SPORT')) {
        <p class="ai-error" role="alert">{{ 'PLAN_AI.ERR_SPORT' | translate }}</p>
      }
    </fieldset>

    <fieldset class="modal-field">
      <legend>{{ 'PLAN_AI.GOAL_LABEL' | translate }}</legend>
      <div
        class="ai-rows"
        role="radiogroup"
        appRovingRadios
        [attr.aria-label]="'PLAN_AI.GOAL_LABEL' | translate"
      >
        @for (g of goalTypes; track g) {
          <button
            type="button"
            role="radio"
            class="modal-option"
            [class.selected]="answers().goalType === g"
            [attr.aria-checked]="answers().goalType === g"
            (click)="patch.emit({ goalType: g })"
          >
            <span class="ai-option-text">
              <span class="ai-option-title">{{ 'PLAN_AI.GOAL_' + g | translate }}</span>
              <span class="ai-option-desc">{{ 'PLAN_AI.GOAL_' + g + '_DESC' | translate }}</span>
            </span>
          </button>
        }
      </div>
      @if (errors().includes('PLAN_AI.ERR_GOAL')) {
        <p class="ai-error" role="alert">{{ 'PLAN_AI.ERR_GOAL' | translate }}</p>
      }
    </fieldset>

    <div class="modal-field">
      <label for="ai-goal-text">{{ 'PLAN_AI.GOAL_TEXT_LABEL' | translate }}</label>
      <textarea
        id="ai-goal-text"
        rows="2"
        maxlength="300"
        [value]="answers().goal"
        [placeholder]="'PLAN_AI.GOAL_TEXT_PLACEHOLDER' | translate"
        (input)="patch.emit({ goal: $any($event.target).value })"
      ></textarea>
    </div>
  `,
  styleUrl: './plan-ai-steps.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AiGoalStepComponent {
  readonly answers = input.required<PlanAiAnswers>();
  /** Keys of what is missing or wrong, once Continue was pressed. */
  readonly errors = input<string[]>([]);
  readonly patch = output<Partial<PlanAiAnswers>>();

  readonly sports = SPORTS;
  readonly goalTypes: readonly PlanAiGoalType[] = GOAL_TYPES;

  /** Focus areas are per sport: changing sport clears them. */
  pickSport(sport: PlanAiSport): void {
    if (sport !== this.answers().sport) this.patch.emit({ sport, focusAreas: [] });
  }
}
