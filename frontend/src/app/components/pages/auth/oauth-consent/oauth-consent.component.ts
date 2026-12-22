import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AsyncPipe } from '@angular/common';
import { BehaviorSubject, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { AuthService } from '../../../../services/auth.service';
import { ErrorToastService } from '../../../../services/error-toast.service';
import { failureMessage, isServerDown } from '../../../../utils/failure-message.util';
import { IconComponent } from '../../../shared/icon/icon.component';

interface ConsentView {
  state: 'loading' | 'consent' | 'redirecting' | 'error';
  clientName?: string;
  redirectHost?: string;
  /** The server did not answer: the same request can be tried again. */
  canRetry?: boolean;
}

const FORBIDDEN_PROTOCOLS = new Set([
  'javascript:',
  'data:',
  'vbscript:',
  'file:',
  'blob:',
  'about:',
  'filesystem:',
]);
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Returns the URL if the browser may safely navigate to it as an OAuth redirect (https, loopback
 * http, or a native app scheme), otherwise null. Never follow script-executing URLs such as
 * `javascript:`: that would run attacker code on the Koval origin with the user's session.
 */
export function safeRedirectUrl(raw: string | null | undefined): URL | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const protocol = url.protocol.toLowerCase();
  if (FORBIDDEN_PROTOCOLS.has(protocol)) return null;
  if (protocol === 'http:') return LOOPBACK_HOSTS.has(url.hostname) ? url : null;
  return url;
}

@Component({
  selector: 'app-oauth-consent',
  standalone: true,
  imports: [TranslatePipe, AsyncPipe, RouterLink, IconComponent],
  templateUrl: './oauth-consent.component.html',
  styleUrl: './oauth-consent.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OauthConsentComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly toasts = inject(ErrorToastService);
  private readonly translate = inject(TranslateService);

  private readonly viewSubject = new BehaviorSubject<ConsentView>({ state: 'loading' });
  readonly view$ = this.viewSubject.asObservable();

  /** What the assistant gets, in plain words. */
  readonly access = [
    'OAUTH_CONSENT.ACCESS_READ',
    'OAUTH_CONSENT.ACCESS_WRITE',
    'OAUTH_CONSENT.ACCESS_CLUBS',
    'OAUTH_CONSENT.ACCESS_COACH',
  ];

  private params: Record<string, string> = {};

  ngOnInit(): void {
    const snapshot = this.route.snapshot.queryParams;
    const clientId = snapshot['client_id'];
    const redirectUri = snapshot['redirect_uri'];

    const redirectTarget = safeRedirectUrl(redirectUri);
    if (!clientId || !redirectTarget || snapshot['response_type'] !== 'code') {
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
      .subscribe((clientName) =>
        this.viewSubject.next({
          state: 'consent',
          clientName,
          redirectHost: redirectTarget.host || redirectTarget.protocol,
        }),
      );
  }

  connect(): void {
    const { clientName, redirectHost } = this.viewSubject.value;
    this.viewSubject.next({ state: 'redirecting', clientName, redirectHost });
    // POST with the JWT in the Authorization header (auth interceptor) — never in the URL, so it
    // cannot leak into server/proxy logs or browser history. The backend issues the code and
    // returns the AI client's redirect_uri for us to follow.
    this.authService
      .approveOAuthConsent(this.params)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ redirectUrl }) => {
          const target = safeRedirectUrl(redirectUrl);
          if (target) {
            window.location.href = target.href;
          } else {
            this.viewSubject.next({ state: 'error', clientName });
          }
        },
        error: (err) => {
          if (err?.status === 401) {
            // Session expired: the auth interceptor sends us to /login; come back here afterwards.
            localStorage.setItem('oauth_return_to', window.location.origin + this.router.url);
          }
          const reason = failureMessage(err, this.translate);
          this.toasts.dismissMessage(reason);
          this.viewSubject.next({
            state: 'error',
            clientName,
            redirectHost,
            canRetry: isServerDown(err),
          });
        },
      });
  }

  cancel(): void {
    this.router.navigate(['/dashboard']);
  }
}
