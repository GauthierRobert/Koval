import { ChangeDetectionStrategy, Component, input, linkedSignal, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { TrainingPlan } from '../../../../models/plan.model';

export interface PlanMeta {
  title: string;
  description?: string;
}

/** Title and description of a plan, edited in place of the page header. */
@Component({
  selector: 'app-plan-meta-form',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    <form class="ui-panel" (submit)="$event.preventDefault(); save()">
      <div class="form-row">
        <label for="plan-edit-title">{{ 'PLANS.FIELD_TITLE' | translate }}</label>
        <input
          id="plan-edit-title"
          type="text"
          class="form-input"
          [value]="title()"
          (input)="title.set($any($event.target).value)"
        />
      </div>
      <div class="form-row">
        <label for="plan-edit-description">{{ 'PLANS.FIELD_DESCRIPTION' | translate }}</label>
        <textarea
          id="plan-edit-description"
          rows="3"
          class="form-input"
          [value]="description()"
          (input)="description.set($any($event.target).value)"
        ></textarea>
      </div>
      <div class="form-actions">
        <button type="button" class="btn-ghost-neutral" (click)="closed.emit()">
          {{ 'COMMON.CANCEL' | translate }}
        </button>
        <button type="submit" class="btn-primary" [disabled]="!title().trim()">
          {{ 'PLANS.SAVE' | translate }}
        </button>
      </div>
    </form>
  `,
  styleUrl: './plan-meta-form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanMetaFormComponent {
  readonly plan = input.required<TrainingPlan>();
  readonly saved = output<PlanMeta>();
  readonly closed = output<void>();

  readonly title = linkedSignal(() => this.plan().title);
  readonly description = linkedSignal(() => this.plan().description ?? '');

  save(): void {
    const title = this.title().trim();
    if (!title) return;
    this.saved.emit({ title, description: this.description().trim() || undefined });
  }
}
