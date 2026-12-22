import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { A11yModule } from '@angular/cdk/a11y';
import { TranslatePipe } from '@ngx-translate/core';
import { ClubService } from '../../../../../services/club.service';
import { focusFirstInvalid } from '../../../../../utils/focus-invalid.util';
import { ModalShellComponent } from '../../../../shared/modal-shell/modal-shell.component';
import { SaveErrorComponent } from '../../../../shared/save-error/save-error.component';
import { inviteFailureKey, parseInviteCode } from '../../invite-failure.util';

/** Joins a club with the code or link an admin shared; a refused code is explained in place. */
@Component({
  selector: 'app-join-code-modal',
  standalone: true,
  imports: [A11yModule, FormsModule, ModalShellComponent, SaveErrorComponent, TranslatePipe],
  template: `
    <app-modal-shell
      #modal
      size="sm"
      data-testid="join-code-modal"
      [title]="'CLUBS_LIST.MODAL_CODE_TITLE' | translate"
      [dismissible]="!saving()"
      (closed)="closed.emit()"
    >
      <form id="invite-code-form" class="modal-stack" novalidate (ngSubmit)="submit()">
        <label class="modal-field">
          <span class="modal-label">{{ 'CLUBS_LIST.FORM_LABEL_CODE' | translate }}</span>
          <input
            type="text"
            name="code"
            cdkFocusInitial
            enterkeyhint="go"
            data-testid="join-code-input"
            [ngModel]="code()"
            (ngModelChange)="edit($event)"
            [placeholder]="'CLUBS_LIST.FORM_PLACEHOLDER_CODE' | translate"
            [attr.aria-invalid]="problem() ? 'true' : null"
            aria-describedby="join-code-note"
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
          />
          @if (problem(); as key) {
            <span id="join-code-note" class="modal-error" role="alert">{{ key | translate }}</span>
          } @else {
            <span id="join-code-note" class="modal-hint">{{
              'CLUBS_LIST.FORM_HINT_CODE' | translate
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
          {{ 'CLUBS_LIST.BTN_CANCEL' | translate }}
        </button>
        <button
          type="submit"
          form="invite-code-form"
          class="btn-primary"
          data-testid="join-code-submit"
          [disabled]="saving()"
        >
          @if (saving()) {
            <span class="btn-spinner" aria-hidden="true"></span>
          }
          {{ 'CLUBS_LIST.BTN_JOIN_CLUB' | translate }}
        </button>
      </div>
    </app-modal-shell>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JoinCodeModalComponent {
  private readonly clubService = inject(ClubService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly closed = output<void>();
  /** Emits the id of the club just joined. */
  readonly joined = output<string>();

  readonly code = signal('');
  readonly saving = signal(false);
  /** What is wrong with the code (a translation key). */
  readonly problem = signal<string | null>(null);
  readonly saveError = signal<unknown>(null);

  edit(code: string): void {
    this.code.set(code);
    this.problem.set(null);
  }

  submit(): void {
    if (this.saving()) return;
    const code = parseInviteCode(this.code());
    this.saveError.set(null);
    if (!code) {
      this.refuse('CLUBS_LIST.CODE_REQUIRED');
      return;
    }
    this.saving.set(true);
    this.clubService.redeemClubInviteCode(code).subscribe({
      next: ({ clubId }) => this.joined.emit(clubId),
      error: (err: unknown) => {
        this.saving.set(false);
        const reason = inviteFailureKey(err);
        if (reason) this.refuse(reason);
        else this.saveError.set(err);
      },
    });
  }

  private refuse(key: string): void {
    this.problem.set(key);
    focusFirstInvalid(this.host, this.injector);
  }
}
