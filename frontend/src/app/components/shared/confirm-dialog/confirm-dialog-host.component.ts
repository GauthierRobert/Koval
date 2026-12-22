import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalShellComponent } from '../modal-shell/modal-shell.component';
import { ConfirmDialogService } from './confirm-dialog.service';

/**
 * Renders the pending `ConfirmDialogService.ask()` request. Mounted once in the app root.
 * The focus starts on Cancel when the action destroys something, so Enter alone deletes nothing.
 */
@Component({
  selector: 'app-confirm-dialog-host',
  standalone: true,
  imports: [AsyncPipe, TranslatePipe, ModalShellComponent],
  template: `
    @if (request$ | async; as req) {
      <app-modal-shell
        #modal
        size="sm"
        [role]="'alertdialog'"
        [title]="req.title ?? ''"
        [ariaLabel]="req.message"
        [showCloseButton]="false"
        (closed)="answer(false)"
      >
        <p class="confirm-dialog-message">{{ req.message }}</p>
        <div modal-footer>
          <button
            type="button"
            class="btn-ghost-neutral"
            [attr.cdkFocusInitial]="req.danger ? '' : null"
            (click)="modal.dismiss()"
          >
            {{ req.cancelLabel ?? ('COMMON.CANCEL' | translate) }}
          </button>
          <button
            type="button"
            [class]="req.danger ? 'btn-danger btn-danger--solid' : 'btn-primary'"
            data-testid="confirm-dialog-confirm"
            [attr.cdkFocusInitial]="req.danger ? null : ''"
            (click)="answer(true)"
          >
            {{
              req.confirmLabel ?? ((req.danger ? 'COMMON.DELETE' : 'COMMON.CONFIRM') | translate)
            }}
          </button>
        </div>
      </app-modal-shell>
    }
  `,
  styles: `
    .confirm-dialog-message {
      margin: 0;
      font-size: var(--text-base);
      line-height: 1.5;
      color: var(--text-color);
      white-space: pre-line;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmDialogHostComponent {
  private readonly confirmDialog = inject(ConfirmDialogService);
  readonly request$ = this.confirmDialog.current$;

  answer(confirmed: boolean): void {
    this.confirmDialog.answer(confirmed);
  }
}
