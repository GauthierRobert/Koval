import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { PlanWeek } from '../../../../models/plan.model';

/** What a plan week can be given besides workouts; a field left empty is cleared. */
export interface WeekMeta {
  label?: string;
  targetTss?: number;
}

/** Name and target load of a plan week, edited in place of its header. */
@Component({
  selector: 'app-plan-week-edit-form',
  standalone: true,
  imports: [FormsModule, TranslatePipe],
  template: `
    <form (submit)="$event.preventDefault(); save()">
      <span class="week-number">{{ 'PLANS.WEEK' | translate }} {{ week().weekNumber }}</span>
      <input
        type="text"
        name="label"
        [(ngModel)]="label"
        [attr.aria-label]="'PLANS.EDIT_WEEK_LABEL_PLACEHOLDER' | translate"
        [placeholder]="'PLANS.EDIT_WEEK_LABEL_PLACEHOLDER' | translate"
      />
      <input
        type="number"
        name="tss"
        class="tss-input"
        [(ngModel)]="tss"
        [attr.aria-label]="'PLANS.EDIT_WEEK_TSS_PLACEHOLDER' | translate"
        [placeholder]="'PLANS.EDIT_WEEK_TSS_PLACEHOLDER' | translate"
      />
      <button type="button" class="btn-ghost-neutral small" (click)="cancelled.emit()">
        {{ 'COMMON.CANCEL' | translate }}
      </button>
      <button type="submit" class="btn-primary small">{{ 'COMMON.SAVE' | translate }}</button>
    </form>
  `,
  styles: `
    form {
      display: flex;
      align-items: center;
      gap: var(--space-sm);
      flex-wrap: wrap;
    }
    .week-number {
      font-family: var(--font-display);
      font-size: var(--text-base);
      font-weight: var(--weight-semibold);
      color: var(--text-color);
      white-space: nowrap;
    }
    input {
      min-height: 32px;
      padding: 0 var(--space-sm);
      border: 1px solid var(--accent-border);
      border-radius: var(--radius-sm);
      background: var(--overlay-5);
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-sm);
    }
    .tss-input {
      width: 110px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanWeekEditFormComponent {
  readonly week = input.required<PlanWeek>();
  readonly saved = output<WeekMeta>();
  readonly cancelled = output<void>();

  readonly label = linkedSignal(() => this.week().label ?? '');
  readonly tss = linkedSignal<number | null>(() => this.week().targetTss ?? null);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef);
    afterNextRender(() => host.nativeElement.querySelector('input')?.focus());
  }

  save(): void {
    this.saved.emit({
      label: this.label().trim() || undefined,
      targetTss: this.tss() ?? undefined,
    });
  }
}
