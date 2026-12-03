import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../../services/auth.service';
import { TranslateModule } from '@ngx-translate/core';
import { consumeOAuthState } from '../../../utils/oauth-state';

@Component({
  selector: 'app-auth-callback',
  standalone: true,
  imports: [TranslateModule],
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
        this.router.navigate(['/login']);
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
        this.router.navigate(['/login']);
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
        next: (res) => {
          if (res.user.needsOnboarding) {
            this.router.navigate(['/onboarding']);
            return;
          }

          const returnTo = sameOriginUrl(localStorage.getItem('oauth_return_to'));
          localStorage.removeItem('oauth_return_to');
          if (returnTo) {
            // The JWT stays in localStorage (read by the consent page); never put it
            // in a URL, and never follow a returnTo pointing at another origin.
            window.location.href = returnTo;
            return;
          }

          const postLoginRedirect = localStorage.getItem('post_login_redirect');
          if (postLoginRedirect) {
            localStorage.removeItem('post_login_redirect');
            this.router.navigateByUrl(postLoginRedirect);
            return;
          }

          this.router.navigate(['/']);
        },
        error: () => this.router.navigate(['/login']),
      });
    });
  }
}

/** Returns `raw` as an absolute URL only when it points at this app's own origin. */
function sameOriginUrl(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw, window.location.origin);
    return url.origin === window.location.origin ? url.href : null;
  } catch {
    return null;
  }
}
