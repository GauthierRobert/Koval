import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { A11yModule } from '@angular/cdk/a11y';
import { TranslatePipe } from '@ngx-translate/core';
import { SaveErrorComponent } from '../../../shared/save-error/save-error.component';
import { focusFirstInvalid } from '../../../../utils/focus-invalid.util';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';

export interface GroupFormValue {
  name: string;
  /** 0 means no limit. Not editable once the group exists. */
  maxAthletes: number;
}

/** Creates a group, or renames one when `name` is given. */
@Component({
  selector: 'app-group-form-modal',
  standalone: true,
  imports: [A11yModule, FormsModule, ModalShellComponent, SaveErrorComponent, TranslatePipe],
  template: `
    <app-modal-shell
      #modal
      size="sm"
      [title]="
        (name() ? 'GROUP_MANAGEMENT.RENAME_MODAL_TITLE' : 'GROUP_MANAGEMENT.NEW_GROUP_LABEL')
          | translate
      "
      unsaved="typed"
      [dismissible]="!saving()"
      (closed)="closed.emit()"
    >
      <form id="group-form" class="modal-stack" novalidate (ngSubmit)="submit()">
        <label class="modal-field">
          <span class="modal-label">{{
            'GROUP_MANAGEMENT.FIELD_GROUP_NAME_LABEL' | translate
          }}</span>
          <input
            type="text"
            name="name"
            cdkFocusInitial
            maxlength="60"
            autocomplete="off"
            data-testid="group-name-input"
            [(ngModel)]="form.name"
            (ngModelChange)="named.set(false)"
            (blur)="named.set(!!form.name.trim())"
            [attr.aria-invalid]="nameError() ? 'true' : null"
            [placeholder]="'GROUP_MANAGEMENT.FIELD_GROUP_NAME_PLACEHOLDER' | translate"
          />
          @if (nameError(); as key) {
            <span class="modal-error" role="alert">{{ key | translate }}</span>
          }
        </label>
        @if (!name()) {
          <label class="modal-field">
            <span class="modal-label">{{
              'GROUP_MANAGEMENT.FIELD_MAX_ATHLETES_LABEL' | translate
            }}</span>
            <input
              type="number"
              name="max"
              min="1"
              inputmode="numeric"
              [(ngModel)]="form.maxAthletes"
              [attr.aria-invalid]="maxError() ? 'true' : null"
              [placeholder]="'GROUP_MANAGEMENT.FIELD_MAX_ATHLETES_PLACEHOLDER' | translate"
            />
            @if (maxError()) {
              <span class="modal-error" role="alert">{{
                'GROUP_MANAGEMENT.ERR_MAX' | translate
              }}</span>
            }
            <span class="modal-hint">{{
              'GROUP_MANAGEMENT.FIELD_MAX_ATHLETES_HINT' | translate
            }}</span>
          </label>
        }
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
          form="group-form"
          class="btn-primary"
          data-testid="group-form-submit"
          [disabled]="saving()"
        >
          @if (saving()) {
            <span class="btn-spinner"></span>
          }
          {{
            (name() ? 'GROUP_MANAGEMENT.RENAME_MODAL_TITLE' : 'GROUP_MANAGEMENT.CREATE_GROUP_BTN')
              | translate
          }}
        </button>
      </div>
    </app-modal-shell>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GroupFormModalComponent implements OnInit {
  /** Current name when renaming; empty when creating. */
  readonly name = input('');
  /** Lower-cased names of the other groups: the server would hand back that group instead. */
  readonly takenNames = input<string[]>([]);
  readonly saving = input(false);
  readonly saveError = input<unknown>(null);

  readonly closed = output<void>();
  readonly save = output<GroupFormValue>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly submitted = signal(false);
  /** The name was typed and left: worth checking. */
  readonly named = signal(false);

  form: { name: string; maxAthletes: number | null } = { name: '', maxAthletes: null };

  ngOnInit(): void {
    this.form.name = this.name();
  }

  nameError(): string | null {
    const name = this.form.name.trim();
    if (!name) return this.submitted() ? 'GROUP_MANAGEMENT.ERR_NAME' : null;
    const taken = this.takenNames().includes(name.toLowerCase());
    return taken && (this.named() || this.submitted()) ? 'GROUP_MANAGEMENT.ERR_NAME_TAKEN' : null;
  }

  maxError(): boolean {
    const max = this.form.maxAthletes;
    return this.submitted() && max !== null && !(Number.isInteger(max) && max >= 1);
  }

  submit(): void {
    if (this.saving()) return;
    this.submitted.set(true);
    if (this.nameError() || this.maxError()) {
      focusFirstInvalid(this.host, this.injector);
      return;
    }
    this.save.emit({ name: this.form.name.trim(), maxAthletes: this.form.maxAthletes ?? 0 });
  }
}
