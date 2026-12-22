import { inject, Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { ModalStackService } from '../modal-shell/modal-stack.service';

export interface ConfirmDialogOptions {
  /** Main sentence, already translated (e.g. "Delete this workout?"). */
  message: string;
  /** Optional heading, already translated. */
  title?: string;
  /** Confirm button label, already translated. Defaults to "Confirm" (or "Delete" when `danger`). */
  confirmLabel?: string;
  /** Cancel button label, already translated. Defaults to "Cancel". */
  cancelLabel?: string;
  /** Destructive action: red confirm button. */
  danger?: boolean;
}

export interface ConfirmDialogRequest extends ConfirmDialogOptions {
  readonly resolve: (confirmed: boolean) => void;
}

/**
 * In-app replacement for `window.confirm()`: the same bottom sheet / dialog as the rest of
 * the app instead of the browser's native box. Rendered by `<app-confirm-dialog-host>`.
 *
 *   if (!(await this.confirmDialog.ask({ message, danger: true }))) return;
 */
@Injectable({ providedIn: 'root' })
export class ConfirmDialogService {
  private readonly modals = inject(ModalStackService);
  private readonly queue: ConfirmDialogRequest[] = [];
  private readonly currentSubject = new BehaviorSubject<ConfirmDialogRequest | null>(null);
  readonly current$ = this.currentSubject.asObservable();

  ask(options: ConfirmDialogOptions): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      this.queue.push({ ...options, resolve });
      if (!this.currentSubject.value) this.showNext();
    });
  }

  /** Called by the host when the user answers (or dismisses: `false`). */
  answer(confirmed: boolean): void {
    const current = this.currentSubject.value;
    if (!current) return;
    this.currentSubject.next(null);
    // A "yes" often leads to another page: not before the dialog has left the browser history.
    if (confirmed) void this.modals.whenSettled().then(() => current.resolve(true));
    else current.resolve(false);
    this.showNext();
  }

  private showNext(): void {
    const next = this.queue.shift();
    if (next) this.currentSubject.next(next);
  }
}
