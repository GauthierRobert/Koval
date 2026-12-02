import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { AsyncPipe } from '@angular/common';
import { BehaviorSubject, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { AuthService } from '../../../../services/auth.service';

interface ConsentView {
  state: 'loading' | 'consent' | 'redirecting' | 'error';
  clientName?: string;
}

@Component({
  selector: 'app-oauth-consent',
  standalone: true,
  imports: [TranslateModule, AsyncPipe],
  templateUrl: './oauth-consent.component.html',
  styleUrl: './oauth-consent.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OauthConsentComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly viewSubject = new BehaviorSubject<ConsentView>({ state: 'loading' });
  readonly view$ = this.viewSubject.asObservable();

  private params: Record<string, string> = {};

  ngOnInit(): void {
    const snapshot = this.route.snapshot.queryParams;
    const clientId = snapshot['client_id'];
    const redirectUri = snapshot['redirect_uri'];

    if (!clientId || !redirectUri || snapshot['response_type'] !== 'code') {
      this.viewSubject.next({ state: 'error' });
      return;
    }

    this.params = {
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
    };
    if (snapshot['code_challenge']) this.params['code_challenge'] = snapshot['code_challenge'];
    if (snapshot['code_challenge_method'])
      this.params['code_challenge_method'] = snapshot['code_challenge_method'];
    if (snapshot['state']) this.params['state'] = snapshot['state'];

    // Not logged in: send through normal login, then return here to approve.
    if (!localStorage.getItem('token')) {
      const returnTo = window.location.origin + this.router.url; // full consent URL incl. query
      localStorage.setItem('oauth_return_to', returnTo);
      this.router.navigate(['/login']);
      return;
    }

    this.authService
      .getOAuthClientInfo(clientId)
      .pipe(
        map((info) => info.clientName),
        catchError(() => of(undefined)),
      )
      .subscribe((clientName) => this.viewSubject.next({ state: 'consent', clientName }));
  }

  connect(): void {
    const clientName = this.viewSubject.value.clientName;
    this.viewSubject.next({ state: 'redirecting', clientName });
    // POST with the JWT in the Authorization header (auth interceptor) — never in the URL, so it
    // cannot leak into server/proxy logs or browser history. The backend issues the code and
    // returns the AI client's redirect_uri for us to follow.
    this.authService
      .approveOAuthConsent(this.params)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ redirectUrl }) => (window.location.href = redirectUrl),
        error: (err) => {
          if (err?.status === 401) {
            // Session expired: the auth interceptor sends us to /login; come back here afterwards.
            localStorage.setItem('oauth_return_to', window.location.origin + this.router.url);
          }
          this.viewSubject.next({ state: 'error', clientName });
        },
      });
  }

  cancel(): void {
    this.router.navigate(['/dashboard']);
  }
}
