import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../../services/auth.service';
import { TranslatePipe } from '@ngx-translate/core';
import { consumeOAuthState } from '../../../utils/oauth-state';
import { navigateAfterLogin } from '../../../utils/post-login-navigation';
import { ProviderLinkReport } from './provider-link-report';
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
  private linkReport = inject(ProviderLinkReport);

  ngOnInit() {
    this.route.queryParams.subscribe((params) => {
      const code = params['code'];
      const state: unknown = params['state'];
      const isGoogle = this.router.url.startsWith('/auth/google');
      const provider = isGoogle ? 'Google' : 'Strava';
      // Single-use, and only for a flow this browser started: refusing any other state (or an
      // expired one) prevents login/link CSRF.
      const flow = consumeOAuthState(params['state']);

      if (!code || !flow) {
        const wasLinking = typeof state === 'string' && state.startsWith('link.');
        if (wasLinking || window.opener) this.linkReport.cancelled(provider);
        else signInFailed(this.router);
        return;
      }

      if (flow === 'link') {
        const link$ = isGoogle
          ? this.authService.linkGoogleWithCode(code)
          : this.authService.linkStravaWithCode(code);
        link$.subscribe({
          next: () => this.linkReport.linked(provider),
          error: (error: unknown) => this.linkReport.failed(provider, error),
        });
        return;
      }

      const signIn$ = isGoogle
        ? this.authService.handleGoogleCallback(code)
        : this.authService.handleStravaCallback(code);
      signIn$.subscribe({
        next: (res) => navigateAfterLogin(this.router, res.user),
        error: (error: unknown) => signInFailed(this.router, error),
      });
    });
  }
}
