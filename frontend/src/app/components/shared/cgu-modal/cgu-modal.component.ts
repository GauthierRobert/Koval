import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../../services/auth.service';
import { BehaviorSubject } from 'rxjs';
import { cguUrl } from '../../../utils/locale.util';
import { SaveErrorComponent } from '../save-error/save-error.component';
import { ModalShellComponent } from '../modal-shell/modal-shell.component';

@Component({
  selector: 'app-cgu-modal',
  standalone: true,
  imports: [AsyncPipe, TranslatePipe, ModalShellComponent, SaveErrorComponent],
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

  readonly saveError = signal<unknown>(null);

  logout(): void {
    void this.authService.logout();
  }

  accept(): void {
    this.saveError.set(null);
    this.acceptingSubject.next(true);
    this.authService.acceptCgu().subscribe({
      next: () => this.acceptingSubject.next(false),
      error: (error: unknown) => {
        this.acceptingSubject.next(false);
        this.saveError.set(error);
      },
    });
  }
}
