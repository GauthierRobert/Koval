import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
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

  logout(): void {
    void this.authService.logout();
  }

  accept(): void {
    this.acceptingSubject.next(true);
    this.authService.acceptCgu().subscribe({
      next: () => this.acceptingSubject.next(false),
      error: () => this.acceptingSubject.next(false),
    });
  }
}
