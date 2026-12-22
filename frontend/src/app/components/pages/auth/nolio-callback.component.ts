import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { take } from 'rxjs/operators';
import { NolioSyncService } from '../../../services/nolio-sync.service';
import { AuthService } from '../../../services/auth.service';
import { consumeOAuthState } from '../../../utils/oauth-state';
import { navigateAfterLogin } from '../../../utils/post-login-navigation';
import { signInFailed } from './sign-in-failed';

/**
 * Landing page of Nolio OAuth (NOLIO_REDIRECT_URI = <frontend>/auth/nolio/callback), shared by
 * two flows told apart by `state`:
 * - sign-in from /login: `login.<nonce>` issued by utils/oauth-state, checked here;
 * - account linking from the settings popup: a backend-signed state, checked by the backend,
 *   after which the opener window is told the result.
 */
@Component({
  selector: 'app-nolio-callback',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './auth-callback.component.html',
  styleUrl: './auth-callback.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NolioCallbackComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private nolioSync = inject(NolioSyncService);
  private authService = inject(AuthService);
  private destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.route.queryParams.pipe(take(1)).subscribe((params) => {
      const code = params['code'];
      const state = params['state'];
      if (typeof state === 'string' && state.startsWith('login.')) {
        this.signIn(code, state, !!params['error']);
        return;
      }
      if (params['error'] || !code || !state) {
        this.notifyOpener(
          false,
          params['error_description'] ?? params['error'] ?? 'Nolio authorization was cancelled',
        );
        return;
      }
      this.nolioSync
        .completeOAuth(code, state)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: () => this.notifyOpener(true),
          error: (err) => this.notifyOpener(false, err?.error?.message ?? 'Nolio linking failed'),
        });
    });
  }

  private signIn(code: string | undefined, state: string, failed: boolean): void {
    if (failed || !code || consumeOAuthState(state) !== 'login') {
      signInFailed(this.router);
      return;
    }
    this.authService
      .handleNolioCallback(code)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => navigateAfterLogin(this.router, res.user),
        error: () => signInFailed(this.router),
      });
  }

  private notifyOpener(success: boolean, message?: string): void {
    if (window.opener) {
      window.opener.postMessage(
        { type: 'ACCOUNT_LINKED', success, ...(message ? { error: message } : {}) },
        window.location.origin,
      );
      window.close();
    } else {
      this.router.navigate(['/'], { queryParams: success ? {} : { nolioError: message } });
    }
  }
}
