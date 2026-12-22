import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { PolarSyncService } from '../../../services/polar-sync.service';
import { AuthService } from '../../../services/auth.service';
import { consumeOAuthState } from '../../../utils/oauth-state';
import { navigateAfterLogin } from '../../../utils/post-login-navigation';
import { signInFailed } from './sign-in-failed';

@Component({
  selector: 'app-polar-callback',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './auth-callback.component.html',
  styleUrl: './auth-callback.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PolarCallbackComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private polarSync = inject(PolarSyncService);
  private authService = inject(AuthService);

  ngOnInit(): void {
    this.route.queryParams.subscribe((params) => {
      const code = params['code'];
      const error = params['error'];
      const state: string = params['state'] ?? '';
      // Sign-in carries a client nonce (`login.<nonce>`, utils/oauth-state); linking carries the
      // backend-signed `<userId>.<expiry>.<sig>`, which never starts with `login.`.
      const isLogin = state.startsWith('login.');

      if (error || !code) {
        if (isLogin) {
          signInFailed(this.router);
        } else {
          this.notifyOpener(false, error ?? 'Polar authorization was cancelled');
        }
        return;
      }

      if (isLogin) {
        // Only finish a sign-in this browser started: a code from someone else's login would
        // sign the user in to that person's account (login CSRF).
        if (consumeOAuthState(state) !== 'login') {
          signInFailed(this.router);
          return;
        }
        this.authService.handlePolarCallback(code).subscribe({
          next: (res) => navigateAfterLogin(this.router, res.user),
          error: () => signInFailed(this.router),
        });
        return;
      }

      this.polarSync.completeOAuth(code, state).subscribe({
        next: () => this.notifyOpener(true),
        error: (err) => this.notifyOpener(false, err?.error?.message ?? 'Polar linking failed'),
      });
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
      this.router.navigate(['/'], { queryParams: success ? {} : { polarError: message } });
    }
  }
}
