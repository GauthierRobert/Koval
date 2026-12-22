import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '@ngx-translate/core';
import { TrainingPlan } from '../../../../models/plan.model';
import { PlanService } from '../../../../services/plan.service';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { SaveErrorComponent } from '../../../shared/save-error/save-error.component';

/** Title and description of a plan. Stays open, with what was typed, until they are saved. */
@Component({
  selector: 'app-plan-meta-form',
  standalone: true,
  imports: [ModalShellComponent, SaveErrorComponent, TranslatePipe],
  template: `
    <app-modal-shell
      #modal
      unsaved="typed"
      [title]="'PLANS.EDIT_DETAILS' | translate"
      (closed)="closed.emit()"
    >
      <form
        id="plan-meta-form"
        class="modal-stack"
        novalidate
        (submit)="$event.preventDefault(); save(titleField)"
      >
        <div class="modal-field">
          <label for="plan-edit-title">{{ 'PLANS.FIELD_TITLE' | translate }}</label>
          <input
            #titleField
            id="plan-edit-title"
            type="text"
            cdkFocusInitial
            [value]="title()"
            [attr.aria-invalid]="title().trim() ? null : 'true'"
            [attr.aria-describedby]="title().trim() ? null : 'plan-edit-title-error'"
            (input)="title.set($any($event.target).value)"
          />
          @if (!title().trim()) {
            <p id="plan-edit-title-error" class="modal-error" role="alert">
              {{ 'PLANS.TITLE_MISSING' | translate }}
            </p>
          }
        </div>
        <div class="modal-field">
          <label for="plan-edit-description">{{
            'PLANS.FIELD_DESCRIPTION_OPTIONAL' | translate
          }}</label>
          <textarea
            id="plan-edit-description"
            rows="4"
            [value]="description()"
            (input)="description.set($any($event.target).value)"
          ></textarea>
        </div>
        <app-save-error [error]="saveError()" />
      </form>
      <div modal-footer>
        <button type="button" class="btn-ghost-neutral" (click)="modal.dismiss()">
          {{ 'COMMON.CANCEL' | translate }}
        </button>
        <button
          type="submit"
          form="plan-meta-form"
          class="btn-primary"
          [attr.aria-disabled]="saving()"
        >
          {{ (saving() ? 'COMMON.SAVING' : 'PLANS.SAVE') | translate }}
        </button>
      </div>
    </app-modal-shell>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanMetaFormComponent {
  private readonly planService = inject(PlanService);
  private readonly destroyRef = inject(DestroyRef);

  readonly plan = input.required<TrainingPlan>();
  readonly saved = output<void>();
  readonly closed = output<void>();

  readonly title = linkedSignal(() => this.plan().title);
  readonly description = linkedSignal(() => this.plan().description ?? '');
  readonly saving = signal(false);
  readonly saveError = signal<unknown>(null);

  save(titleField: HTMLElement): void {
    const title = this.title().trim();
    if (!title) return titleField.focus();
    if (this.saving()) return;
    this.saving.set(true);
    this.saveError.set(null);
    // The whole plan: a missing athlete list would empty it, and a missing description (instead of
    // '') would leave it as it was.
    const plan = this.plan();
    this.planService
      .updatePlan(plan.id, { ...plan, title, description: this.description().trim() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.saved.emit(),
        error: (error) => {
          this.saving.set(false);
          this.saveError.set(error);
        },
      });
  }
}
