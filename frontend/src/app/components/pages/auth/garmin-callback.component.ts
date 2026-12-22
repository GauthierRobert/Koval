import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { take } from 'rxjs/operators';
import { GarminSyncService } from '../../../services/garmin-sync.service';
import { AuthService } from '../../../services/auth.service';
import { consumeOAuthState } from '../../../utils/oauth-state';
import { navigateAfterLogin } from '../../../utils/post-login-navigation';
import { completeProviderLink } from './provider-link-callback';
import { ProviderLinkReport } from './provider-link-report';
import { signInFailed } from './sign-in-failed';

/**
 * Garmin OAuth 2.0 redirect target (GARMIN_REDIRECT_URI), shared by two flows told apart by `state`:
 * - sign-in from /login: `login.<nonce>` issued by the backend and stored by the login page;
 * - account linking from the settings popup: a backend-signed `<userId>.<expiry>.<sig>`.
 */
@Component({
  selector: 'app-garmin-callback',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './auth-callback.component.html',
  styleUrl: './auth-callback.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GarminCallbackComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private linkReport = inject(ProviderLinkReport);
  private garminSync = inject(GarminSyncService);
  private authService = inject(AuthService);
  private destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.route.queryParams.pipe(take(1)).subscribe((params) => {
      const state = params['state'];
      if (typeof state === 'string' && state.startsWith('login.')) {
        this.signIn(params['code'], state, !!params['error']);
        return;
      }
      completeProviderLink(params, this.linkReport, 'Garmin', (code, linkState) =>
        this.garminSync.completeOAuth(code, linkState),
      );
    });
  }

  private signIn(code: string | undefined, state: string, failed: boolean): void {
    // Only finish a sign-in this browser started (login CSRF).
    if (failed || !code || consumeOAuthState(state) !== 'login') {
      signInFailed(this.router);
      return;
    }
    this.authService
      .handleGarminCallback(code, state)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => navigateAfterLogin(this.router, res.user),
        error: (error: unknown) => signInFailed(this.router, error),
      });
  }
}
