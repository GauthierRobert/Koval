import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { PolarSyncService } from '../../../services/polar-sync.service';
import { AuthService } from '../../../services/auth.service';
import { consumeOAuthState } from '../../../utils/oauth-state';
import { navigateAfterLogin } from '../../../utils/post-login-navigation';
import { completeProviderLink } from './provider-link-callback';
import { ProviderLinkReport } from './provider-link-report';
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
  private linkReport = inject(ProviderLinkReport);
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

      if (!isLogin) {
        completeProviderLink(params, this.linkReport, 'Polar', (linkCode, linkState) =>
          this.polarSync.completeOAuth(linkCode, linkState),
        );
        return;
      }

      // Only finish a sign-in this browser started: a code from someone else's login would sign
      // the user in to that person's account (login CSRF).
      if (error || !code || consumeOAuthState(state) !== 'login') {
        signInFailed(this.router);
        return;
      }
      this.authService.handlePolarCallback(code).subscribe({
        next: (res) => navigateAfterLogin(this.router, res.user),
        error: (failure: unknown) => signInFailed(this.router, failure),
      });
    });
  }
}
