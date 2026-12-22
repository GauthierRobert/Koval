import { ChangeDetectionStrategy, Component, input, OnInit, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { A11yModule } from '@angular/cdk/a11y';
import { TranslatePipe } from '@ngx-translate/core';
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
  imports: [A11yModule, FormsModule, ModalShellComponent, TranslatePipe],
  template: `
    <app-modal-shell
      #modal
      size="sm"
      [title]="
        (name() ? 'GROUP_MANAGEMENT.RENAME_MODAL_TITLE' : 'GROUP_MANAGEMENT.NEW_GROUP_LABEL')
          | translate
      "
      [dismissible]="!saving()"
      (closed)="closed.emit()"
    >
      <form id="group-form" class="modal-stack" (ngSubmit)="submit()">
        <label class="modal-field">
          <span class="modal-label">{{
            'GROUP_MANAGEMENT.FIELD_GROUP_NAME_LABEL' | translate
          }}</span>
          <input
            type="text"
            name="name"
            cdkFocusInitial
            required
            maxlength="60"
            autocomplete="off"
            data-testid="group-name-input"
            [(ngModel)]="form.name"
            [placeholder]="'GROUP_MANAGEMENT.FIELD_GROUP_NAME_PLACEHOLDER' | translate"
          />
        </label>
        @if (!name()) {
          <label class="modal-field">
            <span class="modal-label">{{
              'GROUP_MANAGEMENT.FIELD_MAX_ATHLETES_LABEL' | translate
            }}</span>
            <input
              type="number"
              name="max"
              min="0"
              inputmode="numeric"
              [(ngModel)]="form.maxAthletes"
              [placeholder]="'GROUP_MANAGEMENT.FIELD_MAX_ATHLETES_PLACEHOLDER' | translate"
            />
            <span class="modal-hint">{{
              'GROUP_MANAGEMENT.FIELD_MAX_ATHLETES_HINT' | translate
            }}</span>
          </label>
        }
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
          [disabled]="!form.name.trim() || saving()"
        >
          @if (saving()) {
            <span class="btn-spinner"></span>
          }
          {{ (name() ? 'COMMON.SAVE' : 'GROUP_MANAGEMENT.CREATE_GROUP_BTN') | translate }}
        </button>
      </div>
    </app-modal-shell>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GroupFormModalComponent implements OnInit {
  /** Current name when renaming; empty when creating. */
  readonly name = input('');
  readonly saving = input(false);

  readonly closed = output<void>();
  readonly save = output<GroupFormValue>();

  form: { name: string; maxAthletes: number | null } = { name: '', maxAthletes: null };

  ngOnInit(): void {
    this.form.name = this.name();
  }

  submit(): void {
    const name = this.form.name.trim();
    if (!name || this.saving()) return;
    this.save.emit({ name, maxAthletes: Math.max(0, this.form.maxAthletes ?? 0) });
  }
}
