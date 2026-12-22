import { Injectable } from '@angular/core';
import { BehaviorSubject, first } from 'rxjs';

export type ToastSeverity = 'error' | 'warning' | 'info' | 'success';

export interface ToastAction {
  label: string;
  onClick: () => void;
  /** The action takes back what was just done: Ctrl+Z / ⌘Z runs it too. */
  undo?: boolean;
  /** Id of what the action changes: see {@link ErrorToastService.dismissUndo}. */
  subject?: string;
}

export interface Toast {
  id: number;
  message: string;
  severity: ToastSeverity;
  action?: ToastAction;
}

@Injectable({ providedIn: 'root' })
export class ErrorToastService {
  private nextId = 0;
  private readonly maxToasts = 3;
  private readonly toastsSubject = new BehaviorSubject<Toast[]>([]);
  readonly toasts$ = this.toastsSubject.asObservable();
  /** Someone points at a toast or has the focus in it: none leaves before they are done. */
  private readonly heldSubject = new BehaviorSubject(false);

  show(message: string, severity: ToastSeverity = 'error', duration = 5000): void {
    this.push({ message, severity }, duration);
  }

  /**
   * Show a toast with a single inline action (e.g. "Undo"). The action invokes the supplied
   * callback then dismisses the toast.
   */
  showWithAction(
    message: string,
    action: ToastAction,
    severity: ToastSeverity = 'success',
    duration = 8000,
  ): void {
    this.push({ message, severity, action }, duration);
  }

  private push(partial: Omit<Toast, 'id'>, duration: number): void {
    const toast: Toast = { id: this.nextId++, ...partial };
    // The same message again (several requests failing together) replaces the one on screen.
    const current = this.toastsSubject.value.filter(
      (t) => t.action || t.message !== toast.message || t.severity !== toast.severity,
    );

    // Keep only the most recent toasts
    const updated = [...current, toast].slice(-this.maxToasts);
    this.toastsSubject.next(updated);

    setTimeout(() => this.whenReleased(() => this.dismiss(toast.id)), duration);
  }

  /** Keeps the toasts on screen while they are read or reached (`true`), then lets them go. */
  hold(held: boolean): void {
    if (held !== this.heldSubject.value) this.heldSubject.next(held);
  }

  /** Runs now, or once nobody is on the toasts any more. */
  private whenReleased(run: () => void): void {
    this.heldSubject.pipe(first((held) => !held)).subscribe(run);
  }

  dismiss(id: number): void {
    const updated = this.toastsSubject.value.filter((t) => t.id !== id);
    this.toastsSubject.next(updated);
    // The toast under the pointer or with the focus is gone: no event tells it left.
    if (!updated.length) this.hold(false);
  }

  /** The same thing is now said where it happened (a dialog, a form): drop the toast. */
  dismissMessage(message: string): void {
    const kept = this.toastsSubject.value.filter((t) => t.action || t.message !== message);
    if (kept.length !== this.toastsSubject.value.length) this.toastsSubject.next(kept);
  }

  /** `subject` changed again or is gone: what an earlier toast offers to undo is out of date. */
  dismissUndo(subject: string): void {
    const kept = this.toastsSubject.value.filter((t) => t.action?.subject !== subject);
    if (kept.length === this.toastsSubject.value.length) return;
    this.toastsSubject.next(kept);
    if (!kept.length) this.hold(false);
  }

  /** Ctrl+Z: takes back the last thing a toast on screen still offers to undo. */
  undoLast(): boolean {
    const last = this.toastsSubject.value.filter((t) => t.action?.undo).at(-1);
    if (last) this.runAction(last.id);
    return !!last;
  }

  /** Invoke a toast's action (if any) and dismiss it. */
  runAction(id: number): void {
    const toast = this.toastsSubject.value.find((t) => t.id === id);
    if (toast?.action) {
      toast.action.onClick();
    }
    this.dismiss(id);
  }
}
