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
import { A11yModule } from '@angular/cdk/a11y';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalShellComponent } from '../../../../../../shared/modal-shell/modal-shell.component';
import { SaveErrorComponent } from '../../../../../../shared/save-error/save-error.component';
import { focusFirstInvalid } from '../../../../../../../utils/focus-invalid.util';

/** Names and starts a new test period; the running one is closed by it. */
@Component({
  selector: 'app-new-period-modal',
  standalone: true,
  imports: [A11yModule, FormsModule, ModalShellComponent, SaveErrorComponent, TranslatePipe],
  template: `
    <app-modal-shell
      #modal
      size="sm"
      unsaved="typed"
      [title]="'CLUB_TESTS.START_ITERATION' | translate"
      [dismissible]="!saving()"
      (closed)="closed.emit()"
    >
      <form id="new-period-form" class="modal-stack" novalidate (ngSubmit)="submit()">
        <label class="modal-field">
          <span class="modal-label">{{ 'CLUB_TESTS.NEW_ITERATION_NAME' | translate }}</span>
          <input
            type="text"
            name="label"
            cdkFocusInitial
            autocomplete="off"
            data-testid="input-new-iteration-label"
            [ngModel]="label()"
            (ngModelChange)="edit($event)"
            [attr.aria-invalid]="problem() ? 'true' : null"
            aria-describedby="new-period-note"
            [placeholder]="'CLUB_TESTS.NEW_ITERATION_PLACEHOLDER' | translate"
          />
          @if (problem(); as key) {
            <span id="new-period-note" class="modal-error" role="alert">{{ key | translate }}</span>
          } @else {
            <span id="new-period-note" class="modal-hint">{{
              (current() ? 'CLUB_TESTS.START_ITERATION_CLOSES' : 'CLUB_TESTS.START_ITERATION_HINT')
                | translate: { label: current() }
            }}</span>
          }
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
          {{ 'COMMON.CANCEL' | translate }}
        </button>
        <button
          type="submit"
          form="new-period-form"
          class="btn-primary"
          data-testid="btn-start-iteration"
          [disabled]="saving()"
        >
          @if (saving()) {
            <span class="btn-spinner" aria-hidden="true"></span>
          }
          {{ 'CLUB_TESTS.START_ITERATION' | translate }}
        </button>
      </div>
    </app-modal-shell>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewPeriodModalComponent {
  readonly saving = input(false);
  readonly saveError = input<unknown>(null);
  /** Name of the running period, which this one closes. */
  readonly current = input<string | null>(null);
  /** Periods of this test: a name is used once. */
  readonly taken = input<ReadonlyArray<{ label: string }>>([]);
  readonly closed = output<void>();
  readonly start = output<string>();

  readonly label = signal('');
  readonly problem = signal<string | null>(null);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  edit(label: string): void {
    this.label.set(label);
    this.problem.set(null);
  }

  submit(): void {
    if (this.saving()) return;
    const label = this.label().trim();
    if (label && !this.taken().some((p) => p.label === label)) {
      this.start.emit(label);
      return;
    }
    this.problem.set(label ? 'CLUB_TESTS.PERIOD_NAME_TAKEN' : 'CLUB_TESTS.PERIOD_NAME_REQUIRED');
    focusFirstInvalid(this.host, this.injector);
  }
}
