import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { PolarSyncService } from '../../../services/polar-sync.service';
import { AuthService } from '../../../services/auth.service';
import { consumeOAuthState } from '../../../utils/oauth-state';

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
          this.router.navigate(['/login'], {
            queryParams: { polarError: error ?? 'Polar authorization was cancelled' },
          });
        } else {
          this.notifyOpener(false, error ?? 'Polar authorization was cancelled');
        }
        return;
      }

      if (isLogin) {
        // Only finish a sign-in this browser started: a code from someone else's login would
        // sign the user in to that person's account (login CSRF).
        if (consumeOAuthState(state) !== 'login') {
          this.router.navigate(['/login'], {
            queryParams: { polarError: 'Polar sign-in could not be verified, please try again' },
          });
          return;
        }
        this.authService.handlePolarCallback(code).subscribe({
          next: (res) => {
            if (res.user.needsOnboarding) {
              this.router.navigate(['/onboarding']);
              return;
            }
            this.router.navigate(['/']);
          },
          error: (err) =>
            this.router.navigate(['/login'], {
              queryParams: { polarError: err?.error?.error ?? 'Polar login failed' },
            }),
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
