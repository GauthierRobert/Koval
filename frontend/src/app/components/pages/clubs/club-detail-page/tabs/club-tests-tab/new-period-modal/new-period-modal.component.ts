import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { A11yModule } from '@angular/cdk/a11y';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalShellComponent } from '../../../../../../shared/modal-shell/modal-shell.component';

/** Names and starts a new test period; the running one is closed by it. */
@Component({
  selector: 'app-new-period-modal',
  standalone: true,
  imports: [A11yModule, FormsModule, ModalShellComponent, TranslatePipe],
  template: `
    <app-modal-shell
      #modal
      size="sm"
      [title]="'CLUB_TESTS.START_ITERATION' | translate"
      [dismissible]="!saving()"
      (closed)="closed.emit()"
    >
      <form id="new-period-form" class="modal-stack" (ngSubmit)="submit()">
        <label class="modal-field">
          <span class="modal-label">{{ 'CLUB_TESTS.NEW_ITERATION_NAME' | translate }}</span>
          <input
            type="text"
            name="label"
            cdkFocusInitial
            autocomplete="off"
            data-testid="input-new-iteration-label"
            [ngModel]="label()"
            (ngModelChange)="label.set($event)"
            [placeholder]="'CLUB_TESTS.NEW_ITERATION_PLACEHOLDER' | translate"
          />
          <span class="modal-hint">{{ 'CLUB_TESTS.START_ITERATION_HINT' | translate }}</span>
        </label>
      </form>
      <div modal-footer>
        <button type="button" class="btn-ghost-neutral" (click)="modal.dismiss()">
          {{ 'COMMON.CANCEL' | translate }}
        </button>
        <button
          type="submit"
          form="new-period-form"
          class="btn-primary"
          data-testid="btn-start-iteration"
          [disabled]="!label().trim() || saving()"
        >
          {{ 'CLUB_TESTS.START_ITERATION' | translate }}
        </button>
      </div>
    </app-modal-shell>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewPeriodModalComponent {
  readonly saving = input(false);
  readonly closed = output<void>();
  readonly start = output<string>();

  readonly label = signal('');

  submit(): void {
    const label = this.label().trim();
    if (label && !this.saving()) this.start.emit(label);
  }
}
