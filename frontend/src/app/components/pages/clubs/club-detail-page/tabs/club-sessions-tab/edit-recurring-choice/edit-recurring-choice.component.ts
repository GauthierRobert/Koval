import { ChangeDetectionStrategy, Component, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalShellComponent } from '../../../../../../shared/modal-shell/modal-shell.component';

/** Editing a weekly session: this week only, or this one and all the next ones? */
@Component({
  selector: 'app-edit-recurring-choice',
  standalone: true,
  imports: [ModalShellComponent, TranslatePipe],
  template: `
    <app-modal-shell
      #modal
      size="sm"
      data-testid="recurring-edit-dialog"
      [title]="'CLUB_SESSIONS.RECURRING_EDIT_DIALOG_TITLE' | translate"
      (closed)="closed.emit()"
    >
      <div class="modal-stack">
        <p class="intro">{{ 'CLUB_SESSIONS.RECURRING_EDIT_PART_OF_SERIES' | translate }}</p>
        <div class="list">
          <button
            type="button"
            class="modal-option choice"
            data-testid="btn-edit-this-only"
            (click)="chosen.emit(false)"
          >
            <span class="title">{{ 'CLUB_SESSIONS.RECURRING_EDIT_THIS_ONLY' | translate }}</span>
            <span class="hint">{{
              'CLUB_SESSIONS.RECURRING_EDIT_THIS_ONLY_HINT' | translate
            }}</span>
          </button>
          <button
            type="button"
            class="modal-option choice"
            data-testid="btn-edit-all-future"
            (click)="chosen.emit(true)"
          >
            <span class="title">{{ 'CLUB_SESSIONS.RECURRING_EDIT_ALL_FUTURE' | translate }}</span>
            <span class="hint">{{
              'CLUB_SESSIONS.RECURRING_EDIT_ALL_FUTURE_HINT' | translate
            }}</span>
          </button>
        </div>
      </div>
      <div modal-footer>
        <button type="button" class="btn-ghost-neutral" (click)="modal.dismiss()">
          {{ 'CLUB_SESSIONS.RECURRING_CANCEL_GO_BACK' | translate }}
        </button>
      </div>
    </app-modal-shell>
  `,
  styles: `
    .intro {
      margin: 0;
      font-size: var(--text-base);
      color: var(--text-muted);
    }
    .list {
      display: flex;
      flex-direction: column;
      gap: var(--space-sm);
    }
    .choice {
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
    }
    .title {
      font-size: var(--text-base);
      font-weight: var(--weight-semibold);
      color: var(--text-color);
    }
    .hint {
      font-size: var(--text-sm);
      color: var(--text-muted);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditRecurringChoiceComponent {
  /** True: this session and all the next ones. */
  readonly chosen = output<boolean>();
  readonly closed = output<void>();
}
