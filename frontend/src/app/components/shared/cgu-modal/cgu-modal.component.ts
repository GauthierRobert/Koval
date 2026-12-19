import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../../services/auth.service';
import { BehaviorSubject } from 'rxjs';
import { cguUrl } from '../../../utils/locale.util';
import { ModalShellComponent } from '../modal-shell/modal-shell.component';

@Component({
  selector: 'app-cgu-modal',
  standalone: true,
  imports: [AsyncPipe, TranslatePipe, ModalShellComponent],
  templateUrl: './cgu-modal.component.html',
  styleUrl: './cgu-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CguModalComponent {
  private readonly authService = inject(AuthService);
  user$ = this.authService.user$;
  /** UI language is fixed per page load (switching language reloads). */
  readonly isFrench = cguUrl().endsWith('.fr.html');
  private acceptingSubject = new BehaviorSubject(false);
  accepting$ = this.acceptingSubject.asObservable();

  /** The last accept request failed: shown above the button until the next try. */
  readonly acceptFailed = signal(false);
  private readonly destroyRef = inject(DestroyRef);

  accept(): void {
    this.acceptFailed.set(false);
    this.acceptingSubject.next(true);
    this.authService
      .acceptCgu()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.acceptingSubject.next(false),
        error: () => {
          this.acceptFailed.set(true);
          this.acceptingSubject.next(false);
        },
      });
  }
}
