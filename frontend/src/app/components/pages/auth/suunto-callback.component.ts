import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { SuuntoSyncService } from '../../../services/suunto-sync.service';
import { AuthService } from '../../../services/auth.service';
import { consumeOAuthState } from '../../../utils/oauth-state';

@Component({
  selector: 'app-suunto-callback',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './auth-callback.component.html',
  styleUrl: './auth-callback.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SuuntoCallbackComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private suuntoSync = inject(SuuntoSyncService);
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
            queryParams: { suuntoError: error ?? 'Suunto authorization was cancelled' },
          });
        } else {
          this.notifyOpener(false, error ?? 'Suunto authorization was cancelled');
        }
        return;
      }

      if (isLogin) {
        // Only finish a sign-in this browser started: a code from someone else's login would
        // sign the user in to that person's account (login CSRF).
        if (consumeOAuthState(state) !== 'login') {
          this.router.navigate(['/login'], {
            queryParams: { suuntoError: 'Suunto sign-in could not be verified, please try again' },
          });
          return;
        }
        this.authService.handleSuuntoCallback(code).subscribe({
          next: (res) => {
            if (res.user.needsOnboarding) {
              this.router.navigate(['/onboarding']);
              return;
            }
            this.router.navigate(['/']);
          },
          error: (err) =>
            this.router.navigate(['/login'], {
              queryParams: { suuntoError: err?.error?.error ?? 'Suunto login failed' },
            }),
        });
        return;
      }

      this.suuntoSync.completeOAuth(code, state).subscribe({
        next: () => this.notifyOpener(true),
        error: (err) => this.notifyOpener(false, err?.error?.message ?? 'Suunto linking failed'),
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
      this.router.navigate(['/'], { queryParams: success ? {} : { suuntoError: message } });
    }
  }
}
