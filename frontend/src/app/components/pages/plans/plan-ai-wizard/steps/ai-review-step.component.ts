import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { PlanAiAnswers, PlanAiStep } from '../plan-ai.model';

/** Everything the AI will receive, each group with a way back to edit it. */
@Component({
  selector: 'app-ai-review-step',
  standalone: true,
  imports: [TranslatePipe, DatePipe],
  template: `
    @let a = answers();
    <dl class="review">
      <div class="review-group">
        <dt>{{ 'PLAN_AI.STEP_GOAL' | translate }}</dt>
        <dd>
          {{ 'PLAN_AI.SPORT_' + a.sport | translate }} ·
          {{ 'PLAN_AI.GOAL_' + a.goalType | translate }}
          @if (a.goal.trim()) {
            <span class="review-quote">“{{ a.goal.trim() }}”</span>
          }
        </dd>
        <button type="button" class="btn-ghost-neutral review-edit" (click)="edit.emit('goal')">
          {{ 'COMMON.EDIT' | translate }}
        </button>
      </div>
      @if (a.goalType === 'RACE') {
        <div class="review-group">
          <dt>{{ 'PLAN_AI.STEP_RACE' | translate }}</dt>
          <dd>
            {{ a.raceName }} · {{ a.raceDate | date: 'mediumDate' }}
            @if (a.raceDistance.trim()) {
              · {{ a.raceDistance }}
            }
            @if (a.targetTime.trim()) {
              · {{ a.targetTime }}
            }
            @if (a.goalId) {
              <span class="review-linked">{{ 'PLAN_AI.REVIEW_GOAL_LINKED' | translate }}</span>
            }
          </dd>
          <button type="button" class="btn-ghost-neutral review-edit" (click)="edit.emit('race')">
            {{ 'COMMON.EDIT' | translate }}
          </button>
        </div>
      }
      <div class="review-group">
        <dt>{{ 'PLAN_AI.STEP_SCHEDULE' | translate }}</dt>
        <dd>
          {{
            'PLAN_AI.REVIEW_SCHEDULE'
              | translate
                : {
                    start: (a.startDate | date: 'mediumDate'),
                    weeks: a.durationWeeks,
                    sessions: a.sessionsPerWeek,
                  }
          }}
          <br />
          @for (d of a.trainingDays; track d; let last = $last) {
            {{ 'PLAN_AI.DAY_' + d | translate }}{{ last ? '' : ', ' }}
          }
          @if (a.availableWeeklyHours) {
            · {{ 'PLAN_AI.REVIEW_HOURS' | translate: { hours: a.availableWeeklyHours } }}
          }
        </dd>
        <button type="button" class="btn-ghost-neutral review-edit" (click)="edit.emit('schedule')">
          {{ 'COMMON.EDIT' | translate }}
        </button>
      </div>
      <div class="review-group">
        <dt>{{ 'PLAN_AI.STEP_ATHLETE' | translate }}</dt>
        <dd>
          {{ 'PLAN_AI.LEVEL_' + a.level | translate }}
          @for (f of a.focusAreas; track f) {
            · {{ 'PLAN_AI.FOCUS.' + f | translate }}
          }
        </dd>
        <button type="button" class="btn-ghost-neutral review-edit" (click)="edit.emit('athlete')">
          {{ 'COMMON.EDIT' | translate }}
        </button>
      </div>
    </dl>
    <p class="modal-notice modal-notice--info">{{ 'PLAN_AI.REVIEW_NOTE' | translate }}</p>
  `,
  styles: `
    .review {
      display: flex;
      flex-direction: column;
      gap: var(--space-sm);
      margin: 0;
    }

    .review-group {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 2px var(--space-sm);
      align-items: center;
      padding: var(--space-sm) 12px;
      border-radius: var(--radius-md);
      background: var(--overlay-5);
    }

    .review-linked {
      display: block;
      color: var(--text-muted);
      font-size: var(--text-sm);
    }
    dt {
      grid-column: 1;
      font-size: var(--text-xs);
      font-weight: var(--weight-semibold);
      color: var(--text-dim);
    }

    dd {
      grid-column: 1;
      margin: 0;
      font-size: var(--text-sm);
      line-height: 1.45;
      overflow-wrap: anywhere;
    }

    .review-edit {
      grid-column: 2;
      grid-row: 1 / span 2;
      min-height: 32px;
      padding: 4px 10px;
      font-size: var(--text-xs);
    }

    .modal-notice {
      margin-top: var(--space-md);
    }

    .review-quote {
      display: block;
      color: var(--text-muted);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AiReviewStepComponent {
  readonly answers = input.required<PlanAiAnswers>();
  readonly edit = output<PlanAiStep>();
}
