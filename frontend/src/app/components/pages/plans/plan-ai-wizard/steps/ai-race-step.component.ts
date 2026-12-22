import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { goalDate, RaceGoal } from '../../../../../services/race-goal.service';
import { goalAnswers, PlanAiAnswers } from '../plan-ai.model';

/** The race: picked from the athlete's goals or typed in. */
@Component({
  selector: 'app-ai-race-step',
  standalone: true,
  imports: [TranslatePipe, DatePipe],
  template: `
    @if (goals().length) {
      <fieldset class="modal-field">
        <legend>{{ 'PLAN_AI.RACE_FROM_GOALS' | translate }}</legend>
        <div class="ai-chips">
          @for (g of goals(); track g.id) {
            <button
              type="button"
              class="ai-chip"
              [attr.aria-pressed]="answers().goalId === g.id"
              (click)="toggleGoal(g)"
            >
              {{ g.title }} · {{ goalDateOf(g) | date: 'mediumDate' }}
            </button>
          }
        </div>
        <p class="modal-hint" data-testid="plan-ai-goal-hint">
          {{ (answers().goalId ? 'PLAN_AI.GOAL_LINKED' : 'PLAN_AI.GOAL_LINK_HINT') | translate }}
        </p>
      </fieldset>
    }

    <div class="modal-form">
      <div class="modal-field modal-field--full">
        <label for="ai-race-name">{{ 'PLAN_AI.RACE_NAME' | translate }}</label>
        <input
          id="ai-race-name"
          type="text"
          maxlength="120"
          [value]="answers().raceName"
          [placeholder]="'PLAN_AI.RACE_NAME_PLACEHOLDER' | translate"
          (input)="patch.emit({ raceName: $any($event.target).value })"
          [attr.aria-invalid]="errors().includes('PLAN_AI.ERR_RACE_NAME') ? 'true' : null"
          [attr.aria-describedby]="
            errors().includes('PLAN_AI.ERR_RACE_NAME') ? 'ai-race-name-error' : null
          "
        />
        @if (errors().includes('PLAN_AI.ERR_RACE_NAME')) {
          <p id="ai-race-name-error" class="ai-error" role="alert">
            {{ 'PLAN_AI.ERR_RACE_NAME' | translate }}
          </p>
        }
      </div>
      <div class="modal-field">
        <label for="ai-race-date">{{ 'PLAN_AI.RACE_DATE' | translate }}</label>
        <input
          id="ai-race-date"
          type="date"
          [min]="minDate()"
          [value]="answers().raceDate"
          (change)="patch.emit({ raceDate: $any($event.target).value })"
          [attr.aria-invalid]="errors().includes('PLAN_AI.ERR_RACE_DATE') ? 'true' : null"
          [attr.aria-describedby]="
            errors().includes('PLAN_AI.ERR_RACE_DATE') ? 'ai-race-date-error' : null
          "
        />
        @if (errors().includes('PLAN_AI.ERR_RACE_DATE')) {
          <p id="ai-race-date-error" class="ai-error" role="alert">
            {{ 'PLAN_AI.ERR_RACE_DATE' | translate }}
          </p>
        }
      </div>
      <div class="modal-field">
        <label for="ai-race-distance">{{ 'PLAN_AI.RACE_DISTANCE' | translate }}</label>
        <input
          id="ai-race-distance"
          type="text"
          maxlength="120"
          [value]="answers().raceDistance"
          [placeholder]="'PLAN_AI.RACE_DISTANCE_PLACEHOLDER' | translate"
          (input)="patch.emit({ raceDistance: $any($event.target).value })"
        />
      </div>
      <div class="modal-field modal-field--full">
        <label for="ai-race-target">{{ 'PLAN_AI.RACE_TARGET' | translate }}</label>
        <input
          id="ai-race-target"
          type="text"
          maxlength="60"
          [value]="answers().targetTime"
          [placeholder]="'PLAN_AI.RACE_TARGET_PLACEHOLDER' | translate"
          (input)="patch.emit({ targetTime: $any($event.target).value })"
        />
      </div>
    </div>
  `,
  styleUrl: './plan-ai-steps.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AiRaceStepComponent {
  readonly answers = input.required<PlanAiAnswers>();
  /** Upcoming goals with a date. */
  readonly goals = input<RaceGoal[]>([]);
  readonly minDate = input('');
  /** Keys of what is missing or wrong, once Continue was pressed. */
  readonly errors = input<string[]>([]);
  readonly patch = output<Partial<PlanAiAnswers>>();

  goalDateOf(goal: RaceGoal): string | undefined {
    return goalDate(goal);
  }

  /** Picks a goal (its details fill the fields and the plan is linked to it); picking it again unlinks it. */
  toggleGoal(goal: RaceGoal): void {
    if (this.answers().goalId === goal.id) {
      this.patch.emit({ goalId: null });
      return;
    }
    this.patch.emit(goalAnswers(goal, this.minDate()));
  }
}
