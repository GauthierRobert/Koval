import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../../services/auth.service';
import { TranslatePipe } from '@ngx-translate/core';
import { consumeOAuthState } from '../../../utils/oauth-state';
import { navigateAfterLogin } from '../../../utils/post-login-navigation';
import { signInFailed } from './sign-in-failed';

@Component({
  selector: 'app-auth-callback',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './auth-callback.component.html',
  styleUrl: './auth-callback.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthCallbackComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private authService = inject(AuthService);

  ngOnInit() {
    this.route.queryParams.subscribe((params) => {
      const code = params['code'];
      if (!code) {
        signInFailed(this.router);
        return;
      }

      const isGoogle = this.router.url.startsWith('/auth/google');
      const flow = consumeOAuthState(params['state']);
      if (!flow) {
        // Not a flow this browser started (or it expired): refuse, to prevent login/link CSRF.
        if (window.opener) {
          window.opener.postMessage(
            { type: 'ACCOUNT_LINKED', success: false, error: 'Invalid or expired request' },
            window.location.origin,
          );
          window.close();
        }
        signInFailed(this.router);
        return;
      }
      const isLinking = flow === 'link';

      if (isLinking) {
        const linkHandler = isGoogle
          ? this.authService.linkGoogleWithCode(code)
          : this.authService.linkStravaWithCode(code);

        linkHandler.subscribe({
          next: () => {
            window.opener?.postMessage(
              { type: 'ACCOUNT_LINKED', success: true },
              window.location.origin,
            );
            window.close();
          },
          error: (err) => {
            window.opener?.postMessage(
              {
                type: 'ACCOUNT_LINKED',
                success: false,
                error: err?.error?.message ?? 'Linking failed',
              },
              window.location.origin,
            );
            window.close();
          },
        });
        return;
      }

      const handler = isGoogle
        ? this.authService.handleGoogleCallback(code)
        : this.authService.handleStravaCallback(code);

      handler.subscribe({
        next: (res) => navigateAfterLogin(this.router, res.user),
        error: () => signInFailed(this.router),
      });
    });
  }
}
