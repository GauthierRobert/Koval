import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { formatTimeMS } from '../../../shared/format/format.utils';

/** "End this ride?": save it, throw it away, or keep riding (also on Escape / close). */
@Component({
  selector: 'app-end-ride-dialog',
  standalone: true,
  imports: [TranslatePipe, ModalShellComponent],
  template: `
    <app-modal-shell
      #modal
      size="sm"
      [title]="'LIVE_SESSION.STOP_CONFIRM_TITLE' | translate"
      (closed)="keepRiding.emit()"
    >
      <p class="modal-hint">
        {{ 'LIVE_SESSION.STOP_CONFIRM_DESC' | translate: { time: time } }}
      </p>
      <div modal-footer>
        <button type="button" class="btn-ghost" (click)="discard.emit()">
          {{ 'LIVE_SESSION.BTN_DISCARD' | translate }}
        </button>
        <span class="modal-footer-spacer"></span>
        <button type="button" class="btn-ghost-neutral" (click)="modal.dismiss()">
          {{ 'LIVE_SESSION.BTN_KEEP_RIDING' | translate }}
        </button>
        <button type="button" class="btn-primary" (click)="save.emit()">
          {{ 'LIVE_SESSION.BTN_SAVE_SYNC' | translate }}
        </button>
      </div>
    </app-modal-shell>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EndRideDialogComponent {
  @Input() elapsedSeconds = 0;
  @Output() save = new EventEmitter<void>();
  @Output() discard = new EventEmitter<void>();
  @Output() keepRiding = new EventEmitter<void>();

  get time(): string {
    return formatTimeMS(this.elapsedSeconds);
  }
}
